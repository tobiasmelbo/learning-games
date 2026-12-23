// Plays the recipes in recipes.ts with WebAudio. Works on any context, so
// the harness can render them offline to .wav files.

import type { LoopSpec, Part, Recipe } from "./recipes";

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
/** A second of white noise, made once per context. */
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseBuffers.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, b);
  }
  return b;
}

function noiseSource(ctx: BaseAudioContext): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  return src;
}

/** Points [s, v] as ramps on a parameter from time t. */
function ramp(param: AudioParam, points: [number, number][], t: number, scale = 1, exp = true) {
  const [first, ...rest] = points;
  if (!first) return;
  param.setValueAtTime(first[1] * scale, t + first[0]);
  for (const [s, v] of rest)
    if (exp) param.exponentialRampToValueAtTime(Math.max(1e-4, v * scale), t + s);
    else param.linearRampToValueAtTime(v * scale, t + s);
}

/**
 * An LFO wobbling `param` by ±depth around where it is, until `end` (or, with
 * no end, until it's stopped: a loop's LFOs stop with the loop). Never a
 * far-off end for "never": Firefox throws on a stop time like 1e9.
 */
function lfo(ctx: BaseAudioContext, param: AudioParam, rate: number, depth: number, t: number, end?: number) {
  const o = ctx.createOscillator();
  o.frequency.value = rate;
  const g = ctx.createGain();
  g.gain.value = depth;
  o.connect(g).connect(param);
  o.start(t);
  if (end !== undefined) o.stop(end);
  return o;
}

/**
 * Plays a recipe into `dest`. `pitch` scales every frequency (filters by its
 * square root, like a bigger or smaller mouth); `vol` scales the loudness.
 * Returns when it will have ended, in the context's time.
 */
export function play(ctx: BaseAudioContext, dest: AudioNode, recipe: Recipe, pitch = 1, vol = 1): number {
  const t0 = ctx.currentTime + 0.01;
  let ends = t0;
  for (const p of recipe) ends = Math.max(ends, part(ctx, dest, p, t0 + (p.at ?? 0), pitch, vol));
  return ends;
}

function part(
  ctx: BaseAudioContext,
  dest: AudioNode,
  p: Part,
  t: number,
  pitch: number,
  vol: number,
): number {
  const end = t + p.vol[p.vol.length - 1]![0];
  let src: AudioScheduledSourceNode;
  if (p.wave === "noise") {
    const n = noiseSource(ctx);
    n.start(t, Math.random() * 0.9);
    src = n;
  } else {
    const o = ctx.createOscillator();
    o.type = p.wave;
    ramp(o.frequency, p.freq ?? [[0, 440]], t, pitch);
    if (p.vib) lfo(ctx, o.frequency, p.vib[0], p.vib[1] * (p.freq?.[0]?.[1] ?? 440) * pitch, t, end + 0.05);
    o.start(t);
    src = o;
  }
  let node: AudioNode = src;
  if (p.filter) {
    const f = ctx.createBiquadFilter();
    f.type = p.filter.type;
    f.Q.value = p.filter.q ?? 1;
    ramp(f.frequency, p.filter.freq, t, Math.sqrt(pitch));
    node = node.connect(f);
  }
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  for (const [s, v] of p.vol) env.gain.linearRampToValueAtTime(v * vol, t + s);
  node = node.connect(env);
  if (p.trem) {
    // Amplitude between 1 - depth and 1.
    const am = ctx.createGain();
    am.gain.value = 1 - p.trem[1] / 2;
    lfo(ctx, am.gain, p.trem[0], p.trem[1] / 2, t, end + 0.05);
    node = node.connect(am);
  }
  node.connect(dest);
  src.stop(end + 0.05);
  // Let the nodes go once it's over.
  src.onended = () => node.disconnect();
  return end;
}

/** A loop playing: set its speed and loudness each frame, stop it when it's no longer heard. */
export interface Voice {
  /** `speed` 0 still … 1 full speed; `gain` from distance; `pan` -1..1. */
  set(speed: number, gain: number, pan: number): void;
  stop(): void;
  /** Its loudness now, as last set (for the harness). */
  readonly level: number;
}

/** Starts a loop into `dest`. `tune` shifts its pitch (two cars don't drone as one). */
export function startLoop(ctx: BaseAudioContext, dest: AudioNode, spec: LoopSpec, tune = 1): Voice {
  const t = ctx.currentTime;
  const mix = ctx.createGain();
  const oscs = spec.osc.map((o) => {
    const n = ctx.createOscillator();
    n.type = o.wave;
    n.frequency.value = spec.pitch[0] * o.mult * tune;
    const g = ctx.createGain();
    g.gain.value = o.vol;
    n.connect(g).connect(mix);
    n.start(t);
    return { node: n, mult: o.mult };
  });
  const sources: AudioScheduledSourceNode[] = oscs.map((o) => o.node);
  if (spec.vib)
    for (const o of oscs)
      sources.push(lfo(ctx, o.node.frequency, spec.vib[0], spec.vib[1] * spec.pitch[0] * o.mult * tune, t));
  let noiseGain: GainNode | null = null;
  if (spec.noise) {
    const n = noiseSource(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = spec.noise.hz;
    bp.Q.value = 0.8;
    noiseGain = ctx.createGain();
    noiseGain.gain.value = spec.noise.vol;
    n.connect(bp).connect(noiseGain).connect(mix);
    n.start(t, Math.random() * 0.9);
    sources.push(n);
  }
  const filter = ctx.createBiquadFilter();
  filter.type = spec.filter.type;
  filter.Q.value = spec.filter.q ?? 1;
  filter.frequency.value = spec.filter.freq[0];
  let node: AudioNode = mix.connect(filter);
  let putt: OscillatorNode | null = null;
  if (spec.putt) {
    const am = ctx.createGain();
    am.gain.value = 1 - spec.putt.depth / 2;
    putt = lfo(ctx, am.gain, spec.putt.rate[0], spec.putt.depth / 2, t);
    sources.push(putt);
    node = node.connect(am);
  }
  const out = ctx.createGain();
  out.gain.value = 0;
  const pan = ctx.createStereoPanner();
  node.connect(out).connect(pan).connect(dest);

  const lerp = (r: [number, number], s: number) => r[0] + (r[1] - r[0]) * s;
  let level = 0;
  let stopped = false;
  return {
    get level() {
      return level;
    },
    set(speed, gain, p) {
      if (stopped) return;
      const now = ctx.currentTime;
      const s = Math.max(0, Math.min(1, speed));
      const f = lerp(spec.pitch, s) * tune;
      for (const o of oscs) o.node.frequency.setTargetAtTime(f * o.mult, now, 0.12);
      filter.frequency.setTargetAtTime(lerp(spec.filter.freq, s), now, 0.12);
      putt?.frequency.setTargetAtTime(lerp(spec.putt!.rate, s), now, 0.12);
      if (noiseGain && spec.noise)
        noiseGain.gain.setTargetAtTime(spec.noise.vol * (0.4 + 0.6 * s), now, 0.12);
      level = gain * spec.level * (spec.idle + (1 - spec.idle) * s);
      out.gain.setTargetAtTime(level, now, 0.08);
      pan.pan.setTargetAtTime(p, now, 0.08);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      level = 0;
      const now = ctx.currentTime;
      out.gain.setTargetAtTime(0, now, 0.08);
      for (const s of sources) s.stop(now + 0.5);
      sources[0]?.addEventListener("ended", () => pan.disconnect());
      if (!sources.length) pan.disconnect();
    },
  };
}
