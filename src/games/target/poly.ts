// Integer polynomials in x for number target D4 (DESIGN.md §8.5). A Poly is
// its coefficients, lowest degree first: [1, -3, 2] is 2x² − 3x + 1. Always
// trimmed (no trailing zeros); zero is [].

export type Poly = number[];

export const trim = (p: Poly): Poly => {
  const a = [...p];
  while (a.length && a[a.length - 1] === 0) a.pop();
  return a;
};
export const constant = (n: number): Poly => trim([n]);
export const X: Poly = [0, 1];
export const degree = (p: Poly): number => p.length - 1;
export const isConstant = (p: Poly): boolean => p.length <= 1;

export function add(a: Poly, b: Poly): Poly {
  return trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0)));
}
export const neg = (a: Poly): Poly => a.map((c) => -c);
export const sub = (a: Poly, b: Poly): Poly => add(a, neg(b));
export function mul(a: Poly, b: Poly): Poly {
  if (!a.length || !b.length) return [];
  const out = new Array<number>(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => (out[i + j]! += x * y)));
  return trim(out);
}
/** Division by a whole-number constant, only when every coefficient divides exactly. */
export function divConst(a: Poly, b: Poly): Poly | null {
  if (!isConstant(b) || !b[0] || b[0] === 0) return null;
  const d = b[0];
  if (a.some((c) => c % d !== 0)) return null;
  return a.map((c) => c / d);
}
export const equal = (a: Poly, b: Poly): boolean => a.length === b.length && a.every((c, i) => c === b[i]);
export const key = (p: Poly): string => p.join(",");

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (n: number) => String(n).replace(/\d/g, (d) => SUP[+d]!);

/** Standard form with superscripts: 2x² − 3x + 1. */
export function format(p: Poly): string {
  if (!p.length) return "0";
  const parts: string[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const c = p[i]!;
    if (c === 0) continue;
    const abs = Math.abs(c);
    const body = i === 0 ? String(abs) : `${abs === 1 ? "" : abs}x${i > 1 ? sup(i) : ""}`;
    parts.push(parts.length === 0 ? (c < 0 ? `−${body}` : body) : `${c < 0 ? "−" : "+"} ${body}`);
  }
  return parts.join(" ");
}
