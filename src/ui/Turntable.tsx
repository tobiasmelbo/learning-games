import { useEffect, useRef } from "preact/hooks";
import * as THREE from "three";
import type { Item } from "../catalog/schema";
import { loadPrepared } from "../hub/models";

/** An item's model spinning slowly (box opening, collection detail). */
export function Turntable({ item, size = 240, spin = true }: { item: Item; size?: number; spin?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(size, size);
    host.current!.append(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x99a0aa, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(3, 5, 4);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
    const pivot = new THREE.Group();
    scene.add(pivot);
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
      const r = prep.box.getSize(new THREE.Vector3()).length() / 2 || 0.5;
      camera.position.set(0, r * 0.9, r / Math.sin((15 * Math.PI) / 180));
      camera.lookAt(0, 0, 0);
      const tick = (now: number) => {
        if (spin) pivot.rotation.y = now / 1400;
        renderer.render(scene, camera);
        if (spin) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      renderer.dispose();
      // dispose() keeps the WebGL context alive until GC; browsers allow only ~16,
      // then drop the oldest one (possibly the 3D world's). Release it now.
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [item.id, size, spin]);
  return <div ref={host} style={{ width: size, height: size, margin: "0 auto" }} />;
}
