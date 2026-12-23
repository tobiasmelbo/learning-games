import { formatPercent, formatSeconds, t } from "../../i18n";
import { mulberry32 } from "../../loot/rng";
import type { SkillStat } from "../../storage/schema";
import { KINDS, weakness } from "./generators";

/** From this weakness score up a skill is worth practising (error rate + slowness, generators.ts). */
export const WEAK_FROM = 0.3;

/** The level each skill tag belongs to: "mul.tables" → 2. */
export const TAG_LEVEL: Record<string, number> = Object.fromEntries(
  Object.entries(KINDS).flatMap(([d, kinds]) => kinds.map(([g]) => [g(mulberry32(1)).tag, Number(d)])),
);

/** The weakest skills, at most three (DESIGN.md §8.7). */
export function weakSpots(mastery: Record<string, SkillStat>): { tag: string; stat: SkillStat }[] {
  return Object.entries(mastery)
    .filter(([tag, s]) => tag in TAG_LEVEL && weakness(s) >= WEAK_FROM)
    .sort((a, b) => weakness(b[1]) - weakness(a[1]))
    .slice(0, 3)
    .map(([tag, stat]) => ({ tag, stat }));
}

/** "Practise more": the maths skills a player finds hardest over all rounds. */
export function WeakSpots({ mastery }: { mastery: Record<string, SkillStat> }) {
  const weak = weakSpots(mastery);
  const played = Object.values(mastery).some((s) => s.seen >= 3);
  if (!weak.length)
    return <p class="muted">{t(played ? "games.maths.weakNone" : "games.maths.weakEmpty")}</p>;
  return (
    <div class="stack">
      <ul class="weak-spots">
        {weak.map(({ tag, stat }) => (
          <li key={tag}>
            <b>{t(`games.maths.tags.${tag}`)}</b>{" "}
            <span class="muted">({t("game.difficulty", { d: TAG_LEVEL[tag]! })})</span>
            <span class="muted">
              {t("games.maths.weakStat", {
                pct: formatPercent(stat.wrong / stat.seen),
                s: formatSeconds(stat.avgMs),
              })}
            </span>
          </li>
        ))}
      </ul>
      <p class="muted" style={{ fontSize: "var(--fs-s)", margin: 0 }}>
        {t("games.maths.weakHelp")}
      </p>
    </div>
  );
}
