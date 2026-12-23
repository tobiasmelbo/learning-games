// Odds for a drop (DESIGN.md §7). roll.ts uses exactly these numbers, so what
// the UI shows is what the roll does.

import { RARITIES, rarityRank, type DropTable, type Item, type Rarity, type Tier } from "../catalog/schema";

export const BONUS = { personalBest: 1.5, flawless: 1.25 } as const;

export interface RollOptions {
  personalBest?: boolean;
  flawless?: boolean;
  /** Clears of this tier since its last drop of pity rarity or better. */
  pityCount?: number;
}

/** Items that can drop from a table: its families plus `include`, never retired ones. */
export function poolOf(table: DropTable, items: readonly Item[]): Item[] {
  const fams = new Set(table.families);
  const inc = new Set(table.include);
  return items.filter((i) => !i.retired && (fams.has(i.family) || inc.has(i.id)));
}

export function tierOf(table: DropTable, tierId: string): Tier {
  const t = table.tiers.find((x) => x.id === tierId);
  if (!t) throw new Error(`Unknown tier ${tierId}`);
  return t;
}

/** Does this roll get the bad-luck guarantee? */
export function pityActive(table: DropTable, tier: Tier, pool: readonly Item[], opts: RollOptions): boolean {
  const p = table.pity;
  if (!p) return false;
  const canRoll = RARITIES.some(
    (r) =>
      rarityRank(r) >= rarityRank(p.rarity) && (tier.weights[r] ?? 0) > 0 && pool.some((i) => i.rarity === r),
  );
  return canRoll && (opts.pityCount ?? 0) + 1 >= p.after;
}

/** Probability per rarity after bonuses, pity and skipping empty rarities. Sums to 1. */
export function rarityOdds(
  table: DropTable,
  tierId: string,
  pool: readonly Item[],
  opts: RollOptions = {},
): Partial<Record<Rarity, number>> {
  const tier = tierOf(table, tierId);
  const mult = (opts.personalBest ? BONUS.personalBest : 1) * (opts.flawless ? BONUS.flawless : 1);
  const pity = pityActive(table, tier, pool, opts);
  const w: Partial<Record<Rarity, number>> = {};
  let total = 0;
  for (const r of RARITIES) {
    let v = tier.weights[r] ?? 0;
    if (r !== "common") v *= mult;
    if (pity && rarityRank(r) < rarityRank(table.pity!.rarity)) v = 0;
    if (!pool.some((i) => i.rarity === r)) v = 0;
    if (v > 0) {
      w[r] = v;
      total += v;
    }
  }
  if (total === 0) return {};
  for (const r of Object.keys(w) as Rarity[]) w[r] = w[r]! / total;
  return w;
}

/** Chance of each item: rarity chance ÷ items of that rarity in the pool. */
export function itemOdds(
  table: DropTable,
  tierId: string,
  items: readonly Item[],
  opts: RollOptions = {},
): Map<string, number> {
  const pool = poolOf(table, items);
  const odds = rarityOdds(table, tierId, pool, opts);
  const out = new Map<string, number>();
  for (const i of pool) {
    const p = odds[i.rarity];
    if (p) out.set(i.id, p / pool.filter((x) => x.rarity === i.rarity).length);
  }
  return out;
}
