import { itemById, items } from "../../catalog";
import { RARITIES } from "../../catalog/schema";
import { formatNumber, formatPercent, formatSeconds, t } from "../../i18n";
import { GAMES } from "../../storage/schema";
import { RANKING } from "../../games/shared/progress";
import { gameById } from "../../games/registry";
import { RarityTag, itemName } from "../../ui/components";
import { useSave } from "../state";

export function Stats() {
  const save = useSave();
  const totalBoxes = GAMES.reduce(
    (n, g) => n + Object.values(save.games[g].stats.boxesByTier).reduce((a, b) => a + b, 0),
    0,
  );
  const rarest = Object.keys(save.discovered)
    .map((id) => itemById.get(id))
    .filter((i) => !!i)
    .sort((a, b) => RARITIES.indexOf(b!.rarity) - RARITIES.indexOf(a!.rarity))[0];
  return (
    <div class="page stack">
      <div class="panel row">
        <span>{t("stats.boxes", { count: totalBoxes })}</span>
        <span>
          · {t("stats.discovered", { n: Object.keys(save.discovered).length, total: items.length })}
        </span>
        <span>
          · {t("stats.daily", { days: save.daily.stats.daysPlayed, solved: save.daily.stats.puzzlesSolved })}
        </span>
        {rarest && (
          <span>
            · {t("stats.rarest")} <b>{itemName(rarest.id)}</b> <RarityTag rarity={rarest.rarity} />
          </span>
        )}
      </div>
      <div class="grid-cards" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}>
        {GAMES.map((id) => {
          const g = save.games[id];
          const s = g.stats;
          return (
            <div key={id} class="panel stack">
              <h2 style={{ color: `var(--g-${id})` }}>{t(`games.${id}.title`)}</h2>
              <table class="odds">
                <tbody>
                  <tr>
                    <td>{t("stats.played")}</td>
                    <td class="num">{formatNumber(s.played)}</td>
                  </tr>
                  <tr>
                    <td>{t("stats.cleared")}</td>
                    <td class="num">
                      {formatNumber(s.cleared)} ({s.played ? formatPercent(s.cleared / s.played) : "–"})
                    </td>
                  </tr>
                  <tr>
                    <td>{t("stats.time")}</td>
                    <td class="num">
                      {t("stats.minutes", { m: formatNumber(Math.round(s.playTimeMs / 60000)) })}
                    </td>
                  </tr>
                  <tr>
                    <td>{t("stats.boxesByTier")}</td>
                    <td class="num">
                      {Object.entries(s.boxesByTier)
                        .map(([k, v]) => `${k.split(".")[1]?.toUpperCase()} ×${v}`)
                        .join(", ") || "–"}
                    </td>
                  </tr>
                  <tr>
                    <td>{t("stats.rarities")}</td>
                    <td class="num">
                      {RARITIES.filter((r) => s.dropsByRarity[r])
                        .map((r) => `${t(`rarity.${r}`)} ×${s.dropsByRarity[r]}`)
                        .join(", ") || "–"}
                    </td>
                  </tr>
                  {Object.entries(g.best).map(([d, b]) => (
                    <tr key={d}>
                      <td>{t("stats.best", { d })}</td>
                      <td class="num">
                        {b.timeMs !== undefined && RANKING[id] === "time"
                          ? t("results.seconds", { s: formatSeconds(b.timeMs) })
                          : (gameById(id)?.formatScore?.(b.score) ?? formatNumber(b.score))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </div>
  );
}
