// The player's expression (DESIGN.md §8.5): tokens, parsing, evaluating under
// the game's rules. Pure.

import * as P from "./poly";

export type Op = "+" | "−" | "×" | "÷";
export type Token = { t: "tile"; i: number } | { t: "op"; op: Op } | { t: "(" } | { t: ")" };
export type EvalError = "incomplete" | "notWhole" | "notPositive" | "divide";

type Node = { tile: number } | { op: Op; a: Node; b: Node };

/** Recursive descent with the usual precedence. Returns null if incomplete or malformed. */
export function parse(tokens: Token[]): Node | null {
  let i = 0;
  const peek = () => tokens[i];
  function atom(): Node | null {
    const tk = tokens[i++];
    if (!tk) return null;
    if (tk.t === "tile") return { tile: tk.i };
    if (tk.t === "(") {
      const e = sum();
      if (!e || peek()?.t !== ")") return null;
      i++;
      return e;
    }
    return null;
  }
  function product(): Node | null {
    let a = atom();
    while (a) {
      const tk = peek();
      if (tk?.t !== "op" || (tk.op !== "×" && tk.op !== "÷")) break;
      i++;
      const b = atom();
      a = b ? { op: tk.op, a, b } : null;
    }
    return a;
  }
  function sum(): Node | null {
    let a = product();
    while (a) {
      const tk = peek();
      if (tk?.t !== "op" || (tk.op !== "+" && tk.op !== "−")) break;
      i++;
      const b = product();
      a = b ? { op: tk.op, a, b } : null;
    }
    return a;
  }
  const e = sum();
  return e && i === tokens.length ? e : null;
}

/** Numbers (D1–D3): every intermediate a positive whole number, exact division. */
export function evalNumbers(tokens: Token[], tiles: number[]): number | EvalError {
  const tree = parse(tokens);
  if (!tree) return "incomplete";
  const go = (n: Node): number | EvalError => {
    if ("tile" in n) return tiles[n.tile]!;
    const a = go(n.a);
    const b = go(n.b);
    if (typeof a === "string") return a;
    if (typeof b === "string") return b;
    let v: number;
    if (n.op === "+") v = a + b;
    else if (n.op === "−") v = a - b;
    else if (n.op === "×") v = a * b;
    else {
      if (b === 0 || a % b !== 0) return "divide";
      v = a / b;
    }
    if (v <= 0) return "notPositive";
    return v;
  };
  return go(tree);
}

/** Polynomials (D4): + − × freely; ÷ only by a constant that divides every coefficient. */
export function evalPoly(tokens: Token[], tiles: P.Poly[]): P.Poly | EvalError {
  const tree = parse(tokens);
  if (!tree) return "incomplete";
  const go = (n: Node): P.Poly | EvalError => {
    if ("tile" in n) return tiles[n.tile]!;
    const a = go(n.a);
    const b = go(n.b);
    if (typeof a === "string") return a;
    if (typeof b === "string") return b;
    if (n.op === "+") return P.add(a, b);
    if (n.op === "−") return P.sub(a, b);
    if (n.op === "×") return P.mul(a, b);
    return P.divConst(a, b) ?? "divide";
  };
  return go(tree);
}

/** Can this token follow the expression so far? Keeps input well-formed as you type. */
export function canAppend(tokens: Token[], next: Token, usedTiles: Set<number>): boolean {
  const last = tokens.at(-1);
  const afterValue = last?.t === "tile" || last?.t === ")";
  const depth = tokens.reduce((d, tk) => d + (tk.t === "(" ? 1 : tk.t === ")" ? -1 : 0), 0);
  if (next.t === "tile") return !afterValue && !usedTiles.has(next.i);
  if (next.t === "(") return !afterValue;
  if (next.t === ")") return afterValue && depth > 0;
  return afterValue;
}

/**
 * ")" : closes an open "(", or, with none open, wraps everything typed so far
 * ("3 + 3" → "(3 + 3)", ready for "÷ 2"). Null when it can't (nothing to
 * close or wrap, or right after an operator).
 */
export function closeParen(tokens: Token[]): Token[] | null {
  const last = tokens.at(-1);
  const afterValue = last?.t === "tile" || last?.t === ")";
  if (!afterValue) return null;
  const depth = tokens.reduce((d, tk) => d + (tk.t === "(" ? 1 : tk.t === ")" ? -1 : 0), 0);
  if (depth > 0) return [...tokens, { t: ")" }];
  // A single value, or already wrapped whole: brackets would change nothing.
  if (!tokens.some((tk) => tk.t === "op")) return null;
  if (tokens[0]!.t === "(") {
    let d = 0;
    const closesAt = tokens.findIndex((tk) => (d += tk.t === "(" ? 1 : tk.t === ")" ? -1 : 0) === 0);
    if (closesAt === tokens.length - 1) return null;
  }
  return [{ t: "(" }, ...tokens, { t: ")" }];
}

export const usedTiles = (tokens: Token[]): Set<number> =>
  new Set(tokens.flatMap((tk) => (tk.t === "tile" ? [tk.i] : [])));
