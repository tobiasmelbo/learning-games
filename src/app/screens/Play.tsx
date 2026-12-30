import { useEffect } from "preact/hooks";
import { SUBJECTS, gamesIn, type GameDef } from "../../games/registry";
import { t } from "../../i18n";
import { go } from "../router";
import { useSave } from "../state";
import { DailyGoals } from "../../games/daily/DailyGoals";
import { GUESSES, localDate } from "../../games/daily/logic";
import { ensureDay } from "../../games/daily/progress";
import { updateSave } from "../../storage/save";
import "../../games/daily/daily.css";

const GLYPH: Record<string, string> = {
  maths: "+−",
  elements: "He",
  typing: "Aa",
  target: "24",
  magic: "15",
  griblo: "{ }",
  units: "km",
  advmath: "π",
  astronomy: "☾",
  binary: "01",
  cloze: "a_c",
  graphs: "f(x)",
};

/** Game picker: the games by subject, one big tile each; 1–9 jump straight in, in screen order. */
export function Play() {
  useSave(); // redraw when the save changes
  const playable = SUBJECTS.flatMap((s) => gamesIn(s.id).map((g) => g.id));

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "d" || e.key === "D") return go("#/daily");
      const id = playable[Number(e.key) - 1];
      if (id) go(`#/play/${id}`);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  return (
    <div class="stack">
      <p class="muted" style={{ margin: 0, textAlign: "center" }}>
        {t("play.intro")}
      </p>
      <DailyCard />
      {SUBJECTS.map((subject) => (
        <section key={subject.id} class={`subject subject-${subject.id}`}>
          <h2 class="subject-head">
            <span class="subject-icon" aria-hidden="true">
              {subject.icon}
            </span>
            {t(`subjects.${subject.id}.name`)}
            <span class="subject-blurb">{t(`subjects.${subject.id}.blurb`)}</span>
          </h2>
          <div class="game-tiles">
            {gamesIn(subject.id).map((def) => (
              <GameTile key={def.id} def={def} n={playable.indexOf(def.id)} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function GameTile({ def, n }: { def: GameDef; n: number }) {
  const save = useSave();
  const id = def.id;
  const g = save.games[id];
  return (
    <button
      class="game-tile"
      // --i: tiles pop in one after the other as the window opens.
      style={{ "--g": `var(--g-${id})`, "--i": String(n) } as Record<string, string>}
      onClick={() => go(`#/play/${id}`)}
    >
      <span class="game-glyph" aria-hidden="true">
        {GLYPH[id]}
      </span>
      <h2>{t(`games.${id}.title`)}</h2>
      <p>{t(`games.${id}.blurb`)}</p>
      <div
        class="pips"
        title={t("play.progress", {
          d: g.unlocked,
          total: def.difficulties,
          cleared: g.stats.cleared,
        })}
      >
        {Array.from({ length: def.difficulties }, (_, i) => (
          <span
            key={i}
            class={`pip ${g.firstClears.includes(i + 1) ? "done" : i < g.unlocked ? "open" : ""}`}
          />
        ))}
      </div>
      {n >= 0 && n < 9 && <span class="key">{n + 1}</span>}
    </button>
  );
}

/** The daily word and today's goals, above the games (§8.6). D opens it. */
function DailyCard() {
  const save = useSave();
  const date = localDate();
  useEffect(() => {
    if (save.daily.date !== date) updateSave((s) => ensureDay(s, date));
  }, [date]);
  const today = save.daily.date === date;
  const p = today ? save.daily.puzzle : { guesses: [], solved: false };
  const status = p.solved
    ? t("daily.cardSolved", { n: p.guesses.length })
    : p.guesses.length >= GUESSES
      ? t("daily.cardMissed")
      : p.guesses.length
        ? t("daily.cardGoing", { n: GUESSES - p.guesses.length })
        : t("daily.cardNew");
  return (
    <div class="stack" style={{ gap: "8px" }}>
      <button class="daily-card" onClick={() => go("#/daily")}>
        <span class="daily-glyph" aria-hidden="true">
          ?<span style={{ opacity: 0.6 }}>?</span>
        </span>
        <span>
          <h2>{t("daily.title")}</h2>
          <p>{status}</p>
        </span>
        <span class="key">D</span>
      </button>
      <DailyGoals compact />
    </div>
  );
}
