// Menu and box animations, and turning them off (WCAG 2.3.3, "Animation from
// Interactions"): settings.reducedMotion is "system" (follow the device's
// "reduce motion"), "on" (no animations) or "off" (animations, whatever the
// device says). App puts `reduce-motion` on <html>; CSS turns every
// animation and transition off under it, and code that waits for an
// animation asks reduceMotion() first.

import { useEffect, useState } from "preact/hooks";
import { getSave } from "../storage/save";

const query = () =>
  typeof matchMedia === "undefined" ? null : matchMedia("(prefers-reduced-motion: reduce)");

/** True when animations are off: the setting, or the device's when the setting follows it. */
export function reduceMotion(setting = getSave().settings.reducedMotion): boolean {
  if (setting === "on") return true;
  if (setting === "off") return false;
  return query()?.matches ?? false;
}

/** reduceMotion() that updates when the device's setting changes. */
export function useReduceMotion(setting: "system" | "on" | "off"): boolean {
  const [device, setDevice] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const q = query();
    if (!q) return;
    const f = () => setDevice(q.matches);
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  return setting === "on" || (setting === "system" && device);
}

/**
 * Keeps something on screen a moment after it's told to go, so it can
 * animate out. `render`: draw it; `leaving`: it's on its way out (give it
 * the class that animates that). With animations off it goes at once.
 */
export function useExit(show: boolean, ms: number): { render: boolean; leaving: boolean } {
  const [stay, setStay] = useState(show);
  useEffect(() => {
    if (show) return setStay(true);
    if (reduceMotion()) return setStay(false);
    const id = setTimeout(() => setStay(false), ms);
    return () => clearTimeout(id);
  }, [show, ms]);
  // Animations off: gone in this very render, not one frame later.
  const linger = stay && !show && !reduceMotion();
  return { render: show || linger, leaving: linger };
}

let origin: { x: number; y: number; at: number } | null = null;
if (typeof addEventListener !== "undefined")
  addEventListener(
    "pointerdown",
    (e) => (origin = { x: e.clientX, y: e.clientY, at: performance.now() }),
    true,
  );

/** A window about to open grows out of this element (a HUD button opened with its key). */
export function openFrom(el: Element | null): void {
  const r = el?.getBoundingClientRect();
  origin = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, at: performance.now() } : null;
}

/** Where the window that opens now comes from: the last press or openFrom(), if just now. */
export function takeOrigin(): { x: number; y: number } | null {
  const o = origin && performance.now() - origin.at < 600 ? origin : null;
  origin = null;
  return o;
}
