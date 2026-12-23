import { useEffect, useState } from "preact/hooks";
import { QUALITY_STEPS, type HubScene } from "./scene";

/** `?debug` overlay (DESIGN.md §10.7): fps, draw calls, triangles, frame time, resolution step. */
export function DebugOverlay({ scene, movers }: { scene: () => HubScene | null; movers: () => number }) {
  const [text, setText] = useState("");
  useEffect(() => {
    const id = setInterval(() => {
      const sc = scene();
      const s = sc?.stats;
      if (!sc || !s) return;
      const last = s.frames.at(-1) ?? 0;
      // Renders on demand: no frames in the last second means idle, not 0 fps.
      const fps = performance.now() - last > 1000 ? "idle" : String(s.frames.length);
      setText(
        `${fps} fps · ${s.calls} draws · ${(s.triangles / 1000).toFixed(1)}k tris · ${s.ms.toFixed(1)} ms · ${movers()} movers · ${Math.round(QUALITY_STEPS[sc.quality]! * 100)}% res`,
      );
    }, 500);
    return () => clearInterval(id);
  }, []);
  return <div class="hud-debug">{text}</div>;
}
