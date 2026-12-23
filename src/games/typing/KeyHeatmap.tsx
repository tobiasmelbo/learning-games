import { formatPercent, getLocale, t } from "../../i18n";
import type { SkillStat } from "../../storage/schema";

const ROWS: Record<string, string[]> = {
  en: ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
  nb: ["qwertyuiopå", "asdfghjkløæ", "zxcvbnm"],
};

/** Keyboard coloured by error rate per letter (§8.4 mastery). */
export function KeyHeatmap({ stats }: { stats: Record<string, SkillStat> }) {
  const rows = ROWS[getLocale()] ?? ROWS.en!;
  const colour = (s?: SkillStat) => {
    if (!s || s.seen < 5) return "var(--panel-2)";
    const r = s.wrong / s.seen;
    return r < 0.03 ? "#4ade80" : r < 0.08 ? "#bef264" : r < 0.15 ? "#fcd34d" : "#fca5a5";
  };
  return (
    <div class="stack">
      <div class="keymap" role="img" aria-label={t("games.typing.heatmapLabel")}>
        {rows.map((r, i) => (
          <div key={i} style={{ marginLeft: i * 14 }}>
            {[...r].map((k) => {
              const s = stats[k];
              return (
                <span
                  key={k}
                  style={{ background: colour(s) }}
                  title={
                    s
                      ? `${k}: ${formatPercent(s.wrong / Math.max(1, s.seen))} ${t("games.typing.errors")}`
                      : k
                  }
                >
                  {k}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p class="muted" style={{ fontSize: "var(--fs-s)", margin: 0 }}>
        {t("games.typing.heatmapHelp")}
      </p>
    </div>
  );
}
