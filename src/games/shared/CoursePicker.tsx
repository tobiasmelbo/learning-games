import { t } from "../../i18n";
import { updateSave } from "../../storage/save";
import { COURSES } from "../cloze/logic";

/** Which texts a game takes (DECISIONS.md 142): all, the general ones, or one course. Kept in the save. */
export function CoursePicker({ game, course }: { game: "typing" | "cloze"; course: string }) {
  return (
    <div class="stack">
      <p class="muted" style={{ margin: 0 }}>
        {t(`courses.${game}`)}
      </p>
      <div class="course-chips" role="radiogroup" aria-label={t("courses.title")}>
        {COURSES.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={course === c}
            class={`chip ${course === c ? "on" : ""}`}
            onClick={() =>
              updateSave((s) => {
                s.games[game].course = c;
              })
            }
          >
            {t(`courses.${c}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
