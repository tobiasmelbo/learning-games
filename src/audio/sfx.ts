// Sound effects, synthesised with WebAudio: no audio files to download or
// license (DESIGN.md §10.7 budget, §16). Off when settings.sound is off.

import type { Rarity } from "../catalog/schema";
import { getSave } from "../storage/save";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function audio(): AudioContext | null {
  if (!getSave().settings.sound || typeof AudioContext === "undefined") return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  // Browsers start the context suspended until a user gesture; sounds follow gestures.
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

interface Tone {
  freq: number;
  /** Frequency at the end (a slide). */
  to?: number;
  at?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
}

function tones(list: Tone[]): void {
  const a = audio();
  if (!a || !master) return;
  const t0 = a.currentTime + 0.005;
  for (const n of list) {
    const start = t0 + (n.at ?? 0);
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = n.type ?? "triangle";
    osc.frequency.setValueAtTime(n.freq, start);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, start + n.dur);
    const v = n.vol ?? 0.5;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(v, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + n.dur + 0.02);
  }
}

/** Short noise burst (thuds, rattles). */
function noise(dur: number, at = 0, vol = 0.4, lowpass = 900): void {
  const a = audio();
  if (!a || !master) return;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = lowpass;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(a.currentTime + 0.005 + at);
}

// C major pentatonic, for cheerful arpeggios
const NOTE = { C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G6: 1568 };

export const sfx = {
  /** Building: a piece goes down. */
  place: () => {
    noise(0.09, 0, 0.5, 700);
    tones([{ freq: 180, to: 120, dur: 0.1, type: "sine", vol: 0.5 }]);
  },
  /** Building: a piece comes off. */
  remove: () => tones([{ freq: 420, to: 160, dur: 0.14, type: "square", vol: 0.12 }]),
  /** Building: can't go there. */
  blocked: () => tones([{ freq: 140, dur: 0.12, type: "square", vol: 0.1 }]),
  /** A right answer. */
  correct: () =>
    tones([
      { freq: NOTE.E5, dur: 0.09 },
      { freq: NOTE.A5, at: 0.06, dur: 0.14 },
    ]),
  /** A wrong answer: soft, not punishing. */
  wrong: () => tones([{ freq: 220, to: 180, dur: 0.18, type: "sine", vol: 0.45 }]),
  /** Countdown 3, 2, 1. */
  tick: () => tones([{ freq: 660, dur: 0.08, type: "sine", vol: 0.4 }]),
  /** Countdown: go. */
  go: () => tones([{ freq: 990, dur: 0.22, type: "sine", vol: 0.45 }]),
  /** Round cleared. */
  win: () =>
    tones([
      { freq: NOTE.C5, dur: 0.12 },
      { freq: NOTE.E5, at: 0.09, dur: 0.12 },
      { freq: NOTE.G5, at: 0.18, dur: 0.12 },
      { freq: NOTE.C6, at: 0.27, dur: 0.3 },
    ]),
  /** Round lost. */
  lose: () =>
    tones([
      { freq: 392, dur: 0.16, type: "sine" },
      { freq: 330, at: 0.14, dur: 0.16, type: "sine" },
      { freq: 262, at: 0.28, dur: 0.3, type: "sine" },
    ]),
  /** The box shakes. */
  rattle: () => {
    for (let i = 0; i < 6; i++) noise(0.06, i * 0.19, 0.25 + i * 0.05, 1400);
  },
  /** The box opens: brighter and longer for rarer items. */
  reveal: (rarity: Rarity) => {
    const steps: Record<Rarity, number[]> = {
      common: [NOTE.C5, NOTE.G5],
      uncommon: [NOTE.C5, NOTE.E5, NOTE.G5],
      rare: [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6],
      epic: [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6],
      legendary: [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6],
    };
    const s = steps[rarity];
    tones(s.map((freq, i) => ({ freq, at: i * 0.07, dur: i === s.length - 1 ? 0.5 : 0.12 })));
    if (rarity === "epic" || rarity === "legendary")
      tones(s.map((freq, i) => ({ freq: freq * 2, at: 0.05 + i * 0.07, dur: 0.1, type: "sine", vol: 0.15 })));
  },
  /** A speech bubble pops up: higher for animals. */
  blip: (high = false) =>
    tones([{ freq: high ? 1180 : 820, to: high ? 1500 : 1000, dur: 0.07, type: "sine", vol: 0.18 }]),
  /** Ground painted on one cell: a soft brush, water splashes higher. */
  paint: (water = false) => noise(0.07, 0, 0.3, water ? 2400 : 600),
  /** A new ring of land to build on. */
  unlock: () =>
    tones([
      { freq: NOTE.G5, dur: 0.1 },
      { freq: NOTE.C6, at: 0.08, dur: 0.1 },
      { freq: NOTE.E6, at: 0.16, dur: 0.1 },
      { freq: NOTE.G6, at: 0.24, dur: 0.4 },
    ]),
  /** UI: a key or button tap (daily keyboard). */
  tap: () => tones([{ freq: 900, dur: 0.03, type: "sine", vol: 0.15 }]),
};
