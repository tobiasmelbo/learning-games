// The box meter (DESIGN.md §8.4): while typing, a bar of points (at the
// current pace) with a mark for each box tier, the box you're on track for,
// and how far the next one is. Grey when accuracy is under the line to clear,
// so there's no box at all.

import { formatPercent, t } from "../../i18n";
import type { DropTable } from "../../catalog/schema";
import { TIER_COLOURS } from "../../ui/tiers";
import { meter } from "./logic";

const label = (tier: number) => `T${tier + 1}`;

export function BoxMeter({
  table,
  points,
  clears,
  need,
}: {
  table: DropTable;
  points: number;
  clears: boolean;
  /** Accuracy needed to clear. */
  need: number;
}) {
  const m = meter(table, points, clears);
  const colour = m.tier >= 0 ? TIER_COLOURS[Math.min(m.tier, TIER_COLOURS.length - 1)]! : "var(--muted)";
  return (
    <div class={`boxmeter ${m.tier < 0 ? "locked" : ""}`} aria-live="off">
      <div class="boxmeter-bar">
        <div class="boxmeter-fill" style={{ width: `${m.fill * 100}%`, background: colour }} />
        {m.marks.map((x, i) =>
          i === 0 ? null : (
            <span
              key={i}
              class={`boxmeter-mark ${m.tier >= i ? "reached" : ""}`}
              style={{ left: `${x * 100}%`, "--tier": TIER_COLOURS[i] }}
            >
              {label(i)}
            </span>
          ),
        )}
      </div>
      <div class="boxmeter-text">
        {m.tier < 0 ? (
          t("games.typing.meter.needAccuracy", { pct: formatPercent(need) })
        ) : (
          <>
            <b style={{ color: colour }}>{t("games.typing.meter.box", { tier: label(m.tier) })}</b>
            {" · "}
            {m.next
              ? t("games.typing.meter.next", { count: m.next.missing, tier: label(m.next.tier) })
              : t("games.typing.meter.top")}
          </>
        )}
      </div>
    </div>
  );
}
