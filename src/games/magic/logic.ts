// Magic squares (DECISIONS.md 112). Pure and seedable: make a random magic
// square, then hide cells while the puzzle keeps exactly one solution.

import { randInt, shuffle, type Rng } from "../../loot/rng";

export interface Level {
  n: 3 | 4;
  /** Cells to fill in. */
  empty: number;
  /** Numbers other than 1…n² (3×3 only): a·k + b. */
  scaled: boolean;
  ms: number;
}

export const LEVELS: Record<number, Level> = {
  1: { n: 3, empty: 3, scaled: false, ms: 60_000 },
  2: { n: 3, empty: 5, scaled: false, ms: 90_000 },
  3: { n: 3, empty: 6, scaled: true, ms: 120_000 },
  4: { n: 4, empty: 7, scaled: false, ms: 180_000 },
  5: { n: 4, empty: 10, scaled: false, ms: 240_000 },
};

export interface Puzzle {
  n: number;
  /** The magic sum of every row, column and diagonal. */
  sum: number;
  /** The numbers to use, each once, smallest first. */
  numbers: number[];
  solution: number[];
  /** Given cells, row by row; null to fill in. */
  given: (number | null)[];
}

/** Every line of an n×n square, as cell indexes: rows, columns, the two diagonals. */
export function lines(n: number): number[][] {
  const out: number[][] = [];
  for (let r = 0; r < n; r++) out.push(Array.from({ length: n }, (_, c) => r * n + c));
  for (let c = 0; c < n; c++) out.push(Array.from({ length: n }, (_, r) => r * n + c));
  out.push(Array.from({ length: n }, (_, i) => i * n + i));
  out.push(Array.from({ length: n }, (_, i) => i * n + (n - 1 - i)));
  return out;
}

export const isMagic = (n: number, cells: readonly (number | null)[], sum: number): boolean =>
  lines(n).every((l) => l.reduce((s, i) => s + (cells[i] ?? NaN), 0) === sum);

/**
 * Fill the empty cells (null) with unused `numbers` so every line adds up to
 * `sum`. Calls `found` per solution; stops when it returns true. Values are
 * tried in `order` (shuffled for a random square).
 */
function search(
  n: number,
  cells: (number | null)[],
  numbers: number[],
  sum: number,
  found: (cells: number[]) => boolean,
  order: number[] = numbers,
): void {
  const L = lines(n);
  const byCell = cells.map((_, i) => L.filter((l) => l.includes(i)));
  const used = new Set(cells.filter((v): v is number => v !== null));
  const free = order.filter((v) => !used.has(v));
  const sorted = [...free].sort((a, b) => a - b);
  const todo = cells.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  const left = new Set(free);

  // Can a line still reach the sum with the values that are left?
  const lineOk = (l: number[]): boolean => {
    let s = 0,
      k = 0;
    for (const i of l) {
      const v = cells[i];
      if (v === null || v === undefined) k++;
      else s += v;
    }
    const need = sum - s;
    if (k === 0) return need === 0;
    const avail = sorted.filter((v) => left.has(v));
    if (avail.length < k) return false;
    let lo = 0,
      hi = 0;
    for (let j = 0; j < k; j++) {
      lo += avail[j]!;
      hi += avail[avail.length - 1 - j]!;
    }
    if (need < lo || need > hi) return false;
    return k !== 1 || left.has(need);
  };

  let stop = false;
  const step = (t: number) => {
    if (stop) return;
    if (t === todo.length) {
      stop = found(cells as number[]);
      return;
    }
    const i = todo[t]!;
    for (const v of free) {
      if (!left.has(v)) continue;
      cells[i] = v;
      left.delete(v);
      if (byCell[i]!.every(lineOk)) step(t + 1);
      left.add(v);
      cells[i] = null;
      if (stop) return;
    }
  };
  step(0);
}

/** How many solutions, counting up to `max`. */
export function countSolutions(
  n: number,
  given: (number | null)[],
  numbers: number[],
  sum: number,
  max = 2,
): number {
  let count = 0;
  search(n, [...given], numbers, sum, () => ++count >= max);
  return count;
}

const LO_SHU = [2, 7, 6, 9, 5, 1, 4, 3, 8];

/** The 8 turns and mirrors of a square. */
function symmetry(n: number, cells: number[], k: number): number[] {
  const out = new Array<number>(n * n);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      let [rr, cc] = [r, c];
      for (let t = 0; t < k % 4; t++) [rr, cc] = [cc, n - 1 - rr];
      if (k >= 4) cc = n - 1 - cc;
      out[rr * n + cc] = cells[r * n + c]!;
    }
  return out;
}

function randomSquare(level: Level, rng: Rng): { cells: number[]; numbers: number[]; sum: number } {
  const n = level.n;
  if (n === 3) {
    const a = level.scaled ? randInt(rng, 1, 3) : 1;
    const b = level.scaled ? randInt(rng, a === 1 ? 1 : 0, 10) : 0;
    const cells = symmetry(3, LO_SHU, randInt(rng, 0, 7)).map((v) => a * v + b);
    return { cells, numbers: [...cells].sort((x, y) => x - y), sum: 3 * (a * 5 + b) };
  }
  // 4×4: one of the 7040 squares of 1…16, found by a shuffled search.
  const numbers = Array.from({ length: n * n }, (_, i) => i + 1);
  const sum = (n * (n * n + 1)) / 2;
  let cells: number[] = [];
  search(
    n,
    new Array(n * n).fill(null),
    numbers,
    sum,
    (c) => ((cells = [...c]), true),
    shuffle(rng, numbers),
  );
  return { cells, numbers, sum };
}

/** A puzzle with exactly one solution and `level.empty` cells to fill (or as near as it gets). */
export function generatePuzzle(difficulty: number, rng: Rng): Puzzle {
  const level = LEVELS[difficulty];
  if (!level) throw new Error(`No difficulty ${difficulty}`);
  const { cells, numbers, sum } = randomSquare(level, rng);
  const given: (number | null)[] = [...cells];
  let hidden = 0;
  for (const i of shuffle(
    rng,
    cells.map((_, i) => i),
  )) {
    if (hidden >= level.empty) break;
    const v = given[i]!;
    given[i] = null;
    if (countSolutions(level.n, given, numbers, sum) === 1) hidden++;
    else given[i] = v;
  }
  return { n: level.n, sum, numbers, solution: cells, given };
}

/** A line's state for the sums at its end: still open, right, or wrong. */
export function lineState(
  cells: readonly (number | null)[],
  line: number[],
  sum: number,
): "open" | "ok" | "bad" {
  if (line.some((i) => cells[i] === null)) {
    const s = line.reduce((a, i) => a + (cells[i] ?? 0), 0);
    return s > sum ? "bad" : "open";
  }
  return line.reduce((a, i) => a + cells[i]!, 0) === sum ? "ok" : "bad";
}
