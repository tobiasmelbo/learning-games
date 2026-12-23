// Box tier colours (grey, green, blue, purple, gold), shared by the box
// opening and the typing game's box meter, so the colours mean the same.

export const TIER_COLOURS = ["#8d99ae", "#3aa655", "#2f7be0", "#8a4bd6", "#e0a21a"];

/** Colour of a tier id like "typing.t3" (the daily crate is gold). */
export function tierColour(tierId: string): string {
  if (tierId === "daily.crate") return TIER_COLOURS[4]!;
  const n = Number(tierId.match(/(\d+)$/)?.[1] ?? 1);
  return TIER_COLOURS[Math.min(TIER_COLOURS.length - 1, n - 1)]!;
}
