import { RARITIES, rarityRank, type DropTable, type Item, type Rarity } from "../catalog/schema";
import { pityActive, poolOf, rarityOdds, tierOf, type RollOptions } from "./odds";
import { pick, randInt, type Rng } from "./rng";

export interface Drop {
  item: string;
  qty: number;
  rarity: Rarity;
  /** The bad-luck guarantee decided this drop. */
  pity: boolean;
}

/** Rolls one drop. Returns null only if the table can drop nothing. */
export function rollDrop(
  table: DropTable,
  tierId: string,
  items: readonly Item[],
  rng: Rng,
  opts: RollOptions = {},
): Drop | null {
  const pool = poolOf(table, items);
  const odds = rarityOdds(table, tierId, pool, opts);
  let x = rng.next();
  let rarity: Rarity | undefined;
  for (const r of RARITIES) {
    const p = odds[r];
    if (!p) continue;
    rarity = r;
    if (x < p) break;
    x -= p;
  }
  if (!rarity) return null;
  const item = pick(
    rng,
    pool.filter((i) => i.rarity === rarity),
  );
  return {
    item: item.id,
    qty: randInt(rng, item.stack[0], item.stack[1]),
    rarity,
    pity: pityActive(table, tierOf(table, tierId), pool, opts),
  };
}

/** New pity count for a tier after a drop. */
export function nextPityCount(table: DropTable, prev: number, drop: Drop | null): number {
  if (!table.pity || !drop) return prev;
  return rarityRank(drop.rarity) >= rarityRank(table.pity.rarity) ? 0 : prev + 1;
}

export { tierOf };
