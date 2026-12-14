// The 3D builder scene (DESIGN.md §10.3–10.7): renderer, camera, lights, base
// plate, instanced pieces, picking and the placement ghost. Renders on demand.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Item } from "../catalog/schema";
import type { Piece, World } from "../storage/schema";
import { loadPrepared, pieceMatrix, type Prepared } from "./models";

export interface Hit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  /** Index into world.pieces, or null for the base plate. */
  piece: number | null;
}

const GHOST_OK = new THREE.MeshBasicMaterial({ color: 0x3ec46d, transparent: true, opacity: 0.5, depthWrite: false });
const GHOST_BAD = new THREE.MeshBasicMaterial({ color: 0xe04848, transparent: true, opacity: 0.5, depthWrite: false });

export class HubScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private plate: THREE.Mesh;
  private sun: THREE.DirectionalLight;
  private groups = new Map<string, { meshes: THREE.InstancedMesh[]; pieces: number[] }>();
  private ghost = new THREE.Group();
  private world: World | null = null;
  private frame = 0;
  private resizeObs: ResizeObserver;
  /** Items drawn elsewhere (movers); not instanced here. */
  skipItem: (item: Item) => boolean = () => false;
  /** Extra objects to pick (movers); userData.piece holds the piece index. */
  extraPickables: () => THREE.Object3D[] = () => [];
  /** Called every animation frame while something moves (creatures). */
  onTick: ((dt: number) => boolean) | null = null;
  private last = 0;

  constructor(
    private host: HTMLElement,
    private lookup: (id: string) => Item | undefined,
    shadows: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    host.append(this.renderer.domElement);
    this.renderer.domElement.style.display = "block";
    this.scene.background = new THREE.Color(0xbfe3f5);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.mouseButtons = { LEFT: null as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.screenSpacePanning = false;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 70;
    this.controls.addEventListener("change", () => this.render());

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x7d8a6a, 1.6));
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.scene.add(this.sun, this.sun.target);

    this.plate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0x8cc66b }));
    this.plate.rotation.x = -Math.PI / 2;
    this.plate.receiveShadow = true;
    this.scene.add(this.plate);
    this.scene.add(this.ghost);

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
    const old = this.scene.getObjectByName("grid");
    if (old) this.scene.remove(old);
    const grid = new THREE.GridHelper(Math.max(x, z), Math.max(x, z), 0x6fa556, 0x7cb562);
    grid.name = "grid";
    grid.position.set(x / 2, 0.002, z / 2);
    this.scene.add(grid);
    const s = Math.max(x, z);
    this.sun.position.set(x / 2 + s * 0.4, s * 0.9, z / 2 + s * 0.25);
    this.sun.target.position.set(x / 2, 0, z / 2);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -s * 0.75;
    cam.right = cam.top = s * 0.75;
    cam.far = s * 3;
    cam.updateProjectionMatrix();
    if (fresh) this.resetView();
    await this.rebuild();
  }

  resetView() {
    if (!this.world) return;
    const { x, z } = this.world.size;
    this.controls.target.set(x / 2, 0, z / 2);
    this.camera.position.set(x / 2 + x * 0.55, Math.max(x, z) * 0.75, z / 2 + z * 0.85);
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
    await Promise.all(
      ids.map(async (id) => {
        const old = this.groups.get(id);
        const list = byItem.get(id) ?? [];
        const item = this.lookup(id);
        let prep: Prepared | null = null;
        if (item && list.length && !this.skipItem(item)) prep = await loadPrepared(item).catch(() => null);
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
          list.forEach((pi, k) => m.setMatrixAt(k, pieceMatrix(prep!, world.pieces[pi]!).multiply(part.local)));
          m.instanceMatrix.needsUpdate = true;
          m.computeBoundingSphere();
          m.userData.item = id;
          this.scene.add(m);
          return m;
        });
        this.groups.set(id, { meshes, pieces: list });
      }),
    );
    this.render();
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
      if (moverRoot) return { point: h.point, normal: new THREE.Vector3(0, 1, 0), piece: moverRoot.userData.piece as number };
      const mesh = h.object as THREE.InstancedMesh;
      if (h.instanceId === undefined || !h.face) continue;
      const g = this.groups.get(mesh.userData.item as string);
      const inst = new THREE.Matrix4();
      mesh.getMatrixAt(h.instanceId, inst);
      const normal = h.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(inst)).normalize();
      return { point: h.point, normal, piece: g?.pieces[h.instanceId] ?? null };
    }
    return null;
  }

  /** Shows a see-through preview of `item` at `piece`, green if valid. */
  async setGhost(item: Item | null, piece?: Piece, valid = true) {
    this.ghost.clear();
    if (item && piece) {
      const prep = await loadPrepared(item).catch(() => null);
      if (prep) {
        const root = pieceMatrix(prep, piece);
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

  render = () => {
    if (this.frame) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
      this.last = now;
      const more = this.onTick?.(dt) ?? false;
      this.renderer.render(this.scene, this.camera);
      if (more) this.render();
      else this.last = 0;
    });
  };

  resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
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
    this.renderer.domElement.remove();
  }
}
