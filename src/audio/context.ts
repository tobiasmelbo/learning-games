// The one AudioContext, shared by the UI sounds (sfx.ts) and the sounds of the
// world (world.ts, DESIGN.md §10.10). Off when settings.sound is off: then the
// context is suspended and audio() gives null.

import { getSave } from "../storage/save";

/**
 * How the world is heard: "open" in the world, "muffled" behind a menu
 * window (quieter and dull, like the blurred backdrop), "off" during a round
 * (nothing to distract from it).
 */
export type WorldMix = "open" | "muffled" | "off";
let mix: WorldMix = "open";
const MIX: Record<WorldMix, { gain: number; hz: number }> = {
  open: { gain: 0.6, hz: 20000 },
  muffled: { gain: 0.25, hz: 700 },
  off: { gain: 0, hz: 700 },
};

export interface Audio {
  ctx: AudioContext;
  /** Buttons, boxes, games: heard the same wherever the camera is. */
  ui: GainNode;
  /** Movers in the world: placed by where they are (world.ts). */
  world: GainNode;
  /** Dulls the world behind a window. */
  muffle: BiquadFilterNode;
}

let out: Audio | null = null;

/** Sets how the world is heard (App, by route); eases over a quarter second. */
export function setWorldMix(m: WorldMix): void {
  mix = m;
  if (!out) return;
  const now = out.ctx.currentTime;
  out.world.gain.setTargetAtTime(MIX[m].gain, now, 0.08);
  out.muffle.frequency.setTargetAtTime(MIX[m].hz, now, 0.08);
}

function make(): Audio {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0.35;
  // Many sounds at once (a busy world and a box opening) mustn't clip.
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -6;
  limit.knee.value = 6;
  limit.ratio.value = 8;
  master.connect(limit).connect(ctx.destination);
  const ui = ctx.createGain();
  // The world is a background: a little under the sounds of what you do.
  const world = ctx.createGain();
  world.gain.value = MIX[mix].gain;
  const muffle = ctx.createBiquadFilter();
  muffle.type = "lowpass";
  muffle.frequency.value = MIX[mix].hz;
  ui.connect(master);
  world.connect(muffle).connect(master);
  // Quiet while the tab is hidden: the world's loops would hum on otherwise.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void ctx.suspend();
    else if (getSave().settings.sound) void ctx.resume();
  });
  // Browsers start a context suspended until the page gets a gesture.
  const wake = () => getSave().settings.sound && !document.hidden && void ctx.resume();
  addEventListener("pointerdown", wake, true);
  addEventListener("keydown", wake, true);
  return { ctx, ui, world, muffle };
}

/** The audio graph, or null when sound is off or the browser has no WebAudio. */
export function audio(): Audio | null {
  if (typeof AudioContext === "undefined") return null;
  if (!getSave().settings.sound) {
    if (out?.ctx.state === "running") void out.ctx.suspend();
    return null;
  }
  // Not before the page has had a click or a key: a context made earlier
  // starts muted, and the browser complains.
  if (!out && navigator.userActivation?.hasBeenActive === false) return null;
  out ??= make();
  if (out.ctx.state === "suspended" && !document.hidden) void out.ctx.resume();
  return out;
}
