import { formatNumber, getLocale, t } from "../../i18n";
import { pick, shuffle, type Rng } from "../../loot/rng";
import { choice, distinct, type QuizQuestion, type QuizSpec } from "../shared/quiz";

/**
 * Units and prefixes (DECISIONS.md 134): what k, m, µ… mean, converting
 * length, mass, volume, time, area, speed, energy and power, and which of
 * some amounts is the most. Conversions are typed; the rest picked.
 */
type Dim = "length" | "mass" | "volume" | "time" | "area" | "speed" | "energy" | "power";
/** Each unit in its dimension's base unit (m, g, L, s, m², m/s, J, W). */
export const UNITS: Record<Dim, Record<string, number>> = {
  length: { km: 1e3, m: 1, dm: 0.1, cm: 0.01, mm: 1e-3, µm: 1e-6, nm: 1e-9 },
  mass: { t: 1e6, kg: 1e3, g: 1, mg: 1e-3, µg: 1e-6 },
  volume: { "m³": 1e3, L: 1, "dm³": 1, dL: 0.1, cL: 0.01, mL: 1e-3, "cm³": 1e-3 },
  time: { h: 3600, min: 60, s: 1, ms: 1e-3, µs: 1e-6 },
  area: { "km²": 1e6, "m²": 1, "dm²": 1e-2, "cm²": 1e-4, "mm²": 1e-6 },
  speed: { "m/s": 1, "km/h": 1 / 3.6 },
  energy: { MJ: 1e6, kWh: 3.6e6, kJ: 1e3, J: 1 },
  power: { GW: 1e9, MW: 1e6, kW: 1e3, W: 1 },
};

/** Unit pairs asked at each level (from, to), both ways unless one-way. */
type Pair = [Dim, string, string];
const P = (dim: Dim, ...pairs: [string, string][]): Pair[] => pairs.map(([a, b]) => [dim, a, b]);
const BASIC: Pair[] = [
  ...P("length", ["km", "m"], ["m", "cm"], ["cm", "mm"], ["m", "mm"]),
  ...P("mass", ["kg", "g"], ["t", "kg"]),
  ...P("volume", ["L", "mL"], ["L", "dL"]),
];
const MORE: Pair[] = [
  ...BASIC,
  ...P("length", ["dm", "cm"], ["km", "cm"]),
  ...P("mass", ["g", "mg"]),
  ...P("volume", ["dL", "mL"], ["L", "cL"]),
  ...P("time", ["h", "min"], ["min", "s"], ["h", "s"]),
];
const SCIENCE: Pair[] = [
  ...P("area", ["m²", "cm²"], ["km²", "m²"], ["dm²", "cm²"], ["m²", "dm²"]),
  ...P("volume", ["m³", "L"], ["dm³", "cm³"], ["L", "dm³"], ["mL", "cm³"], ["m³", "dm³"]),
  ...P("speed", ["m/s", "km/h"]),
];
const SMALL: Pair[] = [
  ...P("length", ["mm", "µm"], ["µm", "nm"], ["m", "µm"]),
  ...P("mass", ["mg", "µg"], ["kg", "mg"]),
  ...P("time", ["s", "ms"], ["ms", "µs"]),
  ...P("energy", ["kWh", "MJ"], ["kJ", "J"], ["MJ", "kJ"]),
  ...P("power", ["kW", "W"], ["MW", "kW"], ["GW", "MW"]),
  ...P("area", ["cm²", "mm²"], ["m²", "mm²"]),
];

type Kind = "convert" | "prefix" | "prefixName" | "most";
export interface Level {
  pairs: Pair[];
  /** Numbers to start from (the smaller side of a conversion). */
  nice: number[];
  /** Only bigger → smaller unit (multiply). */
  oneWay?: boolean;
  prefixes: string[];
  kinds: Kind[];
  ms: number;
}

const INT = [2, 3, 4, 5, 6, 7, 8, 9, 12, 15, 20, 25, 40, 50];
const DEC = [...INT, 0.5, 1.5, 2.5, 0.25, 3.2, 0.75, 12.5, 1.2, 4.5];

export const LEVELS: Record<number, Level> = {
  1: {
    pairs: BASIC,
    nice: INT,
    oneWay: true,
    prefixes: ["k", "c", "m"],
    kinds: ["convert", "convert", "convert", "prefix"],
    ms: 150_000,
  },
  2: {
    pairs: MORE,
    nice: DEC,
    prefixes: ["k", "h", "d", "c", "m", "M"],
    kinds: ["convert", "convert", "convert", "prefix", "prefixName"],
    ms: 180_000,
  },
  3: {
    pairs: [...SCIENCE, ...MORE.filter((_, k) => k % 2 === 0)],
    nice: DEC,
    prefixes: ["G", "M", "k", "c", "m", "µ"],
    kinds: ["convert", "convert", "convert", "prefixName", "most"],
    ms: 180_000,
  },
  4: {
    pairs: [...SMALL, ...SCIENCE.filter((_, k) => k % 2 === 0)],
    nice: DEC,
    prefixes: ["G", "M", "k", "h", "d", "c", "m", "µ", "n"],
    kinds: ["convert", "convert", "convert", "prefix", "most"],
    ms: 210_000,
  },
  5: {
    pairs: [...SMALL, ...SCIENCE, ...MORE],
    nice: DEC,
    prefixes: ["G", "M", "k", "h", "d", "c", "m", "µ", "n"],
    kinds: ["convert", "convert", "convert", "prefix", "prefixName", "most"],
    ms: 210_000,
  },
};

export const COUNT = 10;
export const CLEAR_AT = 8;

/** Prefixes: name and power of ten. */
export const PREFIXES: Record<string, { name: string; exp: number }> = {
  G: { name: "giga", exp: 9 },
  M: { name: "mega", exp: 6 },
  k: { name: "kilo", exp: 3 },
  h: { name: "hekto", exp: 2 },
  d: { name: "desi", exp: -1 },
  c: { name: "centi", exp: -2 },
  m: { name: "milli", exp: -3 },
  µ: { name: "mikro", exp: -6 },
  n: { name: "nano", exp: -9 },
};
const prefixName = (p: string) =>
  getLocale() === "nb"
    ? PREFIXES[p]!.name
    : PREFIXES[p]!.name.replace("hekto", "hecto").replace("desi", "deci").replace("mikro", "micro");

const tx = (k: string, p?: Record<string, string | number>) => t(`games.units.${k}`, p);

/** Rounds away float noise: 0.1 × 3 → 0.3. */
export const clean = (n: number): number => Number(n.toPrecision(10));

/** A number as shown: locale decimal sign, thin-space groups of three (1 000 000), no exponent. */
export function fmt(n: number): string {
  const s = formatNumber(clean(n), { maximumFractionDigits: 9, useGrouping: false });
  const [int, dec] = s.split(/[.,]/);
  const sep = s.includes(",") ? "," : ".";
  const grouped = int!.length > 4 ? int!.replace(/\B(?=(\d{3})+(?!\d))/g, " ") : int!;
  return dec ? `${grouped}${sep}${dec}` : grouped;
}

/** What counts when typed: the plain number, and with English thousands commas. */
function numberAnswers(n: number): string[] {
  const plain = String(clean(n));
  const out = [plain];
  if (Math.abs(n) >= 1000 && Number.isInteger(n)) out.push(plain.replace(/\B(?=(\d{3})+(?!\d))/g, ","));
  return out;
}

/** 10^k written out: 1 000, 0.001. */
const power = (exp: number) => fmt(10 ** exp);
const SUP: Record<string, string> = {
  "-": "⁻",
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};
const tenTo = (exp: number) => `10${[...String(exp)].map((c) => SUP[c]).join("")}`;

function convert(level: Level, rng: Rng): QuizQuestion | null {
  const [dim, a, b] = pick(rng, level.pairs);
  const [from, to] = level.oneWay || rng.next() < 0.5 ? [a, b] : [b, a];
  const units = UNITS[dim];
  const ratio = clean(units[from]! / units[to]!); // 1 from = ratio to
  const nice = pick(rng, level.nice);
  // The nice number goes on the smaller side: 3 km = 3000 m, 3500 m = 3.5 km.
  const v = ratio >= 1 ? nice : clean(nice / ratio);
  const r = clean(v * ratio);
  if (v > 1e8 || r > 1e8 || v < 1e-4 || r < 1e-4) return null;
  const how =
    dim === "speed"
      ? tx("howSpeed", { v: fmt(v), from, r: fmt(r), to })
      : ratio >= 1
        ? tx("howMul", { from, to, k: fmt(ratio), v: fmt(v), r: fmt(r) })
        : tx("howDiv", { from, to, k: fmt(1 / ratio), v: fmt(v), r: fmt(r) });
  const extra =
    dim === "area"
      ? ` ${tx("howArea")}`
      : dim === "volume" && /³/.test(from + to)
        ? ` ${tx("howVolume")}`
        : "";
  return {
    prompt: tx("convert", { to }),
    big: `${fmt(v)} ${from} = ? ${to}`,
    answers: numberAnswers(r),
    show: `${fmt(r)} ${to}`,
    how: how + extra,
    numeric: true,
    tag: dim,
  };
}

function prefixQ(level: Level, rng: Rng): QuizQuestion {
  const p = pick(rng, level.prefixes);
  const { exp } = PREFIXES[p]!;
  const others = level.prefixes.length >= 4 ? level.prefixes : Object.keys(PREFIXES);
  const show = (e: number) => `${power(e)} (${tenTo(e)})`;
  return choice(
    rng,
    {
      prompt: tx("prefix", { name: prefixName(p), p }),
      how: tx("howPrefix", { name: prefixName(p), p, n: show(exp), ex: `1 ${p}m = ${power(exp)} m` }),
      tag: "prefix",
    },
    show(exp),
    // The mirror (milli for kilo) always: the usual mix-up.
    [show(-exp), ...others.filter((o) => o !== p).map((o) => show(PREFIXES[o]!.exp))],
    4,
    1,
  );
}

function prefixNameQ(level: Level, rng: Rng): QuizQuestion {
  const p = pick(rng, level.prefixes);
  const { exp } = PREFIXES[p]!;
  const label = (o: string) => `${prefixName(o)} (${o})`;
  const others = Object.keys(PREFIXES).filter((o) => o !== p);
  return choice(
    rng,
    {
      prompt: tx("prefixName", { n: power(exp) }),
      how: tx("howPrefix", {
        name: prefixName(p),
        p,
        n: `${power(exp)} (${tenTo(exp)})`,
        ex: `1 ${p}g = ${power(exp)} g`,
      }),
      tag: "prefixName",
    },
    label(p),
    // The mirror prefix first (milli for kilo): the usual mix-up.
    [...others.filter((o) => PREFIXES[o]!.exp === -exp), ...shuffle(rng, others)].map(label),
    4,
    others.some((o) => PREFIXES[o]!.exp === -exp) ? 1 : 0,
  );
}

function most(level: Level, rng: Rng): QuizQuestion | null {
  const dims = [...new Set(level.pairs.map((p) => p[0]))].filter((d) => d !== "speed");
  const dim = pick(rng, dims);
  const units = UNITS[dim];
  // Three or four neighbouring units (km, m, cm…), biggest first.
  const all = Object.keys(units)
    .filter((u) => !(dim === "volume" && (u === "dm³" || u === "cm³")))
    .sort((x, y) => units[y]! - units[x]!);
  if (all.length < 3) return null;
  const n = Math.min(4, all.length);
  const start = Math.floor(rng.next() * (all.length - n + 1));
  const syms = shuffle(rng, all.slice(start, start + n));
  // Amounts near one another: about a few of the middle unit, each 0.6–1.6 of it, in its own unit.
  const base = pick(rng, [2, 5, 20]) * units[all[start + 1]!]!;
  const amounts = syms.map((u) => {
    const raw = (base * (0.6 + rng.next())) / units[u]!;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const v = clean((Math.round((raw / mag) * 10) / 10) * mag);
    return { u, v, size: v * units[u]! };
  });
  const sizes = amounts.map((a) => a.size).sort((x, y) => y - x);
  if (sizes[0]! < sizes[1]! * 1.08) return null; // too close to call
  if (amounts.some((a) => a.v > 1e8 || a.v < 1e-4)) return null;
  const top = amounts.find((a) => a.size === sizes[0])!;
  const label = (a: { u: string; v: number }) => `${fmt(a.v)} ${a.u}`;
  const inBase = (a: { u: string; v: number; size: number }) =>
    a.u === baseSym(dim) ? label(a) : `${label(a)} = ${fmt(a.size)} ${baseSym(dim)}`;
  return choice(
    rng,
    { prompt: tx("most"), how: tx("howMost", { list: amounts.map(inBase).join("; ") }), tag: "most" },
    label(top),
    amounts.filter((a) => a !== top).map(label),
  );
}
const baseSym = (d: Dim) =>
  ({ length: "m", mass: "g", volume: "L", time: "s", area: "m²", speed: "m/s", energy: "J", power: "W" })[d];

export function question(kind: Kind, level: Level, rng: Rng): QuizQuestion {
  for (let tries = 0; ; tries++) {
    const q =
      kind === "convert"
        ? convert(level, rng)
        : kind === "prefix"
          ? prefixQ(level, rng)
          : kind === "prefixName"
            ? prefixNameQ(level, rng)
            : most(level, rng);
    if (q) return q;
    if (tries > 30) return prefixQ(level, rng);
  }
}

export const UNITS_GAME: QuizSpec = {
  id: "units",
  count: COUNT,
  clearAt: CLEAR_AT,
  timeMs: (d) => LEVELS[d]!.ms,
  make: (d, rng) => {
    const level = LEVELS[d]!;
    const qs = distinct(COUNT, (k) =>
      question(k < level.kinds.length ? level.kinds[k]! : pick(rng, level.kinds), level, rng),
    );
    return shuffle(rng, qs);
  },
};
