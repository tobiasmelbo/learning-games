import { items } from "../../catalog";
import { RARITIES, type DropTable } from "../../catalog/schema";
import { formatPercent, t } from "../../i18n";
import { itemOdds, poolOf, rarityOdds } from "../../loot/odds";
import { RarityTag, itemName } from "../../ui/components";

/** Odds for one tier: per rarity, and per item on demand (§7.7: one click away). */
export function OddsTable({
  table,
  tierId,
  pityCount,
}: {
  table: DropTable;
  tierId: string;
  pityCount: number;
}) {
  const pool = poolOf(table, items);
  const odds = rarityOdds(table, tierId, pool);
  const perItem = itemOdds(table, tierId, items);
  const tier = table.tiers.find((x) => x.id === tierId)!;
  const canPity =
    table.pity &&
    RARITIES.indexOf(table.pity.rarity) <=
      Math.max(...Object.keys(tier.weights).map((r) => RARITIES.indexOf(r as never)));
  const left = table.pity ? table.pity.after - pityCount : 0;
  return (
    <div class="stack">
      <table class="odds">
        <tbody>
          {RARITIES.filter((r) => odds[r]).map((r) => (
            <tr key={r}>
              <td>
                <RarityTag rarity={r} />
              </td>
              <td class="muted">{t("odds.items", { count: pool.filter((i) => i.rarity === r).length })}</td>
              <td class="num">{formatPercent(odds[r]!)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {table.pity && canPity && (
        <p class="muted" style={{ margin: 0 }}>
          {t("loot.pityHint", { count: Math.max(1, left), rarity: t(`rarity.${table.pity.rarity}`) })}
        </p>
      )}
      <details>
        <summary>{t("odds.allItems")}</summary>
        <table class="odds">
          <tbody>
            {[...perItem.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([id, p]) => (
                <tr key={id}>
                  <td>{itemName(id)}</td>
                  <td class="num">{formatPercent(p)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
