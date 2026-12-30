import { formatPercent, t } from "../../i18n";
import { weakRate, type Weak } from "./quiz";

/**
 * "Practise more" for a quiz game (DECISIONS.md 142): the kinds of question
 * missed most, each with its last miss, weakest first. At most three.
 */
export function QuizWeak({ weak }: { weak: Record<string, Weak> }) {
  const seen = Object.values(weak).filter((w) => w.seen >= 2);
  if (!seen.length) return <p class="muted">{t("quiz.weakEmpty")}</p>;
  const worst = seen
    .filter((w) => weakRate(w) >= 0.25 && w.last)
    .sort((a, b) => weakRate(b) - weakRate(a))
    .slice(0, 3);
  if (!worst.length) return <p class="muted">{t("quiz.weakNone")}</p>;
  return (
    <div class="stack">
      <p class="muted" style={{ margin: 0 }}>
        {t("quiz.weakHelp")}
      </p>
      <ul class="quiz-weak">
        {worst.map((w) => (
          <li key={w.last}>
            <span>{w.last}</span>{" "}
            <span class="muted">{t("quiz.weakStat", { pct: formatPercent(w.wrong / w.seen) })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
