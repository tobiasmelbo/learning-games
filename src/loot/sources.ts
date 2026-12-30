import type { DropTable, Item } from "../catalog/schema";
import { itemOdds } from "./odds";

export interface Source {
  game: string;
  tierId: string;
  chance: number;
}

/** Where an item can drop, with base chances (no bonuses, no pity). */
export function sourcesOf(
  itemId: string,
  tables: Readonly<Record<string, DropTable>>,
  items: readonly Item[],
): Source[] {
  const out: Source[] = [];
  for (const table of Object.values(tables))
    for (const tier of table.tiers) {
      const p = itemOdds(table, tier.id, items).get(itemId);
      if (p) out.push({ game: table.game, tierId: tier.id, chance: p });
    }
  return out;
}
