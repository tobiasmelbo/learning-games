// Element symbols (DESIGN.md §8.3). Pure parts: choosing a round, matching
// answers, Leitner boxes. Content is loaded per language.

import shared from "../../../content/shared/elements.json";
import { shuffle, type Rng } from "../../loot/rng";

export interface ElementName {
  name: string;
  variants?: string[];
}
export type ElementNames = Record<string, ElementName>;
export interface Element {
  number: number;
  symbol: string;
  level: number;
  /** Where a symbol that doesn't follow the name comes from: Fe from Latin ferrum. */
  origin?: { word: string; lang: "la" | "el" | "de" };
}

export const ELEMENTS = shared as Element[];
export const ROUND_SIZE = 12;
export const CLEAR_AT = 10;
export const TIME_LIMIT_MS = 60_000;

// The languages' names (not content/shared, imported above).
const packs = import.meta.glob<{ default: Record<string, ElementName | string> }>([
  "../../../content/*/elements.json",
  "!../../../content/shared/elements.json",
]);

/** Names in a language, falling back to English (§12.2). */
export async function loadNames(locale: string): Promise<{ names: ElementNames; fallback: boolean }> {
  const path = (l: string) => `../../../content/${l}/elements.json`;
  const fallback = !packs[path(locale)];
  const mod = await packs[path(fallback ? "en" : locale)]!();
  const names: ElementNames = {};
  for (const [k, v] of Object.entries(mod.default)) if (typeof v === "object") names[k] = v;
  return { names, fallback };
}

/** Case-insensitive and trimmed; nothing else is forgiven (spelling is the lesson). */
export const normalise = (s: string): string => s.trim().toLocaleLowerCase().normalize("NFC");

export function matches(typed: string, entry: ElementName): boolean {
  const v = normalise(typed);
  return [entry.name, ...(entry.variants ?? [])].some((n) => normalise(n) === v);
}

/** Could `typed` still become a right answer? (Lets the field stay calm while typing.) */
export const isPrefix = (typed: string, entry: ElementName): boolean =>
  [entry.name, ...(entry.variants ?? [])].some((n) => normalise(n).startsWith(normalise(typed)));

/**
 * Does the symbol follow the name: its first letter, then its others in
 * order (Mg in magnesium)? If not (Fe in jern), its origin is worth a tip.
 */
export function follows(symbol: string, name: string): boolean {
  const s = symbol.toLocaleLowerCase(),
    n = name.toLocaleLowerCase();
  if (n[0] !== s[0]) return false;
  let i = 1;
  for (const c of n.slice(1)) if (c === s[i]) i++;
  return i >= s.length;
}

export const pool = (difficulty: number): Element[] => ELEMENTS.filter((e) => e.level <= difficulty);

/**
 * Twelve symbols from the pool. About half come from the lowest Leitner boxes
 * (unseen counts as box 1), the rest at random. No repeats.
 */
export function pickRound(difficulty: number, rng: Rng, leitner: Record<string, number>): Element[] {
  const all = shuffle(rng, pool(difficulty));
  const byBox = [...all].sort((a, b) => (leitner[a.symbol] ?? 1) - (leitner[b.symbol] ?? 1));
  const n = Math.min(ROUND_SIZE, all.length);
  const chosen = new Set(byBox.slice(0, Math.floor(n / 2)));
  for (const e of all) if (chosen.size < n) chosen.add(e);
  return shuffle(rng, [...chosen]);
}

/** Right moves a card up one box (max 5); wrong sends it back to 1. */
export const nextBox = (box: number | undefined, right: boolean): number =>
  right ? Math.min(5, (box ?? 1) + 1) : 1;
