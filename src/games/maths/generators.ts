// Mental maths task generators (DESIGN.md §8.2). Pure and seedable.

import type { SkillStat } from "../../storage/schema";
import { pick, randInt, shuffle, type Rng } from "../../loot/rng";

export interface MathTask {
  /** Display parts: plain text, or a {key, params} to translate (e.g. percent). */
  text: string | { key: string; params: Record<string, number> };
  answer: number;
  /** Skill tag for mastery, e.g. "mul.tables". */
  tag: string;
  /**
   * The sum itself, for the worked steps (tips.ts): a op b. "−" with a < b
   * is a negative answer; "²" squares a; "^" is a to the power b; "%" is a
   * percent of b; "√" is the root of a.
   */
  calc: { op: "+" | "−" | "×" | "÷" | "²" | "^" | "%" | "√"; a: number; b: number };
}

type Gen = (rng: Rng) => MathTask;

const sup = (n: number) => String(n).replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[+d]!);
const MINUS = "−";
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const add =
  (max: number, tag: string): Gen =>
  (rng) => {
    const a = randInt(rng, 1, max - 1);
    const b = randInt(rng, 1, max - a);
    return { text: `${a} + ${b}`, answer: a + b, tag, calc: { op: "+", a, b } };
  };
const sub =
  (max: number, tag: string): Gen =>
  (rng) => {
    const a = randInt(rng, 2, max);
    const b = randInt(rng, 1, a);
    return { text: `${a} ${MINUS} ${b}`, answer: a - b, tag, calc: { op: "−", a, b } };
  };
const mul =
  (aMin: number, aMax: number, bMin: number, bMax: number, tag: string): Gen =>
  (rng) => {
    const a = randInt(rng, aMin, aMax);
    const b = randInt(rng, bMin, bMax);
    return { text: `${a} × ${b}`, answer: a * b, tag, calc: { op: "×", a, b } };
  };
// Two-digit × two-digit, with one friendly factor: 11–19 or a multiple of 5
// (78 × 64 in your head took most of a 60 s round; 78 × 15 doesn't).
const FRIENDLY = [
  ...Array.from({ length: 9 }, (_, i) => 11 + i),
  20,
  25,
  30,
  35,
  40,
  45,
  50,
  55,
  60,
  70,
  75,
  80,
  90,
];
const mul2x2: Gen = (rng) => {
  const a = randInt(rng, 11, 99);
  const f = pick(rng, FRIENDLY);
  const [x, y] = rng.next() < 0.5 ? [a, f] : [f, a];
  return { text: `${x} × ${y}`, answer: x * y, tag: "mul.2x2", calc: { op: "×", a: x, b: y } };
};
const div =
  (qMin: number, qMax: number, dMin: number, dMax: number, tag: string): Gen =>
  (rng) => {
    const d = randInt(rng, dMin, dMax);
    const q = randInt(rng, qMin, qMax);
    return { text: `${q * d} ÷ ${d}`, answer: q, tag, calc: { op: "÷", a: q * d, b: d } };
  };
/** One factor from `as`, the other from `bs`, in either order. */
const mulOf =
  (as: number[], bs: number[], tag: string): Gen =>
  (rng) => {
    const f = pick(rng, as);
    const g = pick(rng, bs);
    const [a, b] = rng.next() < 0.5 ? [f, g] : [g, f];
    return { text: `${a} × ${b}`, answer: a * b, tag, calc: { op: "×", a, b } };
  };
/**
 * The hard core of the tables: 6, 7, 8 and 9 times each other (not squares),
 * the slowest and most mixed-up facts (the problem-size effect), and the
 * 11 and 12 tables.
 */
const HARD_PAIRS: [number, number][] = [
  ...[6, 7, 8, 9].flatMap((a) => [6, 7, 8, 9].filter((b) => b > a).map((b) => [a, b] as [number, number])),
  ...range(3, 12).flatMap((b) => [[11, b] as [number, number], [12, b] as [number, number]]),
];
const mulHard: Gen = (rng) => {
  const [f, g] = pick(rng, HARD_PAIRS);
  const [a, b] = rng.next() < 0.5 ? [f, g] : [g, f];
  return { text: `${a} × ${b}`, answer: a * b, tag: "mul.hard", calc: { op: "×", a, b } };
};
const square =
  (bases: number[], tag: string): Gen =>
  (rng) => {
    const a = pick(rng, bases);
    return { text: `${a}${sup(2)}`, answer: a * a, tag, calc: { op: "²", a, b: 2 } };
  };
const power =
  (pairs: [number, number][], tag: string): Gen =>
  (rng) => {
    const [b, e] = pick(rng, pairs);
    return { text: `${b}${sup(e)}`, answer: b ** e, tag, calc: { op: "^", a: b, b: e } };
  };
const negatives: Gen = (rng) => {
  const a = randInt(rng, 1, 30);
  const b = randInt(rng, a + 1, a + 40);
  const calc = { op: "−" as const, a, b };
  return rng.next() < 0.5
    ? { text: `${a} ${MINUS} ${b}`, answer: a - b, tag: "neg", calc }
    : { text: `${MINUS}${b} + ${a}`, answer: a - b, tag: "neg", calc };
};
const percent: Gen = (rng) => {
  const p = pick(rng, [10, 20, 25, 50, 75, 5, 15, 30, 40, 60]);
  const step = 100 / gcd(p, 100);
  const n = step * randInt(rng, 1, Math.max(1, Math.floor(400 / step)));
  return {
    text: { key: "games.maths.percentOf", params: { p, n } },
    answer: (p * n) / 100,
    tag: "pct",
    calc: { op: "%", a: p, b: n },
  };
};
const root =
  (bases: number[], tag: string): Gen =>
  (rng) => {
    const a = pick(rng, bases);
    return { text: `√${a * a}`, answer: a, tag, calc: { op: "√", a: a * a, b: 2 } };
  };
// Bigger squares that have a trick: tens (60² = 3600), fives (35² = 1225), just past 20.
const BIG = [21, 22, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90];
function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

// Kinds per difficulty, each with a weight (DECISIONS.md 118). The tables
// come in the order they're usually taught and found easy: 2, 5 and 10
// first; then all of them and the squares (ties like 7 × 7 are much easier
// than their size suggests); then the hard core, 6–9 × 6–9, and 11 and 12.
export const KINDS: Record<number, [Gen, number][]> = {
  1: [
    [add(20, "add.20"), 1],
    [sub(20, "sub.20"), 1],
    [mulOf([2, 5, 10], range(2, 10), "mul.easy"), 1],
  ],
  2: [
    [add(100, "add.100"), 1],
    [sub(100, "sub.100"), 1],
    [mul(2, 10, 2, 10, "mul.tables"), 2],
    [square(range(1, 10), "sq.10"), 1],
  ],
  3: [
    [add(999, "add.999"), 1],
    [sub(999, "sub.999"), 1],
    [mulHard, 2],
    [div(2, 12, 2, 12, "div.12"), 1.5],
    [square(range(11, 15), "sq.15"), 1],
    [root(range(2, 12), "root.12"), 1],
  ],
  4: [
    [mul(11, 99, 2, 9, "mul.2x1"), 2],
    [div(12, 111, 2, 9, "div.3x1"), 1.5],
    [negatives, 1.5],
    [square(range(13, 20), "sq.20"), 1],
    [root(range(11, 20), "root.20"), 1],
    [
      power(
        range(2, 5).map((b) => [b, 3] as [number, number]),
        "cube",
      ),
      1,
    ],
    [
      power(
        range(3, 10).map((e) => [2, e] as [number, number]),
        "pow2",
      ),
      1,
    ],
  ],
  5: [
    [mul2x2, 2],
    [percent, 2],
    [
      power(
        [
          [3, 3],
          [3, 4],
          [4, 3],
          [5, 3],
          [6, 3],
          [2, 7],
          [10, 4],
          [7, 3],
        ],
        "pow",
      ),
      1.5,
    ],
    [square(BIG, "sq.big"), 1],
    [root(BIG, "sqrt"), 1],
  ],
};

export const ROUND_TASKS = 10;
export const TIME_LIMIT_MS: Record<number, number> = {
  1: 50_000,
  2: 60_000,
  3: 60_000,
  4: 60_000,
  5: 75_000,
};

function weighted(rng: Rng, kinds: [Gen, number][]): Gen {
  let x = rng.next() * kinds.reduce((s, [, w]) => s + w, 0);
  for (const [g, w] of kinds) if ((x -= w) < 0) return g;
  return kinds[kinds.length - 1]![0];
}

/** Weakness score: error rate counts most, then slowness. Unseen tags are not weak. */
export function weakness(s: SkillStat | undefined): number {
  if (!s || s.seen < 3) return 0;
  return s.wrong / s.seen + Math.min(s.avgMs, 15_000) / 30_000;
}

/**
 * A round of tasks. About 30% come from the player's two weakest tags at this
 * difficulty (mastery bias); no task text repeats.
 */
export function generateRound(
  difficulty: number,
  rng: Rng,
  mastery: Record<string, SkillStat> = {},
): MathTask[] {
  const kinds = KINDS[difficulty];
  if (!kinds) throw new Error(`No difficulty ${difficulty}`);
  const sample = kinds.map(([g]) => g(rng).tag);
  const weak = kinds
    .map(([g], i) => ({ g, w: weakness(mastery[sample[i]!]) }))
    .filter((k) => k.w > 0)
    .sort((a, b) => b.w - a.w)
    .slice(0, 2);
  const biased = weak.length ? Math.round(ROUND_TASKS * 0.3) : 0;
  const out: MathTask[] = [];
  const seen = new Set<string>();
  let guard = 0;
  while (out.length < ROUND_TASKS && guard++ < 500) {
    const g = out.length < biased ? pick(rng, weak).g : weighted(rng, kinds);
    const task = g(rng);
    const k = JSON.stringify(task.text);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(task);
  }
  return shuffle(rng, out);
}

/** Input state of a typed answer: correct, wrong (as many digits as the answer), or still typing. */
export function checkAnswer(typed: string, answer: number): "correct" | "wrong" | "typing" {
  if (typed === String(answer)) return "correct";
  const digits = (s: string) => s.replace("-", "").length;
  if (digits(typed) >= digits(String(answer)) && /\d/.test(typed)) return "wrong";
  return "typing";
}
