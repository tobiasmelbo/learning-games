import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import * as THREE from "three";
import { itemById, items } from "../catalog";
import { CATEGORIES, RARITIES, type Category, type Item } from "../catalog/schema";
import { t } from "../i18n";
import { getSave, saveThumb, updateSave } from "../storage/save";
import type { Piece } from "../storage/schema";
import { useSave } from "../app/state";
import { go } from "../app/router";
import { itemName } from "../ui/components";
import { Thumb } from "../ui/Thumb";
import { Icon } from "../ui/icons";
import { HubScene } from "./scene";
import { WorldIndex, canPlace, canRemove, footprint, type Rot, type PlaceError } from "./world";
import { Creatures } from "./creatures";
import "./hub.css";

const lookup = (id: string) => itemById.get(id);
type Action = { kind: "place" | "remove"; piece: Piece };
const UNDO_MAX = 50;

/** The 3D builder and its HUD. `paused` while a window is open over it. */
export function Hub({ worldId, paused = false }: { worldId: string; paused?: boolean }) {
  const save = useSave();
  const world = save.worlds.find((w) => w.id === worldId) ?? save.worlds.find((w) => w.id === save.activeWorldId) ?? save.worlds[0]!;
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HubScene | null>(null);
  const creaturesRef = useRef<Creatures | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [rot, setRot] = useState<Rot>(0);
  const [removeMode, setRemoveMode] = useState(false);
  const [tab, setTab] = useState<Category | "all">("all");
  const [bag, setBag] = useState(false);
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  /** Items pinned to the hotbar, in slot order; free slots fill from the inventory. */
  const [pinned, setPinned] = useState<string[]>([]);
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
        choose(p.item);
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
      if (paused || e.defaultPrevented) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select")) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === "z") return e.preventDefault(), doUndo();
      if ((e.ctrlKey || e.metaKey) && key === "y") return e.preventDefault(), doRedo();
      if (key === "r") setRot((r) => ((r + (e.shiftKey ? 3 : 1)) % 4) as Rot);
      else if (key === "escape") {
        if (bag) setBag(false);
        else if (selected || removeMode) {
          setSelected(null);
          setRemoveMode(false);
        } else go("#/menu");
      } else if (key === "x" || key === "delete") setRemoveMode((m) => !m);
      else if (key === "i" || key === "b" || key === "e") setBag((o) => !o);
      else if (key === "p") go("#/play");
      else if (key === "c") go("#/collection");
      else if (key === "h") setHelp((o) => !o);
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
  const pins = pinned.filter((id) => (save.inventory[id] ?? 0) > 0);
  const hotbar = [...pins, ...owned.map((o) => o.item.id).filter((id) => !pins.includes(id))].slice(0, 9);

  const choose = (id: string | null) => {
    setSelected(id);
    setRemoveMode(false);
    // An item picked from the bag that isn't on the hotbar takes the last slot.
    if (id && !hotbar.includes(id)) setPinned([...hotbar.slice(0, 8), id]);
  };
  const sel = selected ? lookup(selected) : undefined;
  const discovered = Object.keys(save.discovered).length;

  return (
    <div class={`hub ${paused ? "paused" : ""}`}>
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

      <div class="hud hud-tl">
        <button class="hud-btn" onClick={() => go("#/menu")} title={`${t("menu.title")} (Esc)`} aria-label={t("menu.title")}>
          <Icon name="menu" />
        </button>
        <button class="hud-plaque" onClick={() => go("#/worlds")} title={t("nav.worlds")}>
          <span class="hud-plaque-name">{world.name}</span>
          <span class="hud-plaque-sub">{t("worlds.pieces", { count: world.pieces.length })}</span>
        </button>
      </div>

      <div class="hud hud-tr">
        <button class="hud-chip" onClick={() => go("#/collection")} title={`${t("nav.collection")} (C)`}>
          <Icon name="box" size={20} /> {discovered} / {items.length}
        </button>
        <button class="hud-btn" onClick={() => go("#/stats")} title={t("nav.stats")} aria-label={t("nav.stats")}>
          <Icon name="stats" />
        </button>
        <button class="hud-btn" onClick={() => go("#/settings")} title={t("nav.settings")} aria-label={t("nav.settings")}>
          <Icon name="settings" />
        </button>
      </div>

      <button class="hud-play" onClick={() => go("#/play")} title={`${t("hub.play")} (P)`}>
        <Icon name="play" size={34} />
        <span>{t("hub.play")}</span>
        <span class="hud-key">P</span>
      </button>

      <div class="hud-help">
        {help ? (
          <button class="hud-helptext" onClick={() => setHelp(false)}>{t("hub.help")}</button>
        ) : (
          <button class="hud-btn small" onClick={() => setHelp(true)} title={`${t("hub.controls")} (H)`} aria-label={t("hub.controls")}>
            <Icon name="help" size={20} />
          </button>
        )}
      </div>

      {toast && <div class="hud-toast" role="status">{toast}</div>}

      <div class="hud-bottom">
        {bag && (
          <div class="hud-bag">
            <div class="row hub-tabs">
              <b class="grow">{t("hub.inventory")}</b>
              <button class={`btn small ${tab === "all" ? "primary" : ""}`} onClick={() => setTab("all")}>{t("hub.all")}</button>
              {tabs.map((c) => (
                <button key={c} class={`btn small ${tab === c ? "primary" : ""}`} onClick={() => setTab(c)}>{t(`categories.${c}`)}</button>
              ))}
            </div>
            <div class="hub-items">
              {shown.length === 0 && <p class="muted">{t("hub.empty")}</p>}
              {shown.map(({ item, n }) => (
                <button
                  key={item.id}
                  class={`hub-card rarity ${item.rarity} ${selected === item.id ? "on" : ""}`}
                  onClick={() => choose(selected === item.id ? null : item.id)}
                  title={itemName(item.id)}
                >
                  <Thumb item={item} size={56} />
                  <span class="hub-count">{n}</span>
                  <span class="hub-name">{itemName(item.id)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div class="hud-label">
          {removeMode ? t("hub.removing") : sel ? `${itemName(sel.id)} · ${t("hub.rotateHint")}` : owned.length ? t("hub.pickHint") : t("hub.empty")}
        </div>
        <div class="hud-bar">
          <div class="hud-tools">
            <button class={`hud-tool ${removeMode ? "on bad" : ""}`} onClick={() => setRemoveMode((m) => !m)} title={`${t("hub.remove")} · ${t("hub.removeHint")}`} aria-label={t("hub.remove")}>
              <Icon name="remove" />
            </button>
            <button class="hud-tool" onClick={() => setRot((r) => ((r + 1) % 4) as Rot)} title={t("hub.rotate")} aria-label={t("hub.rotate")}>
              <Icon name="rotate" />
            </button>
            <button class="hud-tool" onClick={doUndo} title={`${t("hub.undo")} (Ctrl+Z)`} aria-label={t("hub.undo")}>
              <Icon name="undo" />
            </button>
            <button class="hud-tool" onClick={doRedo} title={`${t("hub.redo")} (Ctrl+Y)`} aria-label={t("hub.redo")}>
              <Icon name="redo" />
            </button>
            <button class="hud-tool" onClick={() => sceneRef.current?.resetView()} title={t("hub.resetView")} aria-label={t("hub.resetView")}>
              <Icon name="camera" />
            </button>
          </div>
          <div class="hud-slots">
            {Array.from({ length: 9 }, (_, i) => {
              const id = hotbar[i];
              const item = id ? lookup(id) : undefined;
              return (
                <button
                  key={i}
                  class={`hud-slot ${item ? `rarity ${item.rarity}` : "empty"} ${id && selected === id ? "on" : ""}`}
                  disabled={!item}
                  onClick={() => item && choose(selected === item.id ? null : item.id)}
                  title={item ? itemName(item.id) : undefined}
                >
                  {item && <Thumb item={item} size={48} />}
                  {item && <span class="hud-slot-n">{save.inventory[item.id]}</span>}
                  <span class="hud-slot-key">{i + 1}</span>
                </button>
              );
            })}
          </div>
          <button class={`hud-tool bag ${bag ? "on" : ""}`} onClick={() => setBag((o) => !o)} title={`${t("hub.inventory")} (I)`} aria-label={t("hub.inventory")} aria-expanded={bag}>
            <Icon name="bag" />
            <span class="hud-tool-n">{owned.length}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

const samePiece = (a: Piece, b: Piece) => a.item === b.item && a.x === b.x && a.y === b.y && a.z === b.z && a.rot === b.rot && a.edge === b.edge;
