// Which finger types a letter in touch typing (DESIGN.md §8.7), for the tips
// after a round. Columns of a Norwegian or English keyboard; the letters
// right of P and L (å, ø, æ) are the right little finger's.

export const FINGERS = ["lp", "lr", "lm", "li", "ri", "rm", "rr", "rp"] as const;
export type Finger = (typeof FINGERS)[number];

const COLUMNS: [string, Finger][] = [
  ["qaz", "lp"],
  ["wsx", "lr"],
  ["edc", "lm"],
  ["rfvtgb", "li"],
  ["yhnujm", "ri"],
  ["ik", "rm"],
  ["ol", "rr"],
  ["påøæ", "rp"],
];

/** The finger for a letter, or null for one off the letter keys (é, ü). */
export function fingerFor(key: string): Finger | null {
  const k = key.toLocaleLowerCase();
  return COLUMNS.find(([keys]) => keys.includes(k))?.[1] ?? null;
}

/** The letters missed most in a round, at most three (two misses or more). */
export function missedKeys(perKey: Record<string, { wrong: number }>): { key: string; wrong: number }[] {
  return Object.entries(perKey)
    .filter(([, s]) => s.wrong >= 2)
    .sort((a, b) => b[1].wrong - a[1].wrong || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([key, s]) => ({ key, wrong: s.wrong }));
}
