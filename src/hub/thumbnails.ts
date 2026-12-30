// Item thumbnails rendered from the GLB (DESIGN.md §9.2). Most come ready-made
// from public/thumbs (npm run thumbs draws them with renderThumbnail); this
// draws the rest at runtime, one at a time, and keeps them for the session.

import * as THREE from "three";
import type { Item } from "../catalog/schema";
import { facingYaw, loadPrepared } from "./models";

const SIZE = 128;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
const cache = new Map<string, Promise<string>>();

/**
 * Renders waiting to be drawn, one at a time. The newest batch goes first (a
 * bag tab or a search just shown), in the order its cards asked; a card that
 * asks again comes forward too. A batch is the requests of one moment.
 */
interface Job {
  item: Item;
  batch: number;
  seq: number;
  resolve: (url: string) => void;
  reject: (e: unknown) => void;
}
const waiting: Job[] = [];
let seq = 0;
let busy = false;
const batchNow = () => Math.floor(performance.now() / 50);

function next(): Job | undefined {
  let best = -1;
  for (let i = 0; i < waiting.length; i++) {
    const j = waiting[i]!,
      b = best < 0 ? undefined : waiting[best]!;
    if (!b || j.batch > b.batch || (j.batch === b.batch && j.seq < b.seq)) best = i;
  }
  return best < 0 ? undefined : waiting.splice(best, 1)[0];
}

async function pump() {
  if (busy) return;
  busy = true;
  for (let job = next(); job; job = next()) {
    try {
      job.resolve(await renderThumbnail(job.item));
    } catch (e) {
      job.reject(e);
    }
  }
  busy = false;
}
const restoreListeners = new Set<() => void>();

/** Called when thumbnails have to be drawn again (the WebGL context came back). */
export function onThumbnailsReset(f: () => void): () => void {
  restoreListeners.add(f);
  return () => void restoreListeners.delete(f);
}

function init() {
  const canvas = document.createElement("canvas");
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  // Anything drawn while the context was lost is blank: forget it and redraw.
  canvas.addEventListener("webglcontextlost", () => cache.clear());
  canvas.addEventListener("webglcontextrestored", () => {
    cache.clear();
    for (const f of restoreListeners) f();
  });
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x99a0aa, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
}

/** Draws one item's picture: a data URL (PNG, or `type`, e.g. image/webp). */
export async function renderThumbnail(item: Item, type = "image/png", quality?: number): Promise<string> {
  if (!renderer) init();
  const prep = await loadPrepared(item);
  if (renderer!.getContext().isContextLost()) throw new Error("WebGL context lost");
  const box = prep.box;
  const center = box.getCenter(new THREE.Vector3());
  // Turned about its middle to face the way it does in the world (catalog
  // `forward`: an astronaut modelled facing -z still faces the camera).
  const group = new THREE.Group();
  group.position.copy(center);
  group.rotation.y = facingYaw(item);
  for (const p of prep.parts) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.applyMatrix4(p.local);
    m.position.sub(center);
    group.add(m);
  }
  const r = box.getSize(new THREE.Vector3()).length() / 2 || 0.5;
  camera.position
    .copy(center)
    .add(new THREE.Vector3(1, 0.8, 1.2).normalize().multiplyScalar(r / Math.sin((15 * Math.PI) / 180)));
  camera.lookAt(center);
  scene.add(group);
  renderer!.render(scene, camera);
  scene.remove(group);
  return renderer!.domElement.toDataURL(type, quality);
}

/** Data URL of an item's thumbnail. Renders one at a time, newest requests first. */
export function thumbnail(item: Item): Promise<string> {
  const p = cache.get(item.id);
  if (p) {
    // Asked for again while still waiting (its card came into view): sooner.
    const job = waiting.find((j) => j.item.id === item.id);
    if (job) job.batch = batchNow();
    return p;
  }
  const made = new Promise<string>((resolve, reject) =>
    waiting.push({ item, batch: batchNow(), seq: seq++, resolve, reject }),
  );
  cache.set(item.id, made);
  // A failed render isn't cached, so the next request tries again.
  made.catch(() => cache.get(item.id) === made && cache.delete(item.id));
  void pump();
  return made;
}
