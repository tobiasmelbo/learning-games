import { useEffect } from "preact/hooks";
import { GAMES } from "../../games/registry";
import { t } from "../../i18n";
import { GAMES as ALL } from "../../storage/schema";
import { go } from "../router";
import { useSave } from "../state";
import { DailyGoals } from "../../games/daily/DailyGoals";
import { GUESSES, localDate } from "../../games/daily/logic";
import { ensureDay } from "../../games/daily/progress";
import { updateSave } from "../../storage/save";
import "../../games/daily/daily.css";

const GLYPH: Record<string, string> = { maths: "+−", elements: "He", typing: "Aa", target: "24" };

/** Game picker: one big tile per game; 1–4 jump straight in. */
export function Play() {
  const save = useSave();
  const playable = ALL.filter((id) => GAMES.some((g) => g.id === id));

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
      <div class="game-tiles">
        {ALL.map((id, i) => {
          const def = GAMES.find((g) => g.id === id);
          const g = save.games[id];
          const n = playable.indexOf(id);
          return (
            <button
              key={id}
              class="game-tile"
              // --i: tiles pop in one after the other as the window opens.
              style={{ "--g": `var(--g-${id})`, "--i": String(i) } as Record<string, string>}
              disabled={!def}
              onClick={() => go(`#/play/${id}`)}
            >
              <span class="game-glyph" aria-hidden="true">
                {GLYPH[id]}
              </span>
              <h2>{t(`games.${id}.title`)}</h2>
              <p>{t(`games.${id}.blurb`)}</p>
              {def ? (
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
              ) : (
                <p>{t("play.soon")}</p>
              )}
              {n >= 0 && <span class="key">{n + 1}</span>}
            </button>
          );
        })}
      </div>
    </div>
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
