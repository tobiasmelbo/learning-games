import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import * as THREE from "three";
import { itemById } from "../catalog";
import { CATEGORIES, RARITIES, type Category, type Item } from "../catalog/schema";
import { t } from "../i18n";
import { getSave, saveThumb, updateSave } from "../storage/save";
import type { Piece } from "../storage/schema";
import { useSave } from "../app/state";
import { go } from "../app/router";
import { itemName } from "../ui/components";
import { Thumb } from "../ui/Thumb";
import { HubScene } from "./scene";
import { WorldIndex, canPlace, canRemove, footprint, type Rot, type PlaceError } from "./world";
import { Creatures } from "./creatures";
import "./hub.css";

const lookup = (id: string) => itemById.get(id);
type Action = { kind: "place" | "remove"; piece: Piece };
const UNDO_MAX = 50;

export function Hub({ worldId }: { worldId: string }) {
  const save = useSave();
  const world = save.worlds.find((w) => w.id === worldId) ?? save.worlds.find((w) => w.id === save.activeWorldId) ?? save.worlds[0]!;
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HubScene | null>(null);
  const creaturesRef = useRef<Creatures | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [rot, setRot] = useState<Rot>(0);
  const [removeMode, setRemoveMode] = useState(false);
  const [tab, setTab] = useState<Category | "all">("all");
  const [drawer, setDrawer] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const undo = useRef<Action[]>([]);
  const redo = useRef<Action[]>([]);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const down = useRef<{ x: number; y: number; button: number } | null>(null);
  const state = useRef({ selected, rot, removeMode, world });
  state.current = { selected, rot, removeMode, world };

  // Scene lifetime
  useEffect(() => {
    const scene = new HubScene(host.current!, lookup, getSave().settings.shadows);
    sceneRef.current = scene;
    creaturesRef.current = new Creatures(scene, lookup);
    return () => {
      try {
        saveThumb(state.current.world.id, scene.snapshot());
      } catch {
        /* ignore */
      }
      creaturesRef.current?.dispose();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (save.activeWorldId !== world.id) updateSave((s) => void (s.activeWorldId = world.id));
  }, [world.id]);

  // Pieces changed: rebuild (cheap enough for the 32×32 world; one InstancedMesh per model part)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    void scene.setWorld(world).then(() => creaturesRef.current?.sync(world));
    refreshGhost();
  }, [world]);

  useEffect(() => sceneRef.current?.setShadows(save.settings.shadows), [save.settings.shadows]);
  useEffect(() => refreshGhost(), [selected, rot, removeMode]);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((m) => (m === msg ? null : m)), 2200);
  };

  /** The piece that would be placed under the pointer, and whether it can be. */
  function candidate(): { piece: Piece; item: Item; error: PlaceError | "none" | null } | null {
    const scene = sceneRef.current;
    const { selected, rot, world } = state.current;
    if (!scene || !hover.current || !selected) return null;
    const item = lookup(selected);
    if (!item) return null;
    const hit = scene.pick(new THREE.Vector2(hover.current.x, hover.current.y));
    if (!hit) return null;
    const p = hit.point.clone().addScaledVector(hit.normal, 0.02);
    const [w, , d] = footprint(item, rot);
    const piece: Piece = {
      item: item.id,
      x: Math.floor(p.x) - Math.floor((w - 1) / 2),
      y: Math.max(0, Math.floor(p.y + 1e-6)),
      z: Math.floor(p.z) - Math.floor((d - 1) / 2),
      rot,
    };
    const have = getSave().inventory[item.id] ?? 0;
    const error = have <= 0 ? "none" : canPlace(new WorldIndex(world, lookup), piece);
    return { piece, item, error };
  }

  function hoveredPiece(): number | null {
    const scene = sceneRef.current;
    if (!scene || !hover.current) return null;
    return scene.pick(new THREE.Vector2(hover.current.x, hover.current.y))?.piece ?? null;
  }

  function refreshGhost() {
    const scene = sceneRef.current;
    if (!scene) return;
    if (state.current.removeMode) return scene.highlightPiece(hoveredPiece());
    const c = candidate();
    void scene.setGhost(c?.item ?? null, c?.piece, !c?.error);
  }

  const apply = (a: Action, record = true) => {
    updateSave((s) => {
      const w = s.worlds.find((x) => x.id === world.id)!;
      if (a.kind === "place") {
        w.pieces.push(a.piece);
        s.inventory[a.piece.item] = (s.inventory[a.piece.item] ?? 0) - 1;
      } else {
        const i = w.pieces.findIndex((p) => samePiece(p, a.piece));
        if (i >= 0) w.pieces.splice(i, 1);
        s.inventory[a.piece.item] = (s.inventory[a.piece.item] ?? 0) + 1;
      }
    });
    if (record) {
      undo.current.push(a);
      if (undo.current.length > UNDO_MAX) undo.current.shift();
      redo.current = [];
    }
  };

  const place = () => {
    const c = candidate();
    if (!c) return;
    if (c.error) return flash(t(`hub.errors.${c.error}`));
    apply({ kind: "place", piece: c.piece });
    setRecent((r) => [c.item.id, ...r.filter((x) => x !== c.item.id)].slice(0, 9));
  };

  const remove = (i: number | null) => {
    if (i === null) return;
    if (!canRemove(world, lookup, i)) return flash(t("hub.errors.supports"));
    apply({ kind: "remove", piece: world.pieces[i]! });
  };

  const doUndo = () => {
    const a = undo.current.pop();
    if (!a) return;
    const inverse: Action = { kind: a.kind === "place" ? "remove" : "place", piece: a.piece };
    if (inverse.kind === "remove") {
      const i = world.pieces.findIndex((p) => samePiece(p, a.piece));
      if (i < 0 || !canRemove(world, lookup, i)) {
        undo.current.push(a);
        return flash(t("hub.errors.supports"));
      }
    } else if (canPlace(new WorldIndex(world, lookup), a.piece)) {
      undo.current.push(a);
      return flash(t("hub.errors.occupied"));
    }
    apply(inverse, false);
    redo.current.push(a);
  };
  const doRedo = () => {
    const a = redo.current.pop();
    if (!a) return;
    apply(a, false);
    undo.current.push(a);
  };

  // Pointer: left click places (or removes with Shift / in remove mode), middle click picks.
  const ndc = (e: PointerEvent) => {
    const r = host.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 };
  };
  const onMove = (e: PointerEvent) => {
    hover.current = ndc(e);
    refreshGhost();
  };
  const onDown = (e: PointerEvent) => (down.current = { x: e.clientX, y: e.clientY, button: e.button });
  const onUp = (e: PointerEvent) => {
    const d = down.current;
    down.current = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return; // a drag, not a click
    hover.current = ndc(e);
    if (d.button === 1) {
      const i = hoveredPiece();
      const p = i === null ? null : world.pieces[i];
      if (p) {
        setSelected(p.item);
        setRemoveMode(false);
        if ((getSave().inventory[p.item] ?? 0) <= 0) flash(t("hub.errors.none"));
      }
      return;
    }
    if (d.button !== 0) return;
    if (e.shiftKey || removeMode) remove(hoveredPiece());
    else place();
  };

  // Keyboard (§5: build hotkeys)
  useEffect(() => {
    const pan = new Set<string>();
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === "z") return e.preventDefault(), doUndo();
      if ((e.ctrlKey || e.metaKey) && key === "y") return e.preventDefault(), doRedo();
      if (key === "r") setRot((r) => ((r + (e.shiftKey ? 3 : 1)) % 4) as Rot);
      else if (key === "escape") {
        setSelected(null);
        setRemoveMode(false);
      }
      else if (key === "x" || key === "delete") setRemoveMode((m) => !m);
      else if (key === "i") setDrawer((o) => !o);
      else if (/^[1-9]$/.test(key)) {
        const id = hotbar[Number(key) - 1];
        if (id) {
          setSelected(id);
          setRemoveMode(false);
        }
      } else if (["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"].includes(key)) {
        pan.add(key);
        e.preventDefault();
        tick();
      }
    };
    const up = (e: KeyboardEvent) => pan.delete(e.key.toLowerCase());
    let raf = 0;
    const tick = () => {
      cancelAnimationFrame(raf);
      const scene = sceneRef.current;
      if (!scene || !pan.size) return;
      const fwd = new THREE.Vector3();
      scene.camera.getWorldDirection(fwd);
      fwd.y = 0;
      fwd.normalize();
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
      const v = new THREE.Vector3();
      if (pan.has("w") || pan.has("arrowup")) v.add(fwd);
      if (pan.has("s") || pan.has("arrowdown")) v.sub(fwd);
      if (pan.has("d") || pan.has("arrowright")) v.add(right);
      if (pan.has("a") || pan.has("arrowleft")) v.sub(right);
      v.multiplyScalar(0.35);
      scene.camera.position.add(v);
      scene.controls.target.add(v);
      scene.controls.update();
      raf = requestAnimationFrame(tick);
    };
    addEventListener("keydown", k);
    addEventListener("keyup", up);
    return () => {
      removeEventListener("keydown", k);
      removeEventListener("keyup", up);
      cancelAnimationFrame(raf);
    };
  });

  const owned = useMemo(
    () =>
      Object.entries(save.inventory)
        .filter(([id, n]) => n > 0 && lookup(id))
        .map(([id, n]) => ({ item: lookup(id)!, n }))
        .sort((a, b) => CATEGORIES.indexOf(a.item.category) - CATEGORIES.indexOf(b.item.category) || RARITIES.indexOf(a.item.rarity) - RARITIES.indexOf(b.item.rarity) || a.item.id.localeCompare(b.item.id)),
    [save.inventory],
  );
  const tabs = CATEGORIES.filter((c) => owned.some((o) => o.item.category === c));
  const shown = owned.filter((o) => tab === "all" || o.item.category === tab);
  const hotbar = [...recent.filter((id) => (save.inventory[id] ?? 0) > 0), ...owned.map((o) => o.item.id).filter((id) => !recent.includes(id))].slice(0, 9);

  return (
    <div class="hub">
      <div
        ref={host}
        class={`hub-canvas ${removeMode ? "remove" : ""}`}
        onPointerMove={onMove}
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerLeave={() => ((hover.current = null), refreshGhost())}
        onContextMenu={(e) => e.preventDefault()}
        onAuxClick={(e) => e.preventDefault()}
      />
      <div class="hub-toolbar">
        <button class="btn primary" onClick={() => go("#/play")}>{t("hub.play")}</button>
        <span class="hub-world">{world.name}</span>
        <button class={`btn small ${removeMode ? "bad" : ""}`} onClick={() => setRemoveMode((m) => !m)} title={t("hub.removeHint")}>{t("hub.remove")}</button>
        <button class="btn small" onClick={() => setRot((r) => ((r + 1) % 4) as Rot)} title="R">{t("hub.rotate")}</button>
        <button class="btn small" onClick={doUndo} title="Ctrl+Z">{t("hub.undo")}</button>
        <button class="btn small" onClick={doRedo} title="Ctrl+Y">{t("hub.redo")}</button>
        <button class="btn small" onClick={() => sceneRef.current?.resetView()}>{t("hub.resetView")}</button>
      </div>
      <div class="hub-help muted">{t("hub.help")}</div>
      {toast && <div class="hub-toast" role="status">{toast}</div>}
      <div class={`hub-drawer ${drawer ? "" : "closed"}`}>
        <div class="row hub-tabs">
          <button class="btn small ghost" onClick={() => setDrawer((o) => !o)} aria-expanded={drawer}>{drawer ? "▾" : "▴"} {t("hub.inventory")} (I)</button>
          {drawer && (
            <>
              <button class={`btn small ${tab === "all" ? "primary" : ""}`} onClick={() => setTab("all")}>{t("hub.all")}</button>
              {tabs.map((c) => (
                <button key={c} class={`btn small ${tab === c ? "primary" : ""}`} onClick={() => setTab(c)}>{t(`categories.${c}`)}</button>
              ))}
            </>
          )}
        </div>
        {drawer && (
          <div class="hub-items">
            {shown.length === 0 && <p class="muted">{t("hub.empty")}</p>}
            {shown.map(({ item, n }) => {
              const slot = hotbar.indexOf(item.id);
              return (
                <button
                  key={item.id}
                  class={`hub-card rarity ${item.rarity} ${selected === item.id ? "on" : ""}`}
                  onClick={() => (setSelected(selected === item.id ? null : item.id), setRemoveMode(false))}
                  title={itemName(item.id)}
                >
                  <Thumb item={item} size={56} />
                  <span class="hub-count">{n}</span>
                  {slot >= 0 && <span class="hub-key">{slot + 1}</span>}
                  <span class="hub-name">{itemName(item.id)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const samePiece = (a: Piece, b: Piece) => a.item === b.item && a.x === b.x && a.y === b.y && a.z === b.z && a.rot === b.rot && a.edge === b.edge;
