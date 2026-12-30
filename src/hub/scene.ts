// The 3D builder scene (DESIGN.md §10.3–10.7): renderer, camera, lights, base
// plate, instanced pieces, picking and the placement ghost. Renders on demand.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Item } from "../catalog/schema";
import type { Piece, World } from "../storage/schema";
import { loadPrepared, pieceMatrix, tableDrop, type Prepared } from "./models";
import { WorldIndex, onTables } from "./world";
import { Terrain } from "./terrain";
import { RoadMarks } from "./roadmarks";
import { lighting, mix as mixHex, type Lighting } from "./daylight";

export interface Hit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  /** Index into world.pieces, or null for the base plate. */
  piece: number | null;
}

const GHOST_OK = new THREE.MeshBasicMaterial({
  color: 0x3ec46d,
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
});
const GHOST_BAD = new THREE.MeshBasicMaterial({
  color: 0xe04848,
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
});

/** Items that give light at night (§10.9): a warm halo and a pool of light. */
const GLOWS = /light_post|lamp|lantern|candles|campfire|torch/;

/**
 * What the world does behind a window (§10.7): "live" with no window;
 * "behind" a menu it goes on (movers move, heard muffled) 15 times a second
 * but isn't drawn: the window's blurred backdrop would have to be blurred
 * again for every frame, the dearest thing on a weak graphics card. "still"
 * during a round: nothing moves. Either way a frame asked for (a resize, the
 * clock) is still drawn.
 */
export type Backdrop = "live" | "behind" | "still";
const BEHIND_MS = 1000 / 15;

/**
 * Resolution steps for a slow graphics card (§10.7): the share of the full
 * pixel ratio. A step down when the world can't keep 36 frames a second while
 * the graphics, not the code, are what's slow. Never back up in a session:
 * with vsync, frame times can't show the room to.
 */
export const QUALITY_STEPS = [1, 0.75, 0.6];
const SLOW_FRAME_MS = 28;
const SAMPLE_FRAMES = 90;
const SAMPLE_MS = 3000;

export class HubScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  /** Invisible plane at level 0 over the whole world, for picking cells with or without ground. */
  private plate: THREE.Mesh;
  readonly terrain = new Terrain();
  /** Side of the buildable square (unlock rings, §10.8). */
  unlocked = 8;
  /** The sun by day, the moon by night (§10.9). */
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sky = skyCanvas();
  /** Night lights: one Points draw for all halos, one instanced draw for the pools on the ground. */
  private halos = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({
      map: glowTexture(),
      color: 0xffc46b,
      size: 3,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  private pools = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: glowTexture(),
      color: 0xffb35c,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    128,
  );
  /** Hour shown (0–24) and its light, applied in setWorld too (it places the sun). */
  private hour = 12;
  private light: Lighting = lighting(12);
  private groups = new Map<string, { meshes: THREE.InstancedMesh[]; pieces: number[] }>();
  private ghost = new THREE.Group();
  /** Build mode: which way each road runs. */
  private roads: RoadMarks;
  /** The previewed piece counts in the road marks (a road tile). */
  private ghostRoad = false;
  private world: World | null = null;
  private frame = 0;
  private resizeObs: ResizeObserver;
  /** Items drawn elsewhere (movers); not instanced here. */
  skipItem: (item: Item) => boolean = () => false;
  /** Extra objects to pick (movers); userData.piece holds the piece index. */
  extraPickables: () => THREE.Object3D[] = () => [];
  /** Called every animation frame while something moves (creatures). */
  onTick: ((dt: number) => boolean) | null = null;
  /** For the ?debug overlay: frame times of the last second, last frame's draw stats. */
  readonly stats = { frames: [] as number[], calls: 0, triangles: 0, ms: 0 };
  private last = 0;
  private backdrop: Backdrop = "live";
  /** A frame was asked for from outside the loop: draw it even behind a window. */
  private asked = false;
  /** The movers' tick has thrown (told once in the console). */
  private tickFailed = false;
  /** Index into QUALITY_STEPS; adaptive unless localStorage "lg.fullres" is "1" (the test harness). */
  quality = 0;
  private adaptive = true;
  /** Frame gaps and code times of continuous live frames, to judge the step. */
  private gaps: number[] = [];
  private codeMs: number[] = [];
  private since = 0;

  constructor(
    private host: HTMLElement,
    private lookup: (id: string) => Item | undefined,
    shadows: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    try {
      this.adaptive = localStorage.getItem("lg.fullres") !== "1";
    } catch {
      /* storage blocked: stay adaptive */
    }
    this.applyPixelRatio();
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    host.append(this.renderer.domElement);
    this.renderer.domElement.style.display = "block";
    // A lost WebGL context (driver reset, sleep, GPU pressure) comes back blank:
    // three.js re-uploads everything on restore, we only need to draw again.
    this.renderer.domElement.addEventListener("webglcontextrestored", () => this.render());
    this.scene.background = this.sky.texture;
    this.scene.fog = new THREE.Fog(0xd6eef8, 90, 220);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.mouseButtons = {
      LEFT: null as unknown as THREE.MOUSE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.screenSpacePanning = false;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 70;
    this.controls.addEventListener("change", () => this.render());

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x7d8a6a, 1.6);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    // Rounded, smooth-shaded models (platformer blocks) would shadow
    // themselves in stripes ("acne") without a little bias.
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);

    this.plate = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.plate.rotation.x = -Math.PI / 2;
    this.scene.add(this.plate);
    this.scene.add(this.terrain.group);
    this.halos.visible = this.pools.visible = false;
    this.pools.count = 0;
    this.pools.frustumCulled = false;
    this.scene.add(this.halos, this.pools);
    this.scene.add(this.ghost);
    this.roads = new RoadMarks(lookup);
    this.scene.add(this.roads.mesh);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(host);
    this.resize();
  }

  setShadows(on: boolean) {
    this.renderer.shadowMap.enabled = on;
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.material && !Array.isArray(m.material)) (m.material as THREE.Material).needsUpdate = true;
    });
    this.render();
  }

  /** Sets the world and (re)builds every piece. */
  async setWorld(world: World) {
    const fresh = this.world?.id !== world.id;
    this.world = world;
    const { x, z } = world.size;
    this.plate.scale.set(x, z, 1);
    this.plate.position.set(x / 2, 0, z / 2);
    this.terrain.update(world, this.unlocked);
    this.roads.update(world);
    this.ghostRoad = false;
    const s = Math.max(x, z);
    this.placeLights();
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -s * 0.75;
    cam.right = cam.top = s * 0.75;
    cam.far = s * 3;
    cam.updateProjectionMatrix();
    if (fresh) this.resetView();
    await this.rebuild();
  }

  /** Sets the time of day (0–24): light, sky, fog, water, stars and moon. */
  setTime(hour: number) {
    if (Math.abs(hour - this.hour) < 1e-4) return;
    this.hour = hour;
    this.light = lighting(hour);
    this.placeLights();
    this.render();
  }

  get timeOfDay(): number {
    return this.hour;
  }

  /** How strongly lamps glow: 0 by day, rising through dusk to 1 at night. */
  get nightGlow(): number {
    return Math.max(0, (this.light.night - 0.15) / 0.85);
  }

  private placeLights() {
    const l = this.light;
    const size = this.world?.size ?? { x: 32, z: 32 };
    const c = new THREE.Vector3(size.x / 2, 0, size.z / 2);
    const s = Math.max(size.x, size.z);
    const dir = new THREE.Vector3(...l.dir);
    this.sun.position.copy(c).addScaledVector(dir, s * 1.1);
    this.sun.target.position.copy(c);
    this.sun.color.setHex(l.light);
    this.sun.intensity = l.lightIntensity;
    this.hemi.color.setHex(l.hemiSky);
    this.hemi.groundColor.setHex(l.hemiGround);
    this.hemi.intensity = l.hemiIntensity;
    (this.scene.fog as THREE.Fog).color.setHex(l.fog);
    const glow = this.nightGlow;
    (this.halos.material as THREE.PointsMaterial).opacity = glow;
    (this.pools.material as THREE.MeshBasicMaterial).opacity = glow * 0.55;
    this.halos.visible = glow > 0.02 && this.pools.count > 0;
    this.pools.visible = this.halos.visible;
    this.sky.paint(l);
    const u = this.terrain.waterMaterial.uniforms;
    u.uLight!.value = l.water;
    (u.uSky!.value as THREE.Color).setHex(l.sky[2]);
    (u.uSkyTop!.value as THREE.Color).setHex(l.sky[0]);
    (u.uSun!.value as THREE.Vector3).copy(dir);
    // Glints follow the light: bright by day, a soft silver path under the moon.
    (u.uSunColor!.value as THREE.Color)
      .setHex(l.light)
      .multiplyScalar(Math.min(1, l.lightIntensity / 2) + 0.25);
  }

  /** The world cell under a screen point, on the level-0 plane (ignores pieces). */
  pickCell(ndc: THREE.Vector2): { x: number; z: number } | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = ray.intersectObject(this.plate)[0];
    return hit ? { x: Math.floor(hit.point.x), z: Math.floor(hit.point.z) } : null;
  }

  /** Outline of one cell while painting; null hides it. */
  setCursor(cell: { x: number; z: number } | null, ok = true) {
    this.terrain.setCursor(cell, ok);
    this.render();
  }

  /** Shows ground while a paint stroke is in progress, before it is saved. */
  previewGround(ground: string) {
    if (!this.world) return;
    this.terrain.update({ size: this.world.size, ground }, this.unlocked);
    this.render();
  }

  setUnlocked(size: number) {
    if (size === this.unlocked) return;
    this.unlocked = size;
    if (this.world) this.terrain.update(this.world, size);
    this.render();
  }

  /**
   * Build grid while building; buildable area while painting ground. Painting
   * also takes one-finger touch drags (the camera keeps two fingers).
   */
  setOverlay(grid: boolean, paint: boolean) {
    this.terrain.setOverlay(grid || paint, paint);
    this.roads.visible = grid || paint;
    this.controls.touches.ONE = paint ? (null as unknown as THREE.TOUCH) : THREE.TOUCH.ROTATE;
    this.render();
  }

  /** Frames the painted ground (the whole world if there is none). */
  resetView() {
    if (!this.world) return;
    const { size, ground } = this.world;
    let x0 = size.x,
      z0 = size.z,
      x1 = 0,
      z1 = 0;
    for (let i = 0; i < ground.length; i++)
      if (ground[i] !== ".") {
        const x = i % size.x,
          z = Math.floor(i / size.x);
        x0 = Math.min(x0, x);
        z0 = Math.min(z0, z);
        x1 = Math.max(x1, x + 1);
        z1 = Math.max(z1, z + 1);
      }
    if (x1 <= x0) [x0, z0, x1, z1] = [0, 0, size.x, size.z];
    const s = Math.max(x1 - x0, z1 - z0, 10) * 1.45;
    const cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    this.controls.target.set(cx, 0, cz);
    this.camera.position.set(cx + s * 0.55, s * 0.75, cz + s * 0.85);
    this.controls.update();
    this.render();
  }

  /** Rebuilds instanced meshes for the given items (all when omitted). */
  async rebuild(itemIds?: string[]) {
    const world = this.world;
    if (!world) return;
    const byItem = new Map<string, number[]>();
    world.pieces.forEach((p, i) => byItem.set(p.item, [...(byItem.get(p.item) ?? []), i]));
    const ids = itemIds ?? [...new Set([...byItem.keys(), ...this.groups.keys()])];
    const index = new WorldIndex(world, this.lookup);
    await Promise.all(
      ids.map(async (id) => {
        const old = this.groups.get(id);
        const list = byItem.get(id) ?? [];
        const item = this.lookup(id);
        let prep: Prepared | null = null;
        if (item && list.length && !this.skipItem(item)) prep = await loadPrepared(item).catch(() => null);
        const drops = prep ? await Promise.all(list.map((pi) => this.dropOf(world.pieces[pi]!, index))) : [];
        if (this.world !== world) return;
        if (old)
          for (const m of old.meshes) {
            this.scene.remove(m);
            m.dispose();
          }
        this.groups.delete(id);
        if (!prep || !list.length) return;
        const meshes = prep.parts.map((part) => {
          const m = new THREE.InstancedMesh(part.geometry, part.material, list.length);
          m.castShadow = m.receiveShadow = true;
          list.forEach((pi, k) =>
            m.setMatrixAt(k, pieceMatrix(prep!, world.pieces[pi]!, drops[k]).multiply(part.local)),
          );
          m.instanceMatrix.needsUpdate = true;
          m.computeBoundingSphere();
          m.userData.item = id;
          this.scene.add(m);
          return m;
        });
        this.groups.set(id, { meshes, pieces: list });
      }),
    );
    if (this.world === world) await this.rebuildGlows(world);
    this.render();
  }

  /**
   * How far below its cell a piece is drawn: a prop or decor on a table
   * stands on the table's top (catalog `surface`), not on its cell's floor.
   */
  async dropOf(piece: Piece, index?: WorldIndex): Promise<number> {
    const world = this.world;
    const item = this.lookup(piece.item);
    if (!world || !item || !onTables(item)) return 0;
    const table = (index ?? new WorldIndex(world, this.lookup)).tableUnder(piece);
    const prep = table && (await loadPrepared(table.item).catch(() => null));
    return prep ? tableDrop(prep) : 0;
  }

  private async rebuildGlows(world: World) {
    const pos: number[] = [];
    const m = new THREE.Matrix4();
    let n = 0;
    for (const p of world.pieces) {
      const item = this.lookup(p.item);
      if (!item || !GLOWS.test(item.id) || n >= this.pools.instanceMatrix.count) continue;
      const prep = await loadPrepared(item).catch(() => null);
      const drop = await this.dropOf(p);
      if (!prep || this.world !== world) continue;
      const b = prep.box;
      const top = new THREE.Vector3(
        (b.min.x + b.max.x) / 2,
        b.min.y + (b.max.y - b.min.y) * 0.85,
        (b.min.z + b.max.z) / 2,
      );
      top.applyMatrix4(pieceMatrix(prep, p, drop));
      pos.push(top.x, top.y, top.z);
      this.pools.setMatrixAt(n++, m.makeTranslation(top.x, p.y - drop + 0.03, top.z));
    }
    if (this.world !== world) return;
    this.halos.geometry.dispose();
    this.halos.geometry = new THREE.BufferGeometry();
    this.halos.geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    this.pools.count = n;
    this.pools.instanceMatrix.needsUpdate = true;
    this.placeLights();
  }

  /** What's under the pointer (NDC coordinates). */
  pick(ndc: THREE.Vector2): Hit | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const meshes = [...this.groups.values()].flatMap((g) => g.meshes);
    const extra = this.extraPickables();
    const hits = ray.intersectObjects([...meshes, ...extra, this.plate], true);
    for (const h of hits) {
      if (h.object === this.plate) return { point: h.point, normal: new THREE.Vector3(0, 1, 0), piece: null };
      const moverRoot = extra.find((g) => g === h.object || g.getObjectById(h.object.id));
      if (moverRoot)
        return {
          point: h.point,
          normal: new THREE.Vector3(0, 1, 0),
          piece: moverRoot.userData.piece as number,
        };
      const mesh = h.object as THREE.InstancedMesh;
      if (h.instanceId === undefined || !h.face) continue;
      const g = this.groups.get(mesh.userData.item as string);
      const inst = new THREE.Matrix4();
      mesh.getMatrixAt(h.instanceId, inst);
      const normal = h.face.normal
        .clone()
        .applyMatrix3(new THREE.Matrix3().getNormalMatrix(inst))
        .normalize();
      return { point: h.point, normal, piece: g?.pieces[h.instanceId] ?? null };
    }
    return null;
  }

  /** Shows a see-through preview of `item` at `piece`, green if valid. */
  async setGhost(item: Item | null, piece?: Piece, valid = true) {
    this.ghost.clear();
    // A road tile being placed: show how it would join up; a conveyor, which way it runs.
    const road = !!((item?.exits || item?.belt) && piece && valid);
    if (this.world && (road || this.ghostRoad)) this.roads.update(this.world, road ? piece : undefined);
    this.ghostRoad = road;
    if (item && piece) {
      const prep = await loadPrepared(item).catch(() => null);
      // On a table: the preview stands on its top, where the piece will be.
      const drop = this.world ? await this.dropOf({ ...piece, item: item.id }) : 0;
      if (prep) {
        const root = pieceMatrix(prep, piece, drop);
        for (const part of prep.parts) {
          const m = new THREE.Mesh(part.geometry, valid ? GHOST_OK : GHOST_BAD);
          m.matrixAutoUpdate = false;
          m.matrix.copy(root).multiply(part.local);
          this.ghost.add(m);
        }
      }
    }
    this.render();
  }

  /** Highlights a piece in red (remove mode). */
  highlightPiece(index: number | null) {
    this.ghost.clear();
    const p = index === null ? null : this.world?.pieces[index];
    const item = p ? this.lookup(p.item) : undefined;
    if (p && item) void this.setGhost(item, p, false);
    else this.render();
  }

  /** Asks for a frame (drawn on the next animation frame). */
  render = () => {
    this.asked = true;
    this.schedule();
  };

  private schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      // Behind a menu: wait for the next of 15 steps a second.
      if (this.backdrop === "behind" && !this.asked && this.last && now - this.last < BEHIND_MS - 2) {
        this.schedule();
        return;
      }
      const gap = this.last ? now - this.last : 0;
      const dt = Math.min(0.1, gap / 1000);
      this.last = now;
      const t0 = performance.now();
      // During a round nothing moves: a frame is drawn only when asked (a resize).
      const moving = this.backdrop !== "still";
      let more: boolean;
      // An error in the movers mustn't end the loop: the world would freeze
      // with the menus still working. Told once; the frame goes on.
      try {
        more = (moving && this.onTick?.(dt)) || false;
      } catch (e) {
        if (!this.tickFailed) console.error("The world's tick failed:", e);
        this.tickFailed = true;
        more = moving;
      }
      // Water moves: keep animating while there is any.
      if (moving && this.terrain.hasWater) {
        this.terrain.tick(now / 1000);
        more = true;
      }
      const draw = this.backdrop === "live" || this.asked;
      this.asked = false;
      const st = this.stats;
      if (draw) {
        this.renderer.render(this.scene, this.camera);
        st.ms = performance.now() - t0;
        st.calls = this.renderer.info.render.calls;
        st.triangles = this.renderer.info.render.triangles;
        st.frames.push(now);
      }
      while (st.frames.length && st.frames[0]! < now - 1000) st.frames.shift();
      if (gap && this.backdrop === "live") this.judge(now, gap, st.ms);
      if (more) this.schedule();
      else this.last = 0;
    });
  }

  /** Sets what the world does behind a window (see Backdrop). */
  setBackdrop(b: Backdrop) {
    if (b === this.backdrop) return;
    this.backdrop = b;
    this.last = 0;
    this.gaps = [];
    this.codeMs = [];
    // Going behind: the frame on screen stays. Coming back: draw and move on.
    if (b === "live") this.render();
    else this.schedule();
  }

  private applyPixelRatio() {
    const r = Math.min(devicePixelRatio, 1.5) * QUALITY_STEPS[this.quality]!;
    if (Math.abs(this.renderer.getPixelRatio() - r) < 1e-3) return;
    this.renderer.setPixelRatio(r);
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h);
  }

  /**
   * One continuous live frame: its gap since the last and the code's share.
   * Judged every 90 frames or 3 seconds. Long gaps (a model loading, the tab
   * coming back) aren't the graphics.
   */
  private judge(now: number, gap: number, codeMs: number) {
    if (!this.adaptive || this.quality >= QUALITY_STEPS.length - 1 || gap > 250) return;
    if (!this.gaps.length) this.since = now;
    this.gaps.push(gap);
    this.codeMs.push(codeMs);
    if (this.gaps.length < SAMPLE_FRAMES && (now - this.since < SAMPLE_MS || this.gaps.length < 10)) return;
    const g = median(this.gaps),
      c = median(this.codeMs);
    this.gaps = [];
    this.codeMs = [];
    // Slow, and most of the frame isn't our code: fewer pixels will help.
    if (g > SLOW_FRAME_MS && c < g * 0.6) {
      this.quality++;
      this.applyPixelRatio();
    }
  }

  resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.sky.resize(w / h);
    this.render();
  }

  /** Canvas snapshot (worlds page thumbnail). */
  snapshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL("image/jpeg", 0.6);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.resizeObs.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.sky.dispose();
    this.renderer.domElement.remove();
  }
}

/** Vertical sky gradient as a screen-space background. */
/**
 * The sky behind the world: a screen-sized canvas (kept to the view's aspect,
 * so the moon stays round) with the gradient, and at night stars and a moon.
 * Painted only when the look changes.
 */
function skyCanvas() {
  const H = 512;
  const c = document.createElement("canvas");
  c.width = H * 2;
  c.height = H;
  const g = c.getContext("2d")!;
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
  // The same stars every night: fixed seed, in the upper part of the view.
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const stars = Array.from({ length: 260 }, () => ({
    x: rnd(),
    y: rnd() ** 1.6 * 0.75,
    r: 0.6 + rnd() * 1.3,
    a: 0.5 + rnd() * 0.5,
  }));
  // Puffy clouds by day: a few clusters of soft circles, fixed like the stars.
  // Placed by hand: away from the sun (top left), smaller towards the horizon.
  const clouds = [
    [0.34, 0.16, 1],
    [0.56, 0.08, 0.8],
    [0.78, 0.2, 1.1],
    [0.97, 0.1, 0.9],
    [0.05, 0.4, 0.8],
    [0.47, 0.36, 0.7],
    [0.71, 0.44, 0.6],
  ].map(([x, y, s]) => ({
    x: x!,
    y: y!,
    s: s!,
    puffs: Array.from({ length: 6 }, (_, k) => ({
      dx: (k - 2.5) * 0.5 + rnd() * 0.3,
      dy: -rnd() * 0.5,
      r: 0.5 + rnd() * 0.5,
    })),
  }));
  let look: Pick<Lighting, "sky" | "stars" | "night"> = {
    sky: [0x3f8fe0, 0x8fcaf2, 0xd2ecf8],
    stars: 0,
    night: 0,
  };
  let last = "";
  const draw = () => {
    const key = `${c.width}:${look.sky.join(",")}:${look.stars.toFixed(2)}:${look.night.toFixed(2)}`;
    if (key === last) return;
    last = key;
    const [top, mid, low] = look.sky;
    const w = c.width;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, hex(top));
    grad.addColorStop(0.65, hex(mid));
    grad.addColorStop(1, hex(low));
    g.fillStyle = grad;
    g.fillRect(0, 0, w, H);
    const day = Math.max(0, 1 - look.night * 1.6);
    if (day > 0.01) {
      // A soft sun glow, high on the left (the moon sits right at night).
      const x = w * 0.16,
        y = H * 0.12,
        r = H * 0.05;
      const glow = g.createRadialGradient(x, y, r * 0.5, x, y, r * 7);
      glow.addColorStop(0, `rgba(255,250,225,${0.75 * day})`);
      glow.addColorStop(0.25, `rgba(255,244,205,${0.3 * day})`);
      glow.addColorStop(1, "rgba(255,244,205,0)");
      g.fillStyle = glow;
      g.fillRect(x - r * 7, y - r * 7, r * 14, r * 14);
      g.globalAlpha = day;
      // Low sun (dawn, dusk): warmer.
      const low_ = Math.min(1, look.night * 3);
      g.globalAlpha = Math.min(1, day * 1.8);
      g.fillStyle = hex(mixHex(0xfffdf2, 0xffb36e, low_));
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      // Clouds: white tops, bottoms tinted by the horizon (pink at dawn and dusk).
      const unit = H * 0.042;
      for (const c of clouds) {
        const cx = c.x * w,
          cy = c.y * H;
        for (const [shade, lift] of [
          [hex(mixHex(mixHex(0xffffff, mid, 0.35), mid, low_ * 0.5)), 0],
          [hex(mixHex(0xffffff, low, low_ * 0.7)), -0.18],
        ] as const)
          for (const p of c.puffs) {
            g.globalAlpha = day * 0.9;
            g.fillStyle = shade;
            g.beginPath();
            g.arc(cx + p.dx * unit * c.s, cy + (p.dy + lift) * unit * c.s, p.r * unit * c.s, 0, Math.PI * 2);
            g.fill();
          }
      }
      g.globalAlpha = 1;
    }
    if (look.stars > 0.01) {
      for (const s of stars) {
        g.globalAlpha = s.a * look.stars * (1 - s.y);
        g.fillStyle = "#fffbe8";
        g.beginPath();
        g.arc(s.x * w, s.y * H, s.r, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    const moon = Math.max(0, look.night * 1.25 - 0.25);
    if (moon > 0.01) {
      const x = w * 0.82,
        y = H * 0.14,
        r = H * 0.036;
      const glow = g.createRadialGradient(x, y, r * 0.8, x, y, r * 4);
      glow.addColorStop(0, `rgba(210,222,255,${0.35 * moon})`);
      glow.addColorStop(1, "rgba(210,222,255,0)");
      g.fillStyle = glow;
      g.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
      g.globalAlpha = moon;
      g.fillStyle = "#fff8e2";
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
    texture.needsUpdate = true;
  };
  draw();
  return {
    texture,
    paint(l: Pick<Lighting, "sky" | "stars" | "night">) {
      look = l;
      draw();
    },
    /** Width to match the view, so circles stay round. */
    resize(aspect: number) {
      const w = Math.round(Math.min(4, Math.max(0.5, aspect)) * H);
      if (w === c.width) return;
      c.width = w;
      last = "";
      draw();
    },
    dispose: () => texture.dispose(),
  };
}

/** A soft round glow, white in the middle (tinted by the material colour). */
export function glowTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1] ?? 0;
}
