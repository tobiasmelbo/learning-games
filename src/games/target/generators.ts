// Targets for number target (DESIGN.md §8.5). Pure and seedable: draw tiles,
// solve everything reachable, then pick a target that fits the difficulty.

import type { SkillStat } from "../../storage/schema";
import { pick, randInt, shuffle, type Rng } from "../../loot/rng";
import { weakness } from "../maths/generators";
import * as P from "./poly";
import { numberDomain, polyDomain, solveAll, tagsOf, type Solution } from "./solver";

export interface Puzzle {
  /** Tile labels as shown ("7", "x + 1"). */
  labels: string[];
  /** Numbers (D1–D3) or polynomials (D4). */
  tiles: number[] | P.Poly[];
  target: number | P.Poly;
  targetLabel: string;
  solution: Solution;
  tags: string[];
}

// One target per round (it was 2–5 targets in 60 s: too tough). 30 s at D1–D2,
// 45 s at D3–D4; D3 keeps the running value, so big targets aren't a cliff.
export const ROUND: Record<number, { targets: number; live: boolean; ms: number }> = {
  1: { targets: 1, live: true, ms: 30_000 },
  2: { targets: 1, live: true, ms: 30_000 },
  3: { targets: 1, live: true, ms: 45_000 },
  4: { targets: 1, live: false, ms: 45_000 },
};

function numberTiles(d: number, rng: Rng): number[] {
  const small = (k: number) => Array.from({ length: k }, () => randInt(rng, 1, 10));
  if (d === 1) return small(4);
  if (d === 2) return [...small(4), pick(rng, [10, 15, 20, 25])];
  const big = shuffle(rng, [25, 50, 75, 100]).slice(0, rng.next() < 0.5 ? 1 : 2);
  return shuffle(rng, [...big, ...small(6 - big.length)]);
}

const POLY_TILES: [string, P.Poly][] = [
  ["x", P.X],
  ["x + 1", [1, 1]],
  ["x + 2", [2, 1]],
  ["x − 1", [-1, 1]],
  ["x − 2", [-2, 1]],
  ["x + 3", [3, 1]],
  ["2", [2]],
  ["3", [3]],
  ["4", [4]],
  ["2x", [0, 2]],
];

const RULES: Record<number, { min: number; max: number; tiles: [number, number] }> = {
  1: { min: 10, max: 50, tiles: [2, 3] },
  2: { min: 20, max: 200, tiles: [3, 4] },
  3: { min: 101, max: 999, tiles: [3, 6] },
};

function weakTags(mastery: Record<string, SkillStat>): Set<string> {
  return new Set(
    Object.entries(mastery)
      .map(([k, s]) => [k, weakness(s)] as const)
      .filter(([, w]) => w > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([k]) => k),
  );
}

/** One puzzle. `biased`: prefer targets whose solution uses a weak tag. */
export function generatePuzzle(d: number, rng: Rng, weak: Set<string> = new Set()): Puzzle {
  for (let attempt = 0; ; attempt++) {
    if (d === 4) {
      const chosen = shuffle(rng, POLY_TILES).slice(0, randInt(rng, 4, 5));
      // Always at least one x tile and one constant.
      if (!chosen.some(([, p]) => P.degree(p) === 1) || !chosen.some(([, p]) => P.isConstant(p))) continue;
      const tiles = chosen.map(([, p]) => p);
      const reach = solveAll(
        tiles,
        chosen.map(([l]) => l),
        polyDomain,
      );
      const ok = [...reach.values()].filter(
        ({ value, best, ways }) =>
          P.degree(value) >= 2 &&
          P.degree(value) <= 3 &&
          value.at(-1)! > 0 &&
          best.tiles >= 2 &&
          best.tiles <= 3 &&
          ways <= 6 &&
          value.every((c) => Math.abs(c) <= 30),
      );
      if (!ok.length) continue;
      const pool =
        weak.size && attempt < 20 ? ok.filter((o) => tagsOf(o.best, true).some((t) => weak.has(t))) : ok;
      const c = pick(rng, pool.length ? pool : ok);
      const tags = [...tagsOf(c.best, true), `poly.deg${P.degree(c.value)}`];
      return {
        labels: chosen.map(([l]) => l),
        tiles,
        target: c.value,
        targetLabel: P.format(c.value),
        solution: c.best,
        tags,
      };
    }
    const rule = RULES[d]!;
    const tiles = numberTiles(d, rng);
    const reach = solveAll(tiles, tiles.map(String), numberDomain);
    const ok = [...reach.values()].filter(
      ({ value, best }) =>
        value >= rule.min &&
        value <= rule.max &&
        best.tiles >= rule.tiles[0] &&
        best.tiles <= rule.tiles[1] &&
        !tiles.includes(value),
    );
    if (!ok.length) continue;
    const pool = weak.size && attempt < 20 ? ok.filter((o) => tagsOf(o.best).some((t) => weak.has(t))) : ok;
    const c = pick(rng, pool.length ? pool : ok);
    return {
      labels: tiles.map(String),
      tiles,
      target: c.value,
      targetLabel: String(c.value),
      solution: c.best,
      tags: tagsOf(c.best),
    };
  }
}

/** A round; about 30% of targets lean toward weak tags (§8.5 mastery). */
export function generateRound(d: number, rng: Rng, mastery: Record<string, SkillStat> = {}): Puzzle[] {
  const weak = weakTags(mastery);
  const n = ROUND[d]!.targets;
  const biased = weak.size ? Math.max(1, Math.round(n * 0.3)) : 0;
  return Array.from({ length: n }, (_, i) => generatePuzzle(d, rng, i < biased ? weak : new Set()));
}
