// Bag search (§5): match item names as kids type them.

/** Lower case, accents dropped ("å" finds "a" and the other way round; æ and ø stay as they are). */
export const fold = (s: string): string => s.toLocaleLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** Does `name` match what was typed? Every word typed must be found in it, in any order. */
export function matches(name: string, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const n = fold(name);
  return words.every((w) => n.includes(w));
}
