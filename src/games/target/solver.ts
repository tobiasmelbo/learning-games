// Exhaustive solver for number target (DESIGN.md §8.5). Dynamic programming
// over subsets of tiles: for every subset, every value reachable using
// exactly those tiles, with one shortest expression. Works for numbers
// (D1–D3: positive whole intermediates, exact division) and polynomials (D4).

import * as P from "./poly";

export const OP_ADD = 1;
export const OP_SUB = 2;
export const OP_MUL = 4;
export const OP_DIV = 8;

export interface Solution {
  /** Number of tiles used. */
  tiles: number;
  /** Readable expression, e.g. "(7 + 3) × 5". */
  expr: string;
  /** Operators used (OP_* bits). */
  ops: number;
  parens: boolean;
}

interface Entry {
  expr: string;
  /** 1: + or −, 2: × or ÷, 3: a single tile. */
  prec: number;
  ops: number;
}

const wrap = (e: Entry, need: number) => (e.prec < need ? `(${e.expr})` : e.expr);
function join(a: Entry, op: string, b: Entry, bit: number): Entry {
  const prec = op === "+" || op === "−" ? 1 : 2;
  // Left side needs brackets if it binds looser; right side also if equal and the op isn't associative.
  const right = op === "−" || op === "÷" ? prec + 1 : prec;
  return { expr: `${wrap(a, prec)} ${op} ${wrap(b, right)}`, prec, ops: a.ops | b.ops | bit };
}

const popcount = (m: number) => {
  let c = 0;
  for (; m; m &= m - 1) c++;
  return c;
};

interface Domain<V> {
  key: (v: V) => string;
  combine: (a: V, b: V) => [V, string, number][];
}

const LIMIT = 100_000;
export const numberDomain: Domain<number> = {
  key: (v) => String(v),
  combine: (a, b) => {
    const [x, y] = a >= b ? [a, b] : [b, a];
    const out: [number, string, number][] = [[x + y, "+", OP_ADD]];
    if (y > 1 && x * y <= LIMIT) out.push([x * y, "×", OP_MUL]);
    if (x > y) out.push([x - y, "−", OP_SUB]);
    if (y > 1 && x % y === 0) out.push([x / y, "÷", OP_DIV]);
    return out;
  },
};

export const polyDomain: Domain<P.Poly> = {
  key: P.key,
  combine: (a, b) => {
    const out: [P.Poly, string, number][] = [
      [P.add(a, b), "+", OP_ADD],
      [P.mul(a, b), "×", OP_MUL],
    ];
    out.push([P.sub(a, b), "−", OP_SUB]);
    const d = P.divConst(a, b);
    if (d) out.push([d, "÷", OP_DIV]);
    return out.filter(([v]) => P.degree(v) <= 4 && v.every((c) => Math.abs(c) <= 200));
  },
};

/** For each reachable value: its shortest solution. */
export type Reach<V> = Map<string, { value: V; best: Solution; ways: number }>;

export function solveAll<V>(tiles: V[], labels: string[], dom: Domain<V>): Reach<V> {
  const n = tiles.length;
  const table: Map<string, { v: V; e: Entry }>[] = Array.from({ length: 1 << n }, () => new Map());
  for (let i = 0; i < n; i++)
    table[1 << i]!.set(dom.key(tiles[i]!), {
      v: tiles[i]!,
      e: { expr: labels[i]!, prec: labels[i]!.includes(" ") ? 1 : 3, ops: 0 },
    });
  const masks = Array.from({ length: 1 << n }, (_, m) => m).sort((a, b) => popcount(a) - popcount(b));
  for (const mask of masks) {
    if (popcount(mask) < 2) continue;
    const here = table[mask]!;
    // Every split into two non-empty halves (each unordered pair once; the domain handles both orders).
    for (let a = (mask - 1) & mask; a > 0; a = (a - 1) & mask) {
      const b = mask ^ a;
      if (a < b) continue;
      for (const L of table[a]!.values())
        for (const R of table[b]!.values()) {
          const pairs: [{ v: V; e: Entry }, { v: V; e: Entry }][] = [[L, R]];
          // Polynomials aren't ordered: try both sides for − and ÷.
          if (dom === (polyDomain as unknown as Domain<V>)) pairs.push([R, L]);
          for (const [p, q] of pairs)
            for (const [v, op, bit] of dom.combine(p.v, q.v)) {
              const k = dom.key(v);
              if (here.has(k)) continue;
              // For numbers, combine() orders operands itself (bigger first).
              const [x, y] =
                dom === (numberDomain as unknown as Domain<V>) && (p.v as number) < (q.v as number)
                  ? [q, p]
                  : [p, q];
              here.set(k, { v, e: join(x.e, op, y.e, bit) });
            }
        }
    }
  }
  const out: Reach<V> = new Map();
  for (const mask of masks)
    for (const [k, { v, e }] of table[mask]!) {
      const got = out.get(k);
      if (got) got.ways++;
      else
        out.set(k, {
          value: v,
          best: { tiles: popcount(mask), expr: e.expr, ops: e.ops, parens: e.expr.includes("(") },
          ways: 1,
        });
    }
  return out;
}

/** Mastery tags for a solution (§8.5). */
export function tagsOf(s: Solution, poly = false): string[] {
  const tags = [`steps.${Math.min(5, s.tiles)}`];
  if (s.ops & OP_MUL) tags.push("uses.mul");
  if (s.ops & OP_DIV) tags.push("uses.div");
  if (s.parens) tags.push("uses.parens");
  if (poly) tags.push(s.parens ? "poly.factor" : "poly.expand");
  return tags;
}
