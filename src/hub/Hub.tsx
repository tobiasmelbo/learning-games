import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { sfx } from "../audio/sfx";
import { DebugOverlay } from "./DebugOverlay";

const DEBUG = new URLSearchParams(location.search).has("debug");
/** Dev mode: ?time=18.5 shows that hour without saving it (screenshots). */
const TIME_PARAM = (() => {
  const v = new URLSearchParams(location.search).get("time");
  const h = v === null ? NaN : Number(v);
  return Number.isFinite(h) && h >= 0 && h < 24 ? h : null;
})();
import { GUESSES, localDate } from "../games/daily/logic";
import * as THREE from "three";
import { itemById, items } from "../catalog";
import { RARITIES, type Item } from "../catalog/schema";
import { MENU_TABS, menuTab, type MenuTab } from "../catalog/menu";
import { t } from "../i18n";
import { getSave, saveThumb, updateSave } from "../storage/save";
import type { Piece } from "../storage/schema";
import { useSave } from "../app/state";
import { go } from "../app/router";
import { TerrainBadge, itemName } from "../ui/components";
import { matches } from "../ui/search";
import { openFrom, useExit } from "../ui/motion";
import { Thumb } from "../ui/Thumb";
import { Icon } from "../ui/icons";
import { SoundButton } from "./SoundButton";
import { HubScene } from "./scene";
import {
  buildLevel,
  WorldIndex,
  canPaint,
  canPlace,
  canRemove,
  footprint,
  type PaintError,
  type Rot,
  type PlaceError,
} from "./world";
import {
  GROUND_TYPES,
  groundAt,
  nextRing,
  progressOf,
  unlockedSize,
  withGround,
  type GroundCell,
  type GroundType,
} from "./ground";
import { Creatures } from "./creatures";
import { devEnabled } from "../app/dev";
import { Clock } from "./Clock";
import { hourFor } from "./daylight";
import "./hub.css";

const lookup = (id: string) => itemById.get(id);
interface GroundChange {
  x: number;
  z: number;
  from: GroundCell;
  to: GroundCell;
}
type Action = { kind: "place" | "remove"; piece: Piece } | { kind: "ground"; cells: GroundChange[] };
/** Ground tool: a type to paint, or "remove". */
type Paint = GroundType | "remove";
const PAINT_ERROR: Record<PaintError, string> = {
  locked: "locked",
  used: "used",
  water: "waterUnder",
  land: "landUnder",
};
const inverse = (a: Action): Action =>
  a.kind === "ground"
    ? { kind: "ground", cells: a.cells.map((c) => ({ ...c, from: c.to, to: c.from })).reverse() }
    : { kind: a.kind === "place" ? "remove" : "place", piece: a.piece };
const UNDO_MAX = 50;

/**
 * The 3D builder and its HUD. `paused` while a window is open over it, `still`
 * too during a round (the world stops drawing: the round gets the computer).
 */
export function Hub({
  worldId,
  paused = false,
  still = false,
}: {
  worldId: string;
  paused?: boolean;
  still?: boolean;
}) {
  const save = useSave();
  const world =
    save.worlds.find((w) => w.id === worldId) ??
    save.worlds.find((w) => w.id === save.activeWorldId) ??
    save.worlds[0]!;
  const host = useRef<HTMLDivElement>(null);
  const bubbleLayer = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HubScene | null>(null);
  const creaturesRef = useRef<Creatures | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [rot, setRot] = useState<Rot>(0);
  const [removeMode, setRemoveMode] = useState(false);
  const [paint, setPaint] = useState<Paint | null>(null);
  /** The ground type the tool comes back with. */
  const lastPaint = useRef<Paint>("grass");
  /** A paint stroke in progress: shown on the terrain, saved as one step when it ends. */
  const stroke = useRef<{
    pointerId: number;
    ground: string;
    cells: GroundChange[];
    flashed: boolean;
  } | null>(null);
  const [tab, setTab] = useState<MenuTab | "all">("all");
  const [bag, setBag] = useState(false);
  // Bag search (§5): a name typed here filters across every tab.
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  // Cleared as it opens: closing, it slides away as it was.
  useEffect(() => {
    if (bag) setQuery("");
  }, [bag]);
  const bagView = useExit(bag, 160);
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  /** Items pinned to the hotbar, in slot order; free slots fill from the inventory. */
  const [pinned, setPinned] = useState<string[]>([]);
  const undo = useRef<Action[]>([]);
  const redo = useRef<Action[]>([]);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const down = useRef<{ x: number; y: number; button: number } | null>(null);
  // Touch (DECISIONS.md 145): the fingers on the world now, whether this
  // touch became a two-finger camera gesture (it then places nothing), and
  // the long-press timer (a long press picks up the item, like a middle-click).
  const fingers = useRef(new Set<number>());
  const gesture = useRef(false);
  const longPress = useRef(0);
  // Today's daily word not played to the end yet (§8.6): a badge on Play.
  const daily = save.daily;
  const dailyOpen =
    daily.date !== localDate() || (!daily.puzzle.solved && daily.puzzle.guesses.length < GUESSES);
  // Buildable square (§10.8): grows with cleared rounds and solved daily words.
  const progress = progressOf(save);
  const unlocked = unlockedSize(progress);
  const state = useRef({ selected, rot, removeMode, world, paint, unlocked });
  state.current = { selected, rot, removeMode, world, paint, unlocked };

  // Scene lifetime
  useEffect(() => {
    const scene = new HubScene(host.current!, lookup, getSave().settings.shadows);
    sceneRef.current = scene;
    creaturesRef.current = new Creatures(scene, lookup);
    creaturesRef.current.layer = bubbleLayer.current;
    creaturesRef.current.peace = !getSave().settings.fighting;
    // Dev mode: let test scripts (scripts/shots.mjs) move the camera and read movers.
    if (devEnabled()) Object.assign(window, { __hub: { scene, creatures: creaturesRef.current } });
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
    // Undo history belongs to one world: never replay it in another one.
    undo.current = [];
    redo.current = [];
  }, [world.id]);

  // Pieces changed: rebuild (cheap enough for the 32×32 world; one InstancedMesh per model part)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    void scene.setWorld(world).then(() => creaturesRef.current?.sync(world));
    refreshGhost();
  }, [world]);

  // The Hub never unmounts (the world is always the main screen), so the
  // thumbnail for the worlds page is taken whenever a window opens over it.
  const wasPaused = useRef(paused);
  useEffect(() => {
    const scene = sceneRef.current;
    if (paused && !wasPaused.current && scene) {
      try {
        saveThumb(state.current.world.id, scene.snapshot());
      } catch {
        /* thumbnails are optional */
      }
    }
    wasPaused.current = paused;
  }, [paused]);
  // After the thumbnail above: behind a window the world draws less (§10.7).
  useEffect(
    () => sceneRef.current?.setBackdrop(still ? "still" : paused ? "behind" : "live"),
    [paused, still],
  );

  useEffect(() => sceneRef.current?.setShadows(save.settings.shadows), [save.settings.shadows]);
  useEffect(() => {
    if (creaturesRef.current) creaturesRef.current.peace = !save.settings.fighting;
  }, [save.settings.fighting]);
  useEffect(() => refreshGhost(), [selected, rot, removeMode, paint]);
  useEffect(() => {
    sceneRef.current?.setOverlay(!!selected || removeMode, paint !== null);
    // Building: show where creatures and vehicles live (their saved cell).
    if (creaturesRef.current) creaturesRef.current.showHomes = !!selected || removeMode || paint !== null;
  }, [selected, removeMode, paint]);

  // Time of day (§10.9): the setting, or the real clock (checked every minute).
  const timeSetting = save.settings.timeOfDay;
  const [timePreview, setTimePreview] = useState<number | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (timeSetting !== "auto") return;
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, [timeSetting]);
  const hour = timePreview ?? (devEnabled() ? TIME_PARAM : null) ?? hourFor(timeSetting, now);
  useEffect(() => sceneRef.current?.setTime(hour), [hour]);
  const setTime = (v: number | "auto") => {
    setTimePreview(null);
    setNow(new Date());
    updateSave((s) => void (s.settings.timeOfDay = v));
  };

  // A new ring of land: say so when the world is in view again (it is won while playing).
  const shownRing = useRef(unlocked);
  useEffect(() => {
    sceneRef.current?.setUnlocked(unlocked);
    if (paused || unlocked <= shownRing.current) return;
    shownRing.current = unlocked;
    sfx.unlock();
    const msg = t("hub.ground.unlocked", { size: unlocked });
    setToast(msg);
    setTimeout(() => setToast((m) => (m === msg ? null : m)), 4000);
  }, [unlocked, paused]);

  const flash = (msg: string) => {
    sfx.blocked();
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
    const y = buildLevel(world, lookup, p.y, hit.piece, hit.normal.y);
    const piece: Piece = {
      item: item.id,
      x: Math.floor(p.x) - Math.floor((w - 1) / 2),
      y,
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
    if (state.current.paint) {
      void scene.setGhost(null);
      const cell = hover.current ? scene.pickCell(new THREE.Vector2(hover.current.x, hover.current.y)) : null;
      const err = cell ? paintError(cell.x, cell.z) : null;
      return scene.setCursor(cell, err === null || err === "same");
    }
    scene.setCursor(null);
    if (state.current.removeMode) return scene.highlightPiece(hoveredPiece());
    const c = candidate();
    void scene.setGhost(c?.item ?? null, c?.piece, !c?.error);
  }

  /** Why the ground tool can't paint cell (x, z) in the world as it is (or mid-stroke), or null. */
  function paintError(x: number, z: number, ground = stroke.current?.ground): PaintError | "same" | null {
    const { world, paint, unlocked } = state.current;
    if (!paint) return null;
    const w = { ...world, ground: ground ?? world.ground };
    const to = paint === "remove" ? null : paint;
    if (groundAt(w, x, z) === to) return "same";
    return canPaint(new WorldIndex(w, lookup), x, z, to, unlocked);
  }

  /** Paints the cell under the pointer into the current stroke. */
  function paintHere() {
    const scene = sceneRef.current;
    const s = stroke.current;
    const { world, paint } = state.current;
    if (!scene || !s || !paint || !hover.current) return;
    const cell = scene.pickCell(new THREE.Vector2(hover.current.x, hover.current.y));
    if (!cell) return;
    const err = paintError(cell.x, cell.z);
    if (err === "same") return;
    if (err) {
      if (!s.flashed) flash(t(`hub.errors.${PAINT_ERROR[err]}`));
      s.flashed = true;
      return;
    }
    const to = paint === "remove" ? null : paint;
    const w = { size: world.size, ground: s.ground };
    s.cells.push({ x: cell.x, z: cell.z, from: groundAt(w, cell.x, cell.z), to });
    s.ground = withGround(w, cell.x, cell.z, to);
    sfx.paint(to === "water");
    scene.previewGround(s.ground);
  }

  const apply = (a: Action, record = true) => {
    if (a.kind === "remove") sfx.remove();
    else sfx.place();
    updateSave((s) => {
      const w = s.worlds.find((x) => x.id === world.id)!;
      if (a.kind === "ground") {
        for (const c of a.cells) w.ground = withGround(w, c.x, c.z, c.to);
      } else if (a.kind === "place") {
        // Never below 0: the save schema rejects negative counts on the next load.
        if ((s.inventory[a.piece.item] ?? 0) <= 0) return;
        w.pieces.push(a.piece);
        s.inventory[a.piece.item] = (s.inventory[a.piece.item] ?? 0) - 1;
      } else {
        const i = w.pieces.findIndex((p) => samePiece(p, a.piece));
        // Only a piece that was really taken off goes back in the bag.
        if (i < 0) return;
        w.pieces.splice(i, 1);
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

  /** Why an undo/redo step can't run in the world as it is now (error key), or null. */
  const blocked = (a: Action): string | null => {
    if (a.kind === "ground") {
      // Each cell in order, as the stroke painted them; the unlocked square only grows.
      let ground = world.ground;
      for (const c of a.cells) {
        const w = { ...world, ground };
        const err = canPaint(new WorldIndex(w, lookup), c.x, c.z, c.to, unlocked);
        if (err) return PAINT_ERROR[err];
        ground = withGround(w, c.x, c.z, c.to);
      }
      return null;
    }
    if (a.kind === "remove") {
      const i = world.pieces.findIndex((p) => samePiece(p, a.piece));
      return i < 0 || !canRemove(world, lookup, i) ? "supports" : null;
    }
    if ((getSave().inventory[a.piece.item] ?? 0) <= 0) return "none";
    return canPlace(new WorldIndex(world, lookup), a.piece) ? "occupied" : null;
  };

  const doUndo = () => {
    const a = undo.current.pop();
    if (!a) return;
    const back = inverse(a);
    const why = blocked(back);
    if (why) {
      undo.current.push(a);
      return flash(t(`hub.errors.${why}`));
    }
    apply(back, false);
    redo.current.push(a);
  };
  const doRedo = () => {
    const a = redo.current.pop();
    if (!a) return;
    const why = blocked(a);
    if (why) {
      redo.current.push(a);
      return flash(t(`hub.errors.${why}`));
    }
    apply(a, false);
    undo.current.push(a);
  };

  // Pointer: left click places (or removes with Shift / in remove mode), middle click picks.
  const ndc = (e: PointerEvent) => {
    const r = host.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 };
  };
  const onMove = (e: PointerEvent) => {
    const d = down.current;
    if (longPress.current && d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) {
      clearTimeout(longPress.current);
      longPress.current = 0;
    }
    // While painting, only the finger (or mouse) that started the stroke moves the brush.
    if (stroke.current && e.pointerId !== stroke.current.pointerId) return;
    hover.current = ndc(e);
    if (stroke.current) paintHere();
    refreshGhost();
  };
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "touch") {
      fingers.current.add(e.pointerId);
      // A second finger: this is a pinch or a two-finger pan, not a tap.
      if (fingers.current.size > 1) {
        gesture.current = true;
        clearTimeout(longPress.current);
        longPress.current = 0;
      }
    }
    down.current = { x: e.clientX, y: e.clientY, button: e.button };
    if (e.pointerType === "touch" && fingers.current.size === 1 && !state.current.paint) {
      const at = ndc(e);
      longPress.current = window.setTimeout(() => {
        longPress.current = 0;
        if (gesture.current || fingers.current.size !== 1) return;
        hover.current = at;
        const i = hoveredPiece();
        const p = i === null ? null : world.pieces[i];
        if (!p) return;
        down.current = null; // the finger lifting now places nothing
        navigator.vibrate?.(15);
        choose(p.item);
        if ((getSave().inventory[p.item] ?? 0) <= 0) flash(t("hub.errors.none"));
      }, 500);
    }
    // A second finger means a camera gesture (two fingers), not painting: drop the stroke.
    if (stroke.current && e.pointerId !== stroke.current.pointerId) {
      stroke.current = null;
      sceneRef.current?.previewGround(state.current.world.ground);
      return;
    }
    // Ground tool: left button (or one finger) paints while held.
    if (state.current.paint && e.button === 0 && e.isPrimary) {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      hover.current = ndc(e);
      stroke.current = {
        pointerId: e.pointerId,
        ground: state.current.world.ground,
        cells: [],
        flashed: false,
      };
      paintHere();
    }
  };
  const endStroke = () => {
    const s = stroke.current;
    stroke.current = null;
    if (s?.cells.length) apply({ kind: "ground", cells: s.cells });
    else if (s) sceneRef.current?.previewGround(state.current.world.ground);
  };
  const liftFinger = (e: PointerEvent) => {
    clearTimeout(longPress.current);
    longPress.current = 0;
    if (e.pointerType !== "touch") return false;
    fingers.current.delete(e.pointerId);
    const wasGesture = gesture.current;
    if (!fingers.current.size) gesture.current = false;
    return wasGesture;
  };
  const onUp = (e: PointerEvent) => {
    if (liftFinger(e)) {
      down.current = null;
      if (stroke.current) endStroke();
      return;
    }
    const d = down.current;
    down.current = null;
    if (stroke.current) return endStroke();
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

  // Moving the view with WASD / the arrows (DECISIONS.md 126): the keys held
  // are kept across redraws (the hotkeys below are set up again on each), and
  // it moves by time, not by frame, so it's as fast on any screen. Speed
  // grows with the zoom, and eases in so a tap only nudges it.
  const panKeys = useRef(new Set<string>());
  const panLoop = useRef<() => void>(() => {});
  useEffect(() => {
    const keys = panKeys.current;
    let raf = 0;
    let last = 0;
    let held = 0;
    const tick = (now: number) => {
      raf = 0;
      const scene = sceneRef.current;
      if (!scene || !keys.size) {
        held = 0;
        return;
      }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      held += dt;
      const fwd = new THREE.Vector3();
      scene.camera.getWorldDirection(fwd);
      fwd.y = 0;
      fwd.normalize();
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
      const v = new THREE.Vector3();
      if (keys.has("w") || keys.has("arrowup")) v.add(fwd);
      if (keys.has("s") || keys.has("arrowdown")) v.sub(fwd);
      if (keys.has("d") || keys.has("arrowright")) v.add(right);
      if (keys.has("a") || keys.has("arrowleft")) v.sub(right);
      if (v.lengthSq() > 0) {
        // Cells a second: a third of the way to what's looked at, 2.5–9.
        const dist = scene.camera.position.distanceTo(scene.controls.target);
        const speed = Math.min(9, Math.max(2.5, dist / 3)) * Math.min(1, 0.3 + held / 0.35);
        v.normalize().multiplyScalar(speed * dt);
        scene.camera.position.add(v);
        scene.controls.target.add(v);
        scene.controls.update();
      }
      raf = requestAnimationFrame(tick);
    };
    panLoop.current = () => {
      if (raf) return;
      last = 0;
      raf = requestAnimationFrame(tick);
    };
    const up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    // Let go of everything when the window loses focus (no key stuck down).
    const blur = () => keys.clear();
    addEventListener("keyup", up);
    addEventListener("blur", blur);
    return () => {
      removeEventListener("keyup", up);
      removeEventListener("blur", blur);
      cancelAnimationFrame(raf);
      keys.clear();
    };
  }, []);

  // Keyboard (§5: build hotkeys)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (paused || e.defaultPrevented) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select")) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === "z") return (e.preventDefault(), doUndo());
      if ((e.ctrlKey || e.metaKey) && key === "y") return (e.preventDefault(), doRedo());
      if (key === "r") setRot((r) => ((r + (e.shiftKey ? 3 : 1)) % 4) as Rot);
      else if (key === "escape") {
        if (bag) setBag(false);
        else if (selected || removeMode || paint) {
          setSelected(null);
          setRemoveMode(false);
          setPaint(null);
        } else {
          openFrom(document.querySelector(".hud-menu"));
          go("#/menu");
        }
      } else if (key === "x" || key === "delete") {
        setRemoveMode((m) => !m);
        setPaint(null);
      } else if (key === "g") toggleGround();
      else if (key === "i" || key === "b" || key === "e") setBag((o) => !o);
      else if (key === "/") {
        // Search the bag: open it and type.
        e.preventDefault();
        setBag(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      } else if (key === "p") {
        // The window grows out of the Play button, as if it was clicked.
        openFrom(document.querySelector(".hud-play"));
        go("#/play");
      } else if (key === "c") go("#/collection");
      else if (key === "o" && save.boxes.length) {
        openFrom(document.querySelector(".hud-boxes"));
        go("#/boxes");
      } else if (key === "h") setHelp((o) => !o);
      else if (key === "m") toggleSound();
      else if (/^[1-9]$/.test(key)) {
        const id = hotbar[Number(key) - 1];
        if (id) {
          setSelected(id);
          setRemoveMode(false);
          setPaint(null);
        }
      } else if (["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"].includes(key)) {
        panKeys.current.add(key);
        e.preventDefault();
        panLoop.current();
      }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  const owned = useMemo(
    () =>
      Object.entries(save.inventory)
        .filter(([id, n]) => n > 0 && lookup(id))
        .map(([id, n]) => ({ item: lookup(id)!, n }))
        .sort(
          (a, b) =>
            MENU_TABS.indexOf(menuTab(a.item)) - MENU_TABS.indexOf(menuTab(b.item)) ||
            RARITIES.indexOf(a.item.rarity) - RARITIES.indexOf(b.item.rarity) ||
            a.item.id.localeCompare(b.item.id),
        ),
    [save.inventory],
  );
  const tabs = MENU_TABS.filter((c) => owned.some((o) => menuTab(o.item) === c));
  const shown = owned.filter((o) =>
    query.trim() ? matches(itemName(o.item.id), query) : tab === "all" || menuTab(o.item) === tab,
  );
  const pins = pinned.filter((id) => (save.inventory[id] ?? 0) > 0);
  const hotbar = [...pins, ...owned.map((o) => o.item.id).filter((id) => !pins.includes(id))].slice(0, 9);

  const choose = (id: string | null) => {
    setSelected(id);
    setRemoveMode(false);
    setPaint(null);
    // An item picked from the bag (or the world) that isn't on the hotbar
    // replaces the selected slot, like swapping what's in your hand; with
    // nothing selected it takes the last slot.
    if (id && !hotbar.includes(id)) {
      const slot = selected ? hotbar.indexOf(selected) : -1;
      setPinned(slot >= 0 ? hotbar.map((h, i) => (i === slot ? id : h)) : [...hotbar.slice(0, 8), id]);
    }
  };
  const pickPaint = (p: Paint) => {
    lastPaint.current = p;
    setPaint(p);
    setSelected(null);
    setRemoveMode(false);
    setBag(false);
  };
  // Sound on/off from the HUD (the same setting as in Settings).
  const toggleSound = () => updateSave((s) => void (s.settings.sound = !s.settings.sound));
  const toggleGround = () => (state.current.paint ? setPaint(null) : pickPaint(lastPaint.current));
  const ring = nextRing(progress);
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
        onPointerLeave={() => {
          if (!stroke.current) hover.current = null;
          refreshGhost();
        }}
        onPointerCancel={(e) => {
          liftFinger(e);
          down.current = null;
          endStroke();
        }}
        onContextMenu={(e) => e.preventDefault()}
        onAuxClick={(e) => e.preventDefault()}
      />
      <div class="bubbles" ref={bubbleLayer} aria-hidden="true" />

      <div class="hud hud-tl">
        <button
          class="hud-btn hud-menu"
          onClick={() => go("#/menu")}
          title={`${t("menu.title")} (Esc)`}
          aria-label={t("menu.title")}
        >
          <Icon name="menu" />
        </button>
        <button class="hud-plaque" onClick={() => go("#/worlds")} title={t("nav.worlds")}>
          <span class="hud-plaque-name">{world.name}</span>
          <span class="hud-plaque-sub">{t("worlds.pieces", { count: world.pieces.length })}</span>
        </button>
      </div>

      <div class="hud hud-tr">
        {save.boxes.length > 0 && (
          <button
            class="hud-chip hud-boxes"
            onClick={() => go("#/boxes")}
            title={`${t("boxes.open", { count: save.boxes.length })} (O)`}
            aria-label={t("boxes.open", { count: save.boxes.length })}
          >
            <Icon name="gift" size={20} /> {save.boxes.length}
          </button>
        )}
        <Clock hour={hour} auto={timeSetting === "auto"} onPreview={setTimePreview} onSet={setTime} />
        <button
          class="hud-chip hud-extra"
          onClick={() => go("#/collection")}
          title={`${t("nav.collection")} (C)`}
        >
          <Icon name="box" size={20} /> {discovered} / {items.length}
        </button>
        <SoundButton onToggle={toggleSound} />
        <button
          class="hud-btn hud-extra"
          onClick={() => go("#/stats")}
          title={t("nav.stats")}
          aria-label={t("nav.stats")}
        >
          <Icon name="stats" />
        </button>
        <button
          class="hud-btn hud-extra"
          onClick={() => go("#/settings")}
          title={t("nav.settings")}
          aria-label={t("nav.settings")}
        >
          <Icon name="settings" />
        </button>
      </div>

      <button class="hud-play" onClick={() => go("#/play")} title={`${t("hub.play")} (P)`}>
        <Icon name="play" size={34} />
        <span>{t("hub.play")}</span>
        <span class="hud-key kbd-only">P</span>
        {dailyOpen && (
          <span class="hud-daily" title={t("hub.dailyOpen")} aria-label={t("hub.dailyOpen")}>
            !
          </span>
        )}
      </button>

      {DEBUG && (
        <DebugOverlay scene={() => sceneRef.current} movers={() => creaturesRef.current?.count ?? 0} />
      )}

      <div class="hud-help">
        {help ? (
          <button class="hud-helptext" onClick={() => setHelp(false)}>
            {t("hub.help")}
          </button>
        ) : (
          <button
            class="hud-btn small"
            onClick={() => setHelp(true)}
            title={`${t("hub.controls")} (H)`}
            aria-label={t("hub.controls")}
          >
            <Icon name="help" size={20} />
          </button>
        )}
      </div>

      {toast && (
        <div class="hud-toast" role="status">
          {toast}
        </div>
      )}

      <div class="hud-bottom">
        {bagView.render && (
          <div class={`hud-bag ${bagView.leaving ? "leaving" : ""}`} inert={bagView.leaving}>
            <div class="row hub-tabs">
              <b>{t("hub.inventory")}</b>
              <input
                ref={searchRef}
                type="search"
                class="hub-search grow"
                placeholder={t("hub.search.placeholder")}
                aria-label={t("hub.search.label")}
                value={query}
                onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
                onKeyDown={(e) => {
                  // Enter takes the first match into your hand; Esc clears, then leaves the field.
                  if (e.key === "Enter" && shown[0]) {
                    choose(shown[0].item.id);
                    (e.target as HTMLInputElement).blur();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    if (query) setQuery("");
                    else (e.target as HTMLInputElement).blur();
                  }
                }}
              />
              <button
                class={`btn small ${tab === "all" && !query.trim() ? "primary" : ""}`}
                onClick={() => (setTab("all"), setQuery(""))}
              >
                {t("hub.all")}
              </button>
              {tabs.map((c) => (
                <button
                  key={c}
                  class={`btn small ${tab === c && !query.trim() ? "primary" : ""}`}
                  onClick={() => (setTab(c), setQuery(""))}
                >
                  {t(`menuTabs.${c}`)}
                </button>
              ))}
            </div>
            <div class="hub-items">
              {shown.length === 0 && (
                <p class="muted">
                  {query.trim() ? t("hub.search.none", { query: query.trim() }) : t("hub.empty")}
                </p>
              )}
              {shown.map(({ item, n }) => (
                <button
                  key={item.id}
                  class={`hub-card rarity ${item.rarity} ${selected === item.id ? "on" : ""}`}
                  onClick={() => choose(selected === item.id ? null : item.id)}
                  title={itemName(item.id)}
                >
                  <Thumb item={item} size={56} />
                  <TerrainBadge item={item} />
                  <span class="hub-count">{n}</span>
                  <span class="hub-name">{itemName(item.id)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {paint && (
          <div class="hud-paint" role="toolbar" aria-label={t("hub.ground.tool")}>
            {GROUND_TYPES.map((g) => (
              <button
                key={g}
                class={`hud-swatch ${paint === g ? "on" : ""}`}
                onClick={() => pickPaint(g)}
                aria-pressed={paint === g}
              >
                <span class={`swatch ${g}`} />
                <span>{t(`hub.ground.types.${g}`)}</span>
              </button>
            ))}
            <button
              class={`hud-swatch ${paint === "remove" ? "on bad" : ""}`}
              onClick={() => pickPaint("remove")}
              aria-pressed={paint === "remove"}
            >
              <span class="swatch none" />
              <span>{t("hub.ground.remove")}</span>
            </button>
          </div>
        )}
        <div class="hud-label">
          {paint
            ? `${t("hub.ground.painting")} · ${
                ring
                  ? t("hub.ground.next", { size: ring.size, count: ring.at - progress })
                  : t("hub.ground.all")
              }`
            : removeMode
              ? t("hub.removing")
              : sel
                ? `${itemName(sel.id)} · ${t("hub.rotateHint")}`
                : owned.length
                  ? t("hub.pickHint")
                  : t("hub.empty")}
        </div>
        <div class="hud-bar">
          <div class="hud-tools">
            <button
              class={`hud-tool ${removeMode ? "on bad" : ""}`}
              onClick={() => {
                setRemoveMode((m) => !m);
                setPaint(null);
              }}
              title={`${t("hub.remove")} · ${t("hub.removeHint")}`}
              aria-label={t("hub.remove")}
            >
              <Icon name="remove" />
            </button>
            <button
              class={`hud-tool ${paint ? "on" : ""}`}
              onClick={toggleGround}
              title={`${t("hub.ground.tool")} (G)`}
              aria-label={t("hub.ground.tool")}
              aria-pressed={!!paint}
            >
              <Icon name="ground" />
            </button>
            <button
              class="hud-tool"
              onClick={() => setRot((r) => ((r + 1) % 4) as Rot)}
              title={t("hub.rotate")}
              aria-label={t("hub.rotate")}
            >
              <Icon name="rotate" />
            </button>
            <button
              class="hud-tool"
              onClick={doUndo}
              title={`${t("hub.undo")} (Ctrl+Z)`}
              aria-label={t("hub.undo")}
            >
              <Icon name="undo" />
            </button>
            <button
              class="hud-tool"
              onClick={doRedo}
              title={`${t("hub.redo")} (Ctrl+Y)`}
              aria-label={t("hub.redo")}
            >
              <Icon name="redo" />
            </button>
            <button
              class="hud-tool"
              onClick={() => sceneRef.current?.resetView()}
              title={t("hub.resetView")}
              aria-label={t("hub.resetView")}
            >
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
                  {item && <TerrainBadge item={item} />}
                  {item && <span class="hud-slot-n">{save.inventory[item.id]}</span>}
                  <span class="hud-slot-key kbd-only">{i + 1}</span>
                </button>
              );
            })}
          </div>
          <button
            class={`hud-tool bag ${bag ? "on" : ""}`}
            onClick={() => setBag((o) => !o)}
            title={`${t("hub.inventory")} (I)`}
            aria-label={t("hub.inventory")}
            aria-expanded={bag}
          >
            <Icon name="bag" />
            <span class="hud-tool-n">{owned.length}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

const samePiece = (a: Piece, b: Piece) =>
  a.item === b.item && a.x === b.x && a.y === b.y && a.z === b.z && a.rot === b.rot && a.edge === b.edge;
