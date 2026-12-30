import { useEffect, useRef } from "preact/hooks";
import * as THREE from "three";
import type { Item } from "../catalog/schema";
import { facingYaw, loadPrepared } from "../hub/models";

/**
 * One renderer for every turntable, moved to whichever is on screen (DESIGN.md
 * §10.7): a new WebGL context for each box opened costs hundreds of
 * milliseconds on a weak PC (context, shaders) and browsers allow only ~16.
 * A second turntable on screen at once gets its own.
 */
interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  pivot: THREE.Group;
}
let shared: Stage | null = null;
let sharedBusy = false;

function makeStage(): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x99a0aa, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  const pivot = new THREE.Group();
  scene.add(pivot);
  return { renderer, scene, camera: new THREE.PerspectiveCamera(30, 1, 0.01, 100), pivot };
}

function release(stage: Stage, own: boolean) {
  stage.renderer.domElement.remove();
  stage.pivot.clear();
  if (!own) {
    sharedBusy = false;
    return;
  }
  stage.renderer.dispose();
  // dispose() keeps the WebGL context alive until GC; browsers allow only ~16,
  // then drop the oldest one (possibly the 3D world's). Release it now.
  stage.renderer.forceContextLoss();
}

/** An item's model spinning slowly (box opening). */
export function Turntable({ item, size = 240, spin = true }: { item: Item; size?: number; spin?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shared?.renderer.getContext().isContextLost()) {
      shared.renderer.dispose();
      shared = null;
      sharedBusy = false;
    }
    const own = sharedBusy;
    const stage = own ? makeStage() : (shared ??= makeStage());
    if (!own) sharedBusy = true;
    const { renderer, scene, camera, pivot } = stage;
    renderer.setSize(size, size);
    renderer.clear();
    host.current!.append(renderer.domElement);
    let raf = 0;
    let alive = true;
    loadPrepared(item).then((prep) => {
      if (!alive) return;
      const c = prep.box.getCenter(new THREE.Vector3());
      for (const p of prep.parts) {
        const m = new THREE.Mesh(p.geometry, p.material);
        m.applyMatrix4(p.local);
        m.position.sub(c);
        pivot.add(m);
      }
      // Facing the way it does in the world (catalog `forward`).
      const face = facingYaw(item);
      pivot.rotation.y = face;
      const r = prep.box.getSize(new THREE.Vector3()).length() / 2 || 0.5;
      camera.position.set(0, r * 0.9, r / Math.sin((15 * Math.PI) / 180));
      camera.lookAt(0, 0, 0);
      const tick = (now: number) => {
        if (spin) pivot.rotation.y = face + now / 1400;
        renderer.render(scene, camera);
        if (spin) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      release(stage, own);
    };
  }, [item.id, size, spin]);
  return <div ref={host} style={{ width: size, height: size, margin: "0 auto" }} />;
}
