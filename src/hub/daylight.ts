// Time of day (DESIGN.md §10.9): light, sky and fog for any hour, blended
// between a few hand-picked moments. Pure: the scene applies the result.
// Night stays clearly playable: it is blue and soft, never dark.

export interface Lighting {
  /** Direction towards the sun (by day) or the moon (by night), normalised, +Y up. */
  dir: [number, number, number];
  light: number;
  lightIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  /** Sky gradient, top to horizon. */
  sky: [number, number, number];
  fog: number;
  /** 0..1 */
  stars: number;
  /** Brightness of the water surface, 0..1. */
  water: number;
  /** 0 by day, 1 at night: lamps glow, the moon shows. */
  night: number;
}

type Key = Omit<Lighting, "dir">;

const NIGHT: Key = {
  light: 0xa8b8ff,
  lightIntensity: 0.7,
  hemiSky: 0x7f95d6,
  hemiGround: 0x34405e,
  hemiIntensity: 1.05,
  sky: [0x0c1838, 0x1b2c58, 0x324a7c],
  fog: 0x263a64,
  stars: 1,
  water: 0.38,
  night: 1,
};
// Day: a warm sun doing most of the work and a cool, weaker fill from the
// sky, so shapes read and shadows show; a deep blue sky.
const DAY: Key = {
  light: 0xfff1d8,
  lightIntensity: 2.7,
  hemiSky: 0xb8d8ff,
  hemiGround: 0x5f6e40,
  hemiIntensity: 1.1,
  sky: [0x3f8fe0, 0x8fcaf2, 0xd2ecf8],
  fog: 0xc8e4f6,
  stars: 0,
  water: 1,
  night: 0,
};

/** Hand-picked moments; the hours between blend. Sorted, and the list wraps at 24. */
const KEYS: [number, Key][] = [
  [0, NIGHT],
  [4.5, NIGHT],
  [
    5.6,
    {
      ...NIGHT,
      light: 0xc0a8e0,
      lightIntensity: 0.6,
      hemiSky: 0x9a90c8,
      sky: [0x1d2a5e, 0x4a4f86, 0xb68a9a],
      fog: 0x5a5a86,
      stars: 0.5,
      water: 0.5,
      night: 0.8,
    },
  ],
  [
    6.6,
    {
      light: 0xffc08c,
      lightIntensity: 1.6,
      hemiSky: 0xfce8da,
      hemiGround: 0x7a745f,
      hemiIntensity: 1.45,
      sky: [0x5f82c8, 0xf3ad88, 0xffd6a6],
      fog: 0xf0c8a8,
      stars: 0,
      water: 0.85,
      night: 0.2,
    },
  ],
  [8.5, { ...DAY, light: 0xffe8c8, lightIntensity: 2.6, hemiIntensity: 1.15 }],
  [12, DAY],
  [16, { ...DAY, light: 0xffe6c2, lightIntensity: 2.7 }],
  [
    18.4,
    {
      light: 0xffb27a,
      lightIntensity: 1.6,
      hemiSky: 0xfae2d4,
      hemiGround: 0x74695c,
      hemiIntensity: 1.4,
      sky: [0x4c6cb8, 0xf2956a, 0xffc68c],
      fog: 0xe8b496,
      stars: 0,
      water: 0.85,
      night: 0.25,
    },
  ],
  [
    19.6,
    {
      ...NIGHT,
      light: 0xc0a8e0,
      lightIntensity: 0.6,
      hemiSky: 0x8f88c4,
      sky: [0x1c285c, 0x56497e, 0xbc7c7a],
      fog: 0x4c4a74,
      stars: 0.45,
      water: 0.5,
      night: 0.8,
    },
  ],
  [21, NIGHT],
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Blends two 0xRRGGBB colours. */
export function mix(a: number, b: number, t: number): number {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(lerp(ch(a, s), ch(b, s), t)) << s;
  return m(16) | m(8) | m(0);
}

/** Hours where the light hands over between sun and moon: both dim, so the shadows' jump goes unseen. */
const RISE = 5,
  SET = 20;

/** The sun's (or moon's) direction: rises in the east (+X), passes south (+Z, behind the default camera). */
function direction(hour: number): [number, number, number] {
  const day = hour >= RISE && hour < SET;
  const a = day
    ? (Math.PI * (hour - RISE)) / (SET - RISE)
    : (Math.PI * ((hour - SET + 24) % 24)) / (24 - SET + RISE);
  // Never quite at the horizon: long shadows, but light still reaches the ground.
  const y = Math.max(0.3, Math.sin(a));
  const x = Math.cos(a) * 0.85;
  const z = 0.45;
  const len = Math.hypot(x, y, z);
  return [x / len, y / len, z / len];
}

/** 1, dipping to 0.35 within half an hour of a hand-over. */
function handOver(hour: number): number {
  const d = Math.min(...[RISE, SET].map((k) => Math.min(Math.abs(hour - k), 24 - Math.abs(hour - k))));
  const s = Math.min(1, d / 0.5);
  return 0.35 + 0.65 * s * s * (3 - 2 * s);
}

export function lighting(hour: number): Lighting {
  const h = ((hour % 24) + 24) % 24;
  let i = KEYS.length - 1;
  while (KEYS[i]![0] > h) i--;
  const [h0, a] = KEYS[i]!;
  const [h1, b] = KEYS[(i + 1) % KEYS.length]!;
  const span = (h1 > h0 ? h1 : h1 + 24) - h0;
  const s = span > 0 ? (h - h0) / span : 0;
  const t = s * s * (3 - 2 * s); // ease, so moments hold a little
  return {
    dir: direction(h),
    light: mix(a.light, b.light, t),
    lightIntensity: lerp(a.lightIntensity, b.lightIntensity, t) * handOver(h),
    hemiSky: mix(a.hemiSky, b.hemiSky, t),
    hemiGround: mix(a.hemiGround, b.hemiGround, t),
    hemiIntensity: lerp(a.hemiIntensity, b.hemiIntensity, t),
    sky: [mix(a.sky[0], b.sky[0], t), mix(a.sky[1], b.sky[1], t), mix(a.sky[2], b.sky[2], t)],
    fog: mix(a.fog, b.fog, t),
    stars: lerp(a.stars, b.stars, t),
    water: lerp(a.water, b.water, t),
    night: lerp(a.night, b.night, t),
  };
}

/** The local time now, as an hour with fractions (14.5 = half past two). */
export function clockHour(now = new Date()): number {
  return now.getHours() + now.getMinutes() / 60;
}

/** The hour to show: the setting, or the real clock when it is "auto". */
export function hourFor(setting: "auto" | number, now = new Date()): number {
  return setting === "auto" ? clockHour(now) : setting;
}
