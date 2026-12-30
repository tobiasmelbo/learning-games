import type { Rng } from "../../loot/rng";
import { shuffle } from "../../loot/rng";

/**
 * A question for the quiz games (DECISIONS.md 130): binary, astronomy,
 * advanced maths, units. Either typed (any of `answers`) or picked from
 * `choices`. Texts are already translated.
 */
export interface QuizQuestion {
  /** What's asked ("Write 13 in binary"). */
  prompt: string;
  /** Shown large under the prompt (a number, a symbol), if any. */
  big?: string;
  /** Typed: what counts as right (compared loosely: see `sameAnswer`). */
  answers?: string[];
  /** Picked: the choices, `correct` the right one's index. */
  choices?: string[];
  correct?: number;
  /** The right answer as it's shown after a miss and in the review. */
  show: string;
  /** How to get there, shown after a miss and in the practice list. */
  how?: string;
  /** Typed with the number keyboard (phones). */
  numeric?: boolean;
  /** What it trains (for grouping; not shown). */
  tag: string;
  /** Tells apart questions with the same prompt (which picture), for no repeats. */
  key?: string;
  /** A star picture (x, y in a 1 × 0.75 box, y down). */
  sky?: { stars: { x: number; y: number; r: number }[]; lines: [number, number][] };
  /** A text with gaps (Fact gaps): the pieces between the gaps, each gap drawn as `blank`. */
  passage?: string[];
  blank?: string;
  /** A coordinate system with curves and points (Graph detective). */
  graph?: GraphPicture;
  /** The question in one line for the results list, when prompt and big don't say it all. */
  recap?: string;
}

/**
 * A graph to read: the window, grid steps, curves as polylines (pieces
 * split where the curve leaves the window or jumps) and marked points.
 * Plain numbers only, so the dev hooks can hand it to the harness.
 */
export interface GraphPicture {
  x: [number, number];
  y: [number, number];
  /** Grid line every `step` units (x, y). */
  step: [number, number];
  curves: { pieces: [number, number][][]; tone?: "main" | "second" }[];
  points?: { x: number; y: number; label?: string }[];
}

/** A quiz game: how many questions, how many to clear, time, and the questions. */
export interface QuizSpec {
  /** The game's id: texts are under games.<id>. */
  id: string;
  count: number;
  clearAt: number;
  timeMs: (difficulty: number) => number;
  make: (difficulty: number, rng: Rng) => QuizQuestion[];
}

/** Typed text made comparable: no spaces, lower case, decimal comma → point, any minus → "-". */
export function normalize(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/,/g, ".")
    .replace(/[−–]/g, "-")
    .replace(/×/g, "*");
}

/** A plain number or a fraction ("0.5", "-3", "1/2", "1e3"); null otherwise. */
export function asNumber(s: string): number | null {
  const n = normalize(s);
  const frac = /^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(n);
  if (frac) return Number(frac[2]) === 0 ? null : Number(frac[1]) / Number(frac[2]);
  if (!/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/.test(n)) return null;
  return Number(n);
}

/** Whether typed text is the answer: the same text, or the same number (0.50 = 0.5 = 1/2). */
export function sameAnswer(typed: string, answer: string): boolean {
  const a = normalize(typed),
    b = normalize(answer);
  if (!a) return false;
  if (a === b) return true;
  const x = asNumber(a),
    y = asNumber(b);
  if (x === null || y === null) return false;
  return Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(y));
}

export const isRight = (typed: string, q: QuizQuestion): boolean =>
  (q.answers ?? []).some((a) => sameAnswer(typed, a));

/** Right answers first, then time left as the tiebreaker (like the element game). */
export const quizScore = (right: number, durationMs: number, limitMs: number): number =>
  right * 1000 + Math.max(0, Math.round((limitMs - durationMs) / 100));

/**
 * A choice question: the right answer among wrong ones (duplicates of the
 * right one dropped), shuffled; at most `n` choices. The first `keep` wrong
 * ones always make it in (the usual slips), the rest are drawn at random.
 */
export function choice(
  rng: Rng,
  q: Omit<QuizQuestion, "choices" | "correct" | "show"> & { show?: string },
  right: string,
  wrong: readonly string[],
  n = 4,
  keep = 0,
): QuizQuestion {
  const all = [...new Set(wrong.filter((w) => w !== right))];
  const others = [...all.slice(0, keep), ...shuffle(rng, all.slice(keep))].slice(0, n - 1);
  const choices = shuffle(rng, [right, ...others]);
  return { ...q, show: q.show ?? right, choices, correct: choices.indexOf(right) };
}

/** `count` questions from makers, no prompt twice (tries a few times, then allows it). */
export function distinct(count: number, make: (k: number) => QuizQuestion): QuizQuestion[] {
  const out: QuizQuestion[] = [];
  const seen = new Set<string>();
  for (let k = 0, tries = 0; out.length < count; tries++) {
    const q = make(k);
    const key = q.prompt + "|" + (q.big ?? "") + "|" + (q.key ?? "");
    if (seen.has(key) && tries < count * 20) continue;
    seen.add(key);
    out.push(q);
    k++;
  }
  return out;
}

/** How a player does on one kind of question (decays, so recent rounds count most). */
export interface Weak {
  seen: number;
  wrong: number;
  /** The last miss, as "question → answer". */
  last?: string;
}

/** Share of misses, cautious when there's little to go on. */
export const weakRate = (w: Weak): number => w.wrong / (w.seen + 1);

/** Adds one answer to a kind's record (older answers fade by 0.9 each time). */
export function noteAnswer(w: Weak | undefined, ok: boolean, line: string): Weak {
  const seen = (w?.seen ?? 0) * 0.9 + 1;
  const wrong = (w?.wrong ?? 0) * 0.9 + (ok ? 0 : 1);
  return {
    seen: Math.round(seen * 1000) / 1000,
    wrong: Math.round(wrong * 1000) / 1000,
    last: ok ? w?.last : line,
  };
}

/** One line for a question in lists (results, practise more). */
export const lineOf = (q: QuizQuestion): string =>
  `${q.recap ?? (q.big ? `${q.prompt} ${q.big}` : q.prompt)} → ${q.show}`;

/**
 * A round that leans toward the kinds the player misses: `count` questions
 * picked from a few made rounds, kinds weighted by 1 + 4 × miss rate, at
 * most 2 more of a kind than the level gives, kept in the order it gives them. With nothing
 * missed yet, the first round as it was made.
 */
export function lean(
  make: () => QuizQuestion[],
  count: number,
  weak: Record<string, Weak> | undefined,
  rng: Rng,
): QuizQuestion[] {
  const first = make();
  if (!weak || !Object.values(weak).some((w) => weakRate(w) > 0.1)) return first;
  const pool = [first, make(), make()].flatMap((r) => r.map((q, k) => ({ q, k })));
  const out: { q: QuizQuestion; k: number }[] = [];
  const seen = new Set<string>();
  const per: Record<string, number> = {};
  const cap: Record<string, number> = {};
  for (const q of first) cap[q.tag] = (cap[q.tag] ?? 0) + 1;
  const id = (q: QuizQuestion) => q.prompt + "|" + (q.big ?? "") + "|" + (q.key ?? "") + "|" + q.show;
  while (out.length < count) {
    const open = pool.filter(({ q }) => !seen.has(id(q)) && (per[q.tag] ?? 0) < (cap[q.tag] ?? 0) + 2);
    if (!open.length) break;
    const w = open.map(({ q }) => 1 + 4 * weakRate(weak[q.tag] ?? { seen: 0, wrong: 0 }));
    let r = rng.next() * w.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < open.length - 1 && (r -= w[i]!) > 0) i++;
    const c = open[i]!;
    out.push(c);
    seen.add(id(c.q));
    per[c.q.tag] = (per[c.q.tag] ?? 0) + 1;
  }
  if (out.length < count) return first;
  return out.sort((a, b) => a.k - b.k).map((c) => c.q);
}
