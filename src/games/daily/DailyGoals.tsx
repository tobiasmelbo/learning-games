import { useSave } from "../../app/state";
import { formatNumber, t } from "../../i18n";
import { goalById, goalTarget, localDate, type Goal } from "./logic";

function label(g: Goal): string {
  switch (g.kind) {
    case "clear":
      return t("daily.goals.clear", { n: g.target, game: t(`games.${g.game}.title`) });
    case "any":
      return t("daily.goals.any", { n: g.target });
    case "wpm":
      return t("daily.goals.wpm", { n: g.target });
    case "perfect":
      return t("daily.goals.perfect", { game: t(`games.${g.game}.title`) });
  }
}

/** Today's goals with progress (DESIGN.md §8.6). */
export function DailyGoals({ compact = false }: { compact?: boolean }) {
  const save = useSave();
  const date = localDate();
  const goals = save.daily.date === date ? save.daily.goals : [];
  if (!goals.length) return compact ? null : <p class="muted">{t("daily.goals.none")}</p>;
  return (
    <div class={`daily-goals ${compact ? "compact" : ""}`}>
      {!compact && <h3>{t("daily.goals.title")}</h3>}
      <ul>
        {goals.map((s) => {
          const g = goalById(date, s.id);
          if (!g) return null;
          const target = goalTarget(g);
          return (
            <li key={s.id} class={s.done ? "done" : ""}>
              <span class="goal-label">{label(g)}</span>
              <span class="goal-bar" aria-hidden="true">
                <span style={{ width: `${Math.min(100, (s.progress / target) * 100)}%` }} />
              </span>
              <span class="goal-num">
                {s.done ? "✓" : `${formatNumber(Math.min(s.progress, target))}/${formatNumber(target)}`}
              </span>
            </li>
          );
        })}
      </ul>
      {!compact && <p class="muted">{t("daily.goals.reward")}</p>}
    </div>
  );
}
