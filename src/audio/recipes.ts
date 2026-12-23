// What the world's sounds are made of (DESIGN.md §10.10): every call, step,
// voice and engine is a small recipe of oscillators and noise, written as
// data. No audio files: nothing to download or license. synth.ts plays them;
// being data, they are checked in tests and rendered to .wav files by the
// harness (`npm run shots -- --only sounds`).

/** One voice of a one-shot sound. Times are seconds from the part's start. */
export interface Part {
  /** A waveform, or "noise" (white). */
  wave: OscillatorType | "noise";
  /** Start, seconds after the sound starts. */
  at?: number;
  /** Pitch over time, [seconds, Hz] points (exponential ramps). Not for noise. */
  freq?: [number, number][];
  /** Loudness over time, [seconds, 0..1] points; silent at 0 and after the last point (which is 0). */
  vol: [number, number][];
  /** A filter, its frequency over time like `freq`. */
  filter?: { type: BiquadFilterType; freq: [number, number][]; q?: number };
  /** Vibrato: [rate Hz, depth as a fraction of the pitch]. */
  vib?: [number, number];
  /** Tremolo (growls, purrs, buzzes): [rate Hz, depth 0..1]. */
  trem?: [number, number];
}
export type Recipe = Part[];

/** How long a recipe sounds, in seconds. */
export const duration = (r: Recipe): number =>
  Math.max(0, ...r.map((p) => (p.at ?? 0) + p.vol[p.vol.length - 1]![0]));

const at = (t: number, parts: Part[]): Part[] => parts.map((p) => ({ ...p, at: (p.at ?? 0) + t }));

// --- animal calls -------------------------------------------------------------

const bark = (t: number): Part[] =>
  at(t, [
    {
      wave: "sawtooth",
      freq: [
        [0, 330],
        [0.13, 170],
      ],
      vol: [
        [0.01, 0.7],
        [0.08, 0.4],
        [0.15, 0],
      ],
      filter: {
        type: "lowpass",
        freq: [
          [0, 1500],
          [0.15, 500],
        ],
        q: 2,
      },
    },
    {
      wave: "noise",
      vol: [
        [0.005, 0.25],
        [0.06, 0],
      ],
      filter: { type: "bandpass", freq: [[0, 900]], q: 1 },
    },
  ]);

const oink = (t: number): Part[] =>
  at(t, [
    {
      wave: "square",
      freq: [
        [0, 250],
        [0.05, 330],
        [0.15, 210],
      ],
      vol: [
        [0.01, 0.7],
        [0.12, 0.5],
        [0.16, 0],
      ],
      filter: { type: "bandpass", freq: [[0, 1100]], q: 5 },
      trem: [45, 0.6],
    },
  ]);

const blip = (
  t: number,
  f0: number,
  f1: number,
  len: number,
  vol: number,
  wave: OscillatorType = "sine",
): Part => ({
  wave,
  at: t,
  freq: [
    [0, f0],
    [len, f1],
  ],
  vol: [
    [0.006, vol],
    [len * 0.6, vol * 0.8],
    [len, 0],
  ],
});

const click = (t: number, hz: number, vol: number): Part => ({
  wave: "noise",
  at: t,
  vol: [
    [0.003, vol],
    [0.03, 0],
  ],
  filter: { type: "bandpass", freq: [[0, hz]], q: 6 },
});

/** A bell or chime: a sine and its clangy overtone, ringing out. */
const ping = (t: number, hz: number, ring: number, vol: number): Part[] => [
  {
    wave: "sine",
    at: t,
    freq: [[0, hz]],
    vol: [
      [0.004, vol],
      [ring * 0.3, vol * 0.45],
      [ring, 0],
    ],
  },
  {
    wave: "sine",
    at: t,
    freq: [[0, hz * 2.76]],
    vol: [
      [0.004, vol * 0.35],
      [ring * 0.4, 0],
    ],
  },
];

export const CALLS = {
  meow: [
    {
      wave: "sawtooth",
      freq: [
        [0, 470],
        [0.16, 720],
        [0.5, 500],
      ],
      vol: [
        [0.05, 0.55],
        [0.32, 0.5],
        [0.52, 0],
      ],
      filter: {
        type: "bandpass",
        freq: [
          [0, 800],
          [0.16, 1700],
          [0.52, 900],
        ],
        q: 3,
      },
    },
  ],
  woof: [...bark(0), ...bark(0.24)],
  moo: [
    {
      wave: "sawtooth",
      freq: [
        [0, 118],
        [0.3, 134],
        [1.05, 92],
      ],
      vol: [
        [0.15, 0.4],
        [0.85, 0.33],
        [1.1, 0],
      ],
      filter: {
        type: "lowpass",
        freq: [
          [0, 240],
          [0.35, 950],
          [1.1, 280],
        ],
        q: 4,
      },
      vib: [5, 0.01],
    },
  ],
  oink: [...oink(0), ...oink(0.21)],
  peep: [
    blip(0, 2600, 3300, 0.07, 0.25),
    blip(0.13, 2700, 3400, 0.07, 0.25),
    blip(0.26, 2600, 3200, 0.09, 0.22),
  ],
  squawk: [
    {
      wave: "sawtooth",
      freq: [
        [0, 900],
        [0.1, 1400],
        [0.36, 1050],
      ],
      vol: [
        [0.02, 0.45],
        [0.28, 0.35],
        [0.38, 0],
      ],
      filter: { type: "bandpass", freq: [[0, 1800]], q: 2 },
      trem: [28, 0.6],
    },
    {
      wave: "noise",
      vol: [
        [0.02, 0.12],
        [0.3, 0],
      ],
      filter: { type: "bandpass", freq: [[0, 2600]], q: 2 },
    },
  ],
  roar: [
    {
      wave: "sawtooth",
      freq: [
        [0, 95],
        [0.3, 125],
        [1.15, 68],
      ],
      vol: [
        [0.12, 0.5],
        [0.8, 0.4],
        [1.2, 0],
      ],
      filter: {
        type: "lowpass",
        freq: [
          [0, 300],
          [0.3, 850],
          [1.2, 250],
        ],
        q: 2,
      },
      trem: [24, 0.5],
    },
    {
      wave: "noise",
      vol: [
        [0.1, 0.22],
        [0.7, 0.2],
        [1.1, 0],
      ],
      filter: {
        type: "lowpass",
        freq: [
          [0, 700],
          [1.1, 400],
        ],
      },
    },
  ],
  growl: [
    {
      wave: "sawtooth",
      freq: [
        [0, 82],
        [0.8, 68],
      ],
      vol: [
        [0.1, 0.6],
        [0.6, 0.45],
        [0.85, 0],
      ],
      filter: { type: "lowpass", freq: [[0, 420]], q: 2 },
      trem: [30, 0.6],
    },
  ],
  trumpet: [
    {
      wave: "sawtooth",
      freq: [
        [0, 420],
        [0.25, 650],
        [0.6, 600],
        [0.85, 470],
      ],
      vol: [
        [0.06, 0.45],
        [0.6, 0.4],
        [0.9, 0],
      ],
      filter: {
        type: "bandpass",
        freq: [
          [0, 1100],
          [0.25, 1900],
          [0.9, 1300],
        ],
        q: 3,
      },
      vib: [7, 0.02],
    },
    {
      wave: "square",
      freq: [
        [0, 210],
        [0.25, 325],
        [0.85, 235],
      ],
      vol: [
        [0.06, 0.12],
        [0.9, 0],
      ],
      filter: { type: "lowpass", freq: [[0, 900]] },
    },
  ],
  honk: [
    { ...blip(0, 520, 440, 0.18, 0.6, "square"), filter: { type: "bandpass", freq: [[0, 1000]], q: 4 } },
    { ...blip(0.25, 540, 450, 0.2, 0.6, "square"), filter: { type: "bandpass", freq: [[0, 1000]], q: 4 } },
  ],
  yip: [
    { ...blip(0, 900, 1400, 0.12, 0.55, "sawtooth"), filter: { type: "bandpass", freq: [[0, 1600]], q: 3 } },
    {
      ...blip(0.18, 950, 1450, 0.12, 0.55, "sawtooth"),
      filter: { type: "bandpass", freq: [[0, 1600]], q: 3 },
    },
  ],
  bleat: [
    {
      wave: "triangle",
      freq: [
        [0, 610],
        [0.45, 520],
      ],
      vol: [
        [0.04, 0.6],
        [0.35, 0.5],
        [0.48, 0],
      ],
      filter: { type: "bandpass", freq: [[0, 1200]], q: 2 },
      vib: [9, 0.04],
      trem: [18, 0.4],
    },
  ],
  jingle: [
    ...ping(0, 2100, 0.35, 0.16),
    ...ping(0.07, 2650, 0.35, 0.14),
    ...ping(0.14, 2380, 0.35, 0.14),
    ...ping(0.21, 2900, 0.4, 0.12),
    {
      wave: "noise",
      vol: [
        [0.02, 0.06],
        [0.3, 0],
      ],
      filter: { type: "highpass", freq: [[0, 6000]] },
    },
  ],
  chatter: [
    blip(0, 400, 700, 0.13, 0.4, "triangle"),
    blip(0.17, 420, 720, 0.13, 0.4, "triangle"),
    {
      ...blip(0.36, 700, 600, 0.2, 0.4, "sawtooth"),
      freq: [
        [0, 700],
        [0.06, 920],
        [0.2, 600],
      ],
      filter: { type: "bandpass", freq: [[0, 1400]], q: 2 },
    },
    {
      ...blip(0.6, 700, 600, 0.22, 0.4, "sawtooth"),
      freq: [
        [0, 720],
        [0.06, 950],
        [0.22, 580],
      ],
      filter: { type: "bandpass", freq: [[0, 1400]], q: 2 },
    },
  ],
  bubbles: [
    blip(0, 500, 1100, 0.05, 0.25),
    blip(0.09, 650, 1400, 0.05, 0.22),
    blip(0.15, 450, 1000, 0.05, 0.22),
    blip(0.26, 580, 1250, 0.06, 0.2),
  ],
  click: [click(0, 3200, 0.8), click(0.07, 3400, 0.75), click(0.12, 3100, 0.8), click(0.2, 3300, 0.7)],
  slap: [
    {
      wave: "noise",
      vol: [
        [0.003, 0.6],
        [0.16, 0],
      ],
      filter: {
        type: "lowpass",
        freq: [
          [0, 1400],
          [0.16, 300],
        ],
      },
    },
    blip(0, 150, 60, 0.12, 0.45),
    {
      wave: "noise",
      at: 0.03,
      vol: [
        [0.02, 0.18],
        [0.28, 0],
      ],
      filter: { type: "bandpass", freq: [[0, 2000]], q: 1 },
    },
  ],
  grunt: [
    {
      ...blip(0, 110, 88, 0.26, 0.5, "sawtooth"),
      filter: { type: "lowpass", freq: [[0, 500]] },
      trem: [35, 0.7],
    },
    {
      ...blip(0.36, 105, 85, 0.3, 0.5, "sawtooth"),
      filter: { type: "lowpass", freq: [[0, 500]] },
      trem: [35, 0.7],
    },
  ],
  squeak: [
    {
      ...blip(0, 1500, 1400, 0.13, 0.22, "triangle"),
      freq: [
        [0, 1500],
        [0.05, 1950],
        [0.13, 1400],
      ],
    },
  ],
  /** Giraffes hum (low, but with overtones small speakers can play). */
  hum: [
    {
      wave: "sawtooth",
      freq: [[0, 110]],
      vol: [
        [0.2, 0.4],
        [0.7, 0.36],
        [0.95, 0],
      ],
      filter: { type: "lowpass", freq: [[0, 650]] },
      vib: [3, 0.03],
    },
    {
      wave: "sine",
      freq: [[0, 220]],
      vol: [
        [0.2, 0.2],
        [0.95, 0],
      ],
    },
  ],
  munch: [click(0, 2500, 0.6), click(0.1, 2300, 0.5), click(0.2, 2600, 0.6), click(0.3, 2400, 0.5)],
  /** Police, ambulance and fire engine: a two-tone "ba-bu". */
  siren: [
    {
      wave: "sawtooth",
      freq: [
        [0, 740],
        [0.38, 740],
        [0.4, 585],
        [0.78, 585],
        [0.8, 740],
        [1.18, 740],
        [1.2, 585],
        [1.58, 585],
      ],
      vol: [
        [0.05, 0.25],
        [1.5, 0.25],
        [1.6, 0],
      ],
      filter: { type: "lowpass", freq: [[0, 1800]] },
    },
  ],
} satisfies Record<string, Recipe>;
export type CallKind = keyof typeof CALLS;

// --- steps: a hop landing, a paddle stroke --------------------------------------

export const STEPS = {
  thump: [
    blip(0, 120, 55, 0.1, 0.45),
    {
      wave: "noise",
      vol: [
        [0.003, 0.25],
        [0.05, 0],
      ],
      filter: { type: "lowpass", freq: [[0, 500]] },
    },
  ],
  boing: [
    {
      wave: "sine",
      freq: [
        [0, 220],
        [0.06, 520],
        [0.22, 380],
      ],
      vol: [
        [0.01, 0.35],
        [0.12, 0.25],
        [0.22, 0],
      ],
      vib: [18, 0.06],
    },
  ],
  paddle: [
    {
      wave: "noise",
      vol: [
        [0.03, 0.6],
        [0.3, 0],
      ],
      filter: {
        type: "bandpass",
        freq: [
          [0, 950],
          [0.3, 450],
        ],
        q: 1.5,
      },
    },
    {
      wave: "noise",
      at: 0.05,
      vol: [
        [0.01, 0.08],
        [0.15, 0],
      ],
      filter: { type: "highpass", freq: [[0, 3000]] },
    },
  ],
} satisfies Record<string, Recipe>;
export type StepKind = keyof typeof STEPS;

// --- talking: what a speech bubble sounds like -----------------------------------

/** Vowel colours for babble: a band-pass around a mouth shape. */
const VOWELS = [800, 1150, 1900, 2300, 550, 700];

/**
 * Babble for a line of text: a syllable per few letters, each a buzz through a
 * vowel's colour, rising at the end of a question. `pitch` 1 is a grown-up's
 * voice; `rnd` in [0, 1) picks the vowels.
 */
export function babble(text: string, pitch: number, rnd: () => number): Recipe {
  const letters = [...text].filter((c) => /\p{L}/u.test(c)).length;
  const n = Math.max(2, Math.min(7, Math.round(letters / 3)));
  const ask = /\?\s*$/.test(text);
  const parts: Part[] = [];
  for (let i = 0; i < n; i++) {
    const len = 0.07 + rnd() * 0.04;
    const last = i === n - 1;
    const f = 175 * pitch * (1 + (rnd() - 0.5) * 0.3) * (last ? (ask ? 1.25 : 0.85) : 1);
    const vowel = VOWELS[Math.floor(rnd() * VOWELS.length)]! * Math.sqrt(pitch);
    parts.push({
      wave: "sawtooth",
      at: i * 0.11,
      freq: [
        [0, f],
        [len, f * (last && ask ? 1.15 : 0.94)],
      ],
      vol: [
        [0.012, 0.55],
        [len * 0.7, 0.47],
        [len, 0],
      ],
      filter: { type: "bandpass", freq: [[0, vowel]], q: 2.5 },
    });
  }
  return parts;
}

/** Babble over a helmet radio (astronauts): narrow, with a click and a "roger" beep. */
export function radio(voice: Recipe): Recipe {
  const end = duration(voice) + 0.06;
  return [
    click(0, 2200, 0.3),
    ...at(
      0.05,
      // The narrow band takes some loudness: give it back.
      voice.map((p) => ({
        ...p,
        vol: p.vol.map(([t, v]) => [t, Math.min(1, v * 1.5)] as [number, number]),
        filter: { type: "bandpass" as const, freq: [[0, 1500]] as [number, number][], q: 5 },
      })),
    ),
    blip(end, 1250, 1250, 0.07, 0.15),
  ];
}

/** Talking for figures who don't talk like people. */
export const TALK = {
  robot: [440, 660, 520, 880, 590].map((f, i) => ({
    ...blip(i * 0.09, f, f, 0.07, 0.18, "square"),
    filter: { type: "lowpass", freq: [[0, 2500]] },
  })) as Part[],
  ghost: [
    {
      wave: "sine",
      freq: [
        [0, 260],
        [0.4, 430],
        [1.1, 230],
      ],
      vol: [
        [0.25, 0.3],
        [0.8, 0.22],
        [1.15, 0],
      ],
      vib: [6, 0.05],
    },
    {
      wave: "sine",
      freq: [
        [0, 390],
        [0.4, 645],
        [1.1, 345],
      ],
      vol: [
        [0.25, 0.1],
        [1.15, 0],
      ],
      vib: [6, 0.05],
    },
  ],
  rattle: [0, 0.06, 0.11, 0.19, 0.24, 0.3].map((t, i) => click(t, 2000 + (i % 3) * 300, 0.85)),
  groan: [
    {
      wave: "sawtooth",
      freq: [
        [0, 95],
        [0.4, 82],
        [0.9, 70],
      ],
      vol: [
        [0.15, 0.85],
        [0.7, 0.7],
        [0.95, 0],
      ],
      filter: { type: "bandpass", freq: [[0, 600]], q: 3 },
      trem: [8, 0.5],
    },
  ],
  /** Cars: "beep beep", a major third. */
  horn: [0, 0.24].flatMap((t) =>
    [400, 500].map((f) => ({
      ...blip(t, f, f, 0.17, 0.22, "square"),
      filter: { type: "lowpass", freq: [[0, 1800]] },
    })),
  ) as Part[],
  /** Ships: a bell, twice. */
  bell: [...ping(0, 1180, 0.9, 0.3), ...ping(0.45, 1180, 0.9, 0.3)],
  /** Tugboats and fishing boats. */
  foghorn: [98, 147].map((f) => ({
    wave: "sawtooth",
    freq: [[0, f]],
    vol: [
      [0.15, 0.3],
      [0.9, 0.26],
      [1.2, 0],
    ],
    filter: { type: "lowpass", freq: [[0, 500]] },
  })) as Part[],
  /** Spacecraft: two rising chirps. */
  beep: [blip(0, 900, 1700, 0.1, 0.25), blip(0.15, 900, 1700, 0.1, 0.25)],
} satisfies Record<string, Recipe>;
export type TalkKind = keyof typeof TALK;

// --- loops: engines and hums that follow a mover --------------------------------

/** A sound that plays as long as the mover is heard; its pitch follows speed. */
export interface LoopSpec {
  /** Oscillators at multiples of the base pitch. */
  osc: { wave: OscillatorType; mult: number; vol: number }[];
  /** Base pitch standing still and at full speed, Hz. */
  pitch: [number, number];
  /** Noise mixed in (wash, wind), through a band-pass at `hz`. */
  noise?: { vol: number; hz: number };
  /** The tone: a filter's frequency standing still and at full speed. */
  filter: { type: BiquadFilterType; freq: [number, number]; q?: number };
  /** The engine's putt-putt: an amplitude wobble, its rate still and at speed, and depth 0..1. */
  putt?: { rate: [number, number]; depth: number };
  /** Vibrato: [rate Hz, depth as a fraction of the pitch]. */
  vib?: [number, number];
  /** Loudness standing still, as a share of full speed's (0: silent when still). */
  idle: number;
  /** Overall loudness, 0..1. */
  level: number;
}

export const LOOPS = {
  car: {
    osc: [
      { wave: "sawtooth", mult: 1, vol: 0.5 },
      { wave: "sawtooth", mult: 1.01, vol: 0.4 },
      { wave: "square", mult: 0.5, vol: 0.3 },
    ],
    pitch: [42, 95],
    filter: { type: "lowpass", freq: [350, 1100], q: 2 },
    putt: { rate: [14, 34], depth: 0.35 },
    idle: 0.45,
    level: 0.5,
  },
  truck: {
    osc: [
      { wave: "sawtooth", mult: 1, vol: 0.5 },
      { wave: "sawtooth", mult: 1.012, vol: 0.4 },
      { wave: "square", mult: 0.5, vol: 0.35 },
    ],
    pitch: [30, 62],
    filter: { type: "lowpass", freq: [260, 700], q: 2 },
    putt: { rate: [10, 22], depth: 0.45 },
    idle: 0.5,
    level: 0.65,
  },
  kart: {
    osc: [
      { wave: "square", mult: 1, vol: 0.5 },
      { wave: "sawtooth", mult: 2, vol: 0.2 },
    ],
    pitch: [70, 170],
    filter: { type: "lowpass", freq: [900, 2600], q: 1 },
    putt: { rate: [20, 45], depth: 0.3 },
    idle: 0.4,
    level: 0.45,
  },
  race: {
    osc: [
      { wave: "sawtooth", mult: 1, vol: 0.5 },
      { wave: "sawtooth", mult: 2, vol: 0.25 },
    ],
    pitch: [60, 150],
    filter: { type: "lowpass", freq: [700, 2600], q: 2 },
    putt: { rate: [20, 40], depth: 0.2 },
    idle: 0.4,
    level: 0.5,
  },
  tractor: {
    osc: [
      { wave: "sawtooth", mult: 1, vol: 0.5 },
      { wave: "square", mult: 0.5, vol: 0.35 },
    ],
    pitch: [26, 40],
    filter: { type: "lowpass", freq: [350, 650], q: 2 },
    putt: { rate: [6, 11], depth: 0.7 },
    idle: 0.6,
    level: 0.6,
  },
  electric: {
    osc: [
      { wave: "sine", mult: 1, vol: 0.5 },
      { wave: "triangle", mult: 2, vol: 0.2 },
    ],
    pitch: [150, 420],
    filter: { type: "lowpass", freq: [1200, 2500] },
    idle: 0.2,
    level: 0.35,
  },
  motorboat: {
    osc: [
      { wave: "sawtooth", mult: 1, vol: 0.5 },
      { wave: "square", mult: 0.5, vol: 0.3 },
    ],
    pitch: [32, 55],
    noise: { vol: 0.35, hz: 700 },
    filter: { type: "lowpass", freq: [300, 650], q: 1.5 },
    putt: { rate: [8, 16], depth: 0.6 },
    idle: 0.45,
    level: 0.45,
  },
  /** Sailing ships: water along the hull. */
  waves: {
    osc: [],
    pitch: [1, 1],
    noise: { vol: 1, hz: 500 },
    filter: { type: "lowpass", freq: [700, 1100] },
    putt: { rate: [0.35, 0.6], depth: 0.7 },
    idle: 0.3,
    level: 0.5,
  },
  /** A flying saucer's warble: high enough for laptop speakers. */
  ufo: {
    osc: [
      { wave: "sine", mult: 1, vol: 0.45 },
      { wave: "sine", mult: 1.5, vol: 0.2 },
      { wave: "triangle", mult: 0.5, vol: 0.25 },
    ],
    pitch: [300, 340],
    filter: { type: "lowpass", freq: [1600, 2000] },
    vib: [6, 0.06],
    putt: { rate: [0.8, 1.2], depth: 0.3 },
    idle: 0.8,
    level: 0.22,
  },
  /** Spaceships: a jet's rush and a whine. */
  jet: {
    osc: [{ wave: "sine", mult: 1, vol: 0.2 }],
    pitch: [180, 320],
    noise: { vol: 0.8, hz: 900 },
    filter: { type: "lowpass", freq: [500, 1500] },
    idle: 0.6,
    level: 0.35,
  },
  bee: {
    osc: [
      { wave: "sawtooth", mult: 1, vol: 0.5 },
      { wave: "sawtooth", mult: 2.01, vol: 0.15 },
    ],
    pitch: [200, 230],
    filter: { type: "lowpass", freq: [1400, 1800] },
    vib: [12, 0.03],
    putt: { rate: [55, 70], depth: 0.3 },
    idle: 0.9,
    level: 0.3,
  },
} satisfies Record<string, LoopSpec>;
export type LoopKind = keyof typeof LOOPS;
