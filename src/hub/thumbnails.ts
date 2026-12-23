// Item thumbnails rendered at runtime from the GLB and cached (DESIGN.md §9.2).
// TODO(design): [OPEN] pre-rendered PNGs from a build script instead.

import * as THREE from "three";
import type { Item } from "../catalog/schema";
import { loadPrepared } from "./models";

const SIZE = 128;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
const cache = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();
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

async function render(item: Item): Promise<string> {
  if (!renderer) init();
  const prep = await loadPrepared(item);
  if (renderer!.getContext().isContextLost()) throw new Error("WebGL context lost");
  const group = new THREE.Group();
  for (const p of prep.parts) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.applyMatrix4(p.local);
    group.add(m);
  }
  const box = prep.box;
  const center = box.getCenter(new THREE.Vector3());
  const r = box.getSize(new THREE.Vector3()).length() / 2 || 0.5;
  camera.position
    .copy(center)
    .add(new THREE.Vector3(1, 0.8, 1.2).normalize().multiplyScalar(r / Math.sin((15 * Math.PI) / 180)));
  camera.lookAt(center);
  scene.add(group);
  renderer!.render(scene, camera);
  scene.remove(group);
  return renderer!.domElement.toDataURL("image/png");
}

/** Data URL of an item's thumbnail. Renders one at a time. */
export function thumbnail(item: Item): Promise<string> {
  let p = cache.get(item.id);
  if (!p) {
    p = queue.then(() => render(item));
    queue = p.catch(() => undefined);
    cache.set(item.id, p);
    // A failed render isn't cached, so the next request tries again.
    p.catch(() => cache.get(item.id) === p && cache.delete(item.id));
  }
  return p;
}
