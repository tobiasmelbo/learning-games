// How to work a maths task out in your head (DESIGN.md §8.2, "Practice and
// tips"): the steps from the task to its answer, as a chain of equal
// expressions ("9 × 7 = 10 × 7 − 7 = 70 − 7 = 63"). Pure, with no words, so
// they read the same in every language. A hint during the round shows only
// the first step; the results show the whole chain.

import type { MathTask } from "./generators";

export interface Steps {
  /** After the task, in order: each step, then the answer (joined by " = "). */
  chain: string[];
  /** For ÷ and √: the multiplication that proves it ("8 × 7 = 56"). */
  check?: string;
  /** For ÷ and √: what to ask yourself ("? × 7 = 56"), the round's hint. */
  ask?: string;
}

const MINUS = "−";
const num = (n: number) => (n < 0 ? `${MINUS}${-n}` : String(n));
const sup = (n: number) => String(n).replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[+d]!);

/** 278 → [200, 70, 8]: the non-zero place values, biggest first. */
function placeValues(n: number): number[] {
  const out: number[] = [];
  for (let p = 10 ** Math.floor(Math.log10(Math.max(1, n))); p >= 1; p /= 10) {
    const d = Math.floor((n % (p * 10)) / p) * p;
    if (d) out.push(d);
  }
  return out;
}

/** a + p1 + p2 + … then adding one part at a time: [a + p1 + p2, (a+p1) + p2, answer]. */
function addParts(a: number, parts: number[], sign: "+" | "−"): string[] {
  const out: string[] = [];
  let acc = a;
  for (let i = 0; i < parts.length; i++) {
    out.push([num(acc), ...parts.slice(i).map(String)].join(` ${sign} `));
    acc = sign === "+" ? acc + parts[i]! : acc - parts[i]!;
  }
  out.push(num(acc));
  return out;
}

function plus(a: number, b: number): Steps | null {
  const big = Math.max(a, b),
    small = Math.min(a, b);
  if (small < 10) {
    const need = (10 - (big % 10)) % 10;
    // Make ten: 38 + 7 = 38 + 2 + 5 = 40 + 5 = 45.
    if (need && small > need) return { chain: addParts(big, [need, small - need], "+") };
    // Start from the bigger: 7 + 38 = 38 + 7.
    return a < b && big >= 10 ? { chain: [`${big} + ${small}`, num(a + b)] } : null;
  }
  const parts = placeValues(small);
  return parts.length > 1 ? { chain: addParts(big, parts, "+") } : null;
}

function minus(a: number, b: number): Steps | null {
  if (b < 10) {
    const ones = a % 10;
    // Down to the ten first: 15 − 7 = 15 − 5 − 2 = 10 − 2 = 8.
    return ones && b > ones ? { chain: addParts(a, [ones, b - ones], "−") } : null;
  }
  const parts = placeValues(b);
  return parts.length > 1 ? { chain: addParts(a, parts, "−") } : null;
}

/** Times-table facts (both factors 12 or less): a strategy by the special factor. */
function table(a: number, b: number): Steps | null {
  const has = (f: number) => a === f || b === f;
  const other = (f: number) => (a === f ? b : a);
  if (has(1) || has(10)) return null;
  const ans = num(a * b);
  if (has(2)) {
    const g = other(2);
    return { chain: [`${g} + ${g}`, ans] };
  }
  if (has(9)) {
    const g = other(9);
    return { chain: [`10 × ${g} ${MINUS} ${g}`, `${10 * g} ${MINUS} ${g}`, ans] };
  }
  if (has(5)) {
    const g = other(5);
    return { chain: [`10 × ${g} ÷ 2`, `${10 * g} ÷ 2`, ans] };
  }
  if (has(11)) {
    const g = other(11);
    return { chain: [`10 × ${g} + ${g}`, `${10 * g} + ${g}`, ans] };
  }
  if (has(12)) {
    const g = other(12);
    return { chain: [`10 × ${g} + 2 × ${g}`, `${10 * g} + ${2 * g}`, ans] };
  }
  if (has(4)) {
    const g = other(4);
    return { chain: [`2 × ${g} × 2`, `${2 * g} × 2`, ans] };
  }
  if (has(3)) {
    const g = other(3);
    return { chain: [`${g} + ${g} + ${g}`, ans] };
  }
  if (has(8)) {
    const g = other(8);
    return { chain: [`4 × ${g} × 2`, `${4 * g} × 2`, ans] };
  }
  // 6 and 7: from the five: 7 × 6 = 5 × 6 + 2 × 6 = 30 + 12 = 42.
  const f = Math.max(a, b),
    g = Math.min(a, b);
  return { chain: [`5 × ${g} + ${f - 5} × ${g}`, `${5 * g} + ${(f - 5) * g}`, ans] };
}

/** a × b with b split by place value: 47 × 6 = 40 × 6 + 7 × 6 = 240 + 42 = 282. */
function splitTimes(big: number, small: number): Steps {
  const ans = num(big * small);
  const tens = big - (big % 10),
    ones = big % 10;
  if (!ones) return { chain: [`${tens / 10} × ${small} × 10`, `${(tens / 10) * small} × 10`, ans] };
  return { chain: [`${tens} × ${small} + ${ones} × ${small}`, `${tens * small} + ${ones * small}`, ans] };
}

function times(a: number, b: number): Steps | null {
  if (a <= 12 && b <= 12) return table(a, b);
  if (Math.min(a, b) <= 9) return splitTimes(Math.max(a, b), Math.min(a, b));
  // Two two-digit numbers: keep the first, split the second.
  const tens = b - (b % 10),
    ones = b % 10;
  const ans = num(a * b);
  if (!ones) return { chain: [`${a} × ${tens / 10} × 10`, `${(a * tens) / 10} × 10`, ans] };
  return { chain: [`${a} × ${tens} + ${a} × ${ones}`, `${a * tens} + ${a * ones}`, ans] };
}

function divide(n: number, d: number): Steps {
  const q = n / d;
  const check = `${q} × ${d} = ${n}`;
  const ask = `? × ${d} = ${n}`;
  if (q <= 12) return { chain: [num(q)], check, ask };
  // Split off a multiple of 10 × d: 222 ÷ 6 = 180 ÷ 6 + 42 ÷ 6 = 30 + 7 = 37.
  const m = Math.floor(q / 10) * 10 * d,
    r = n - m;
  if (!r) return { chain: [`${n / 10} ÷ ${d} × 10`, `${n / 10 / d} × 10`, num(q)], check };
  return { chain: [`${m} ÷ ${d} + ${r} ÷ ${d}`, `${m / d} + ${r / d}`, num(q)], check };
}

function square(a: number): Steps | null {
  if (a === 1) return null;
  const ans = num(a * a);
  if (a <= 10) return { chain: [`${a} × ${a}`, ans] };
  return {
    chain: [`${a} × ${a}`, `${a} × 10 + ${a} × ${a - 10}`, `${10 * a} + ${a * (a - 10)}`, ans],
  };
}

function power(b: number, e: number): Steps | null {
  if (e < 2) return null;
  const ans = num(b ** e);
  if (b === 10) return { chain: [Array(e).fill("10").join(" × "), ans] };
  if (b === 2 && e > 5) return { chain: [`2${sup(5)} × 2${sup(e - 5)}`, `32 × ${2 ** (e - 5)}`, ans] };
  // Multiply up one at a time: 3 × 3 × 3 × 3 = 9 × 3 × 3 = 27 × 3 = 81.
  const chain: string[] = [];
  for (let k = 1; k < e; k++) chain.push([String(b ** k), ...Array(e - k).fill(String(b))].join(" × "));
  chain.push(ans);
  return { chain };
}

function percent(p: number, n: number): Steps {
  const ans = num((p * n) / 100);
  const by: Record<number, [number, number]> = { 10: [10, 1], 20: [5, 1], 25: [4, 1], 50: [2, 1] };
  if (by[p]) return { chain: [`${n} ÷ ${by[p]![0]}`, ans] };
  if (p === 75) return { chain: [`${n} ÷ 4 × 3`, `${n / 4} × 3`, ans] };
  if (p === 40 || p === 60) return { chain: [`${n} ÷ 5 × ${p / 20}`, `${n / 5} × ${p / 20}`, ans] };
  if (p === 30) return { chain: [`${n} ÷ 10 × 3`, `${n / 10} × 3`, ans] };
  if (p === 5) return { chain: [`${n} ÷ 10 ÷ 2`, `${n / 10} ÷ 2`, ans] };
  // 15 % = 10 % + 5 %.
  return { chain: [`${n} ÷ 10 + ${n} ÷ 20`, `${n / 10} + ${n / 20}`, ans] };
}

/** The steps for a task, or null when there's nothing to show beyond the answer (3 + 4). */
export function stepsFor(task: MathTask): Steps | null {
  const { op, a, b } = task.calc;
  switch (op) {
    case "+":
      return plus(a, b);
    case "−":
      return a < b ? { chain: [`${MINUS}(${b} ${MINUS} ${a})`, num(a - b)] } : minus(a, b);
    case "×":
      return times(a, b);
    case "÷":
      return divide(a, b);
    case "²":
      return square(a);
    case "^":
      return power(a, b);
    case "%":
      return percent(a, b);
    case "√":
      return {
        chain: [num(Math.sqrt(a))],
        check: `${Math.sqrt(a)} × ${Math.sqrt(a)} = ${a}`,
        ask: `? × ? = ${a}`,
      };
  }
}

/** The round's hint: the first step without the answer, or the question to ask. */
export function hintFor(task: MathTask): string | null {
  const s = stepsFor(task);
  if (!s) return null;
  if (s.ask) return s.ask;
  return s.chain.length > 1 ? s.chain[0]! : null;
}

/** An answer as shown: "−18" with the game's minus sign. */
export const showAnswer = num;

/** How one task went in a round. */
export interface Attempt {
  wrong: number;
  ms: number;
}

/**
 * Which tasks to practise after a round, at most three (DESIGN.md §8.7):
 * those with misses (most first), then the one the time ran out on, then a
 * slow one (over 5 s and twice the round's median) if there's room.
 */
export function toPractise(attempts: Attempt[], unsolved: number | null): number[] {
  const missed = attempts
    .map((a, i) => ({ ...a, i }))
    .filter((a) => a.wrong > 0)
    .sort((a, b) => b.wrong - a.wrong || b.ms - a.ms)
    .map((a) => a.i);
  const out = [...missed];
  if (unsolved !== null && !out.includes(unsolved)) out.push(unsolved);
  if (out.length < 3 && attempts.length) {
    const ms = attempts.map((a) => a.ms).sort((a, b) => a - b);
    const median = ms[ms.length >> 1]!;
    const slow = attempts
      .map((a, i) => ({ ...a, i }))
      .filter((a) => !out.includes(a.i) && a.ms > Math.max(5000, 2 * median))
      .sort((a, b) => b.ms - a.ms)[0];
    if (slow) out.push(slow.i);
  }
  return out.slice(0, 3);
}
