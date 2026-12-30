import { lazy, Suspense } from "preact/compat";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { sfx } from "../../audio/sfx";
import { dropTables, items } from "../../catalog";
import { loadTopics } from "../../content/knowledge";
import { t } from "../../i18n";
import { defaultRng } from "../../loot/rng";
import { getSave, updateSave } from "../../storage/save";
import { useSave } from "../../app/state";
import { devEnabled } from "../../app/dev";
import { go } from "../../app/router";
import type { PendingBox } from "../../storage/schema";
import {
  GUESSES,
  dailyWords,
  letterStates,
  localDate,
  scoreGuess,
  shareGrid,
  wordForDate,
  type DailyWord,
  type Mark,
} from "./logic";
import { applyGuess, ensureDay } from "./progress";
import { DailyGoals } from "./DailyGoals";
import "./daily.css";

const BoxOpening = lazy(() =>
  import("../../app/screens/BoxOpening").then((m) => ({ default: m.BoxOpening })),
);

const ROWS: Record<string, string[]> = {
  en: ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
  nb: ["qwertyuiopå", "asdfghjkløæ", "zxcvbnm"],
};

/** Daily word: guess the knowledge-base word of the day in 6 tries (DESIGN.md §8.6). */
export function DailyScreen() {
  const save = useSave();
  const date = localDate();
  const today = save.daily.date === date ? save.daily.puzzle : null;
  // Once guessing has started, the word stays in the language it was picked in.
  const locale = (today?.guesses.length && today.locale) || save.settings.locale;
  const [word, setWord] = useState<DailyWord | null | undefined>(undefined);
  const [typed, setTypedState] = useState("");
  // The key handler reads this, not `typed`: fast typing can beat a re-render.
  const typedRef = useRef("");
  const setTyped = (v: string) => {
    typedRef.current = v;
    setTypedState(v);
  };
  const [shake, setShake] = useState(false);
  const [drops, setDrops] = useState<PendingBox[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    void loadTopics(locale).then(({ topics }) => {
      if (!live) return;
      const w = wordForDate(dailyWords(topics), date);
      setWord(w);
      // For the screenshot harness (scripts/shots.mjs).
      if (devEnabled()) Object.assign(window, { __daily: w });
    });
    updateSave((s) => ensureDay(s, date));
    return () => {
      live = false;
    };
  }, [locale, date]);

  const p = today ?? { guesses: [], solved: false };
  const answer = word?.word ?? "";
  const over = p.solved || p.guesses.length >= GUESSES;
  const states = useMemo(() => letterStates(p.guesses, answer), [p.guesses, answer]);
  const rows = ROWS[locale] ?? ROWS.en!;
  const alphabet = new Set(rows.join(""));

  const submit = () => {
    if (!word || over) return;
    const guess = typedRef.current;
    if ([...guess].length !== [...answer].length) {
      setShake(true);
      setTimeout(() => setShake(false), 400);
      return;
    }
    let got: PendingBox[] = [];
    updateSave((s) => {
      got = applyGuess(s, date, guess, answer, dropTables.daily!, items, defaultRng()).drops;
      s.daily.puzzle.locale ??= locale;
    });
    setTyped("");
    const now = getSave().daily.puzzle;
    if (now.solved) sfx.win();
    else if (now.guesses.length >= GUESSES) sfx.lose();
    else sfx.tick();
    if (got.length) setTimeout(() => setDrops(got), 900);
  };
  const key = (k: string) => {
    if (over || !word) return;
    sfx.tap();
    if (k === "enter") submit();
    else if (k === "back") setTyped([...typedRef.current].slice(0, -1).join(""));
    else if ([...typedRef.current].length < [...answer].length) setTyped(typedRef.current + k);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || drops.length) return;
      const c = e.key.toLocaleLowerCase();
      if (e.key === "Enter" || e.key === "Backspace") {
        e.preventDefault();
        key(e.key === "Enter" ? "enter" : "back");
      } else if (c.length === 1 && alphabet.has(c)) key(c);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  if (drops.length)
    return (
      <Suspense fallback={null}>
        <BoxOpening drops={drops} single onDone={() => setDrops([])} onAgain={() => setDrops([])} />
      </Suspense>
    );
  if (word === undefined) return <p class="muted">{t("common.loading")}</p>;
  if (word === null) return <p>{t("daily.noWords")}</p>;

  const len = [...answer].length;
  // When the puzzle is over, only the rows that were used.
  const board = Array.from({ length: over ? p.guesses.length : GUESSES }, (_, r) => {
    const g = p.guesses[r];
    const letters = g ? [...g] : r === p.guesses.length ? [...typed] : [];
    const marks: (Mark | null)[] = g ? scoreGuess(g, answer) : [];
    return { letters, marks, current: !g && r === p.guesses.length };
  });

  return (
    <div class="daily stack">
      <p class="daily-hint">{t("daily.hint", { subject: t(`daily.subjects.${word.subject}`), n: len })}</p>
      <div
        class="daily-board"
        style={{ "--len": len } as Record<string, string | number>}
        aria-label={t("daily.board")}
      >
        {board.map((row, r) => (
          <div key={r} class={`daily-row ${row.current && shake ? "shake" : ""}`}>
            {Array.from({ length: len }, (_, i) => (
              <span
                key={i}
                class={`daily-cell ${row.marks[i] ?? (row.letters[i] ? "typed" : "")}`}
                style={{ "--i": i } as Record<string, number>}
              >
                {row.letters[i]?.toLocaleUpperCase() ?? ""}
              </span>
            ))}
          </div>
        ))}
      </div>

      {over ? (
        <div class="panel daily-end stack">
          <h2>{p.solved ? t("daily.solved", { n: p.guesses.length }) : t("daily.missed")}</h2>
          <p>
            <b>{word.display}</b>: {word.explanation}
          </p>
          {word.paragraph && <blockquote class="daily-quote">{word.paragraph}</blockquote>}
          <div class="row" style={{ justifyContent: "center" }}>
            <button
              class="btn"
              onClick={() => {
                void navigator.clipboard?.writeText(
                  shareGrid(p.guesses, answer, `${t("daily.title")} ${date}`),
                );
                setCopied(true);
              }}
            >
              {copied ? t("daily.copied") : t("daily.share")}
            </button>
            <button class="btn primary" onClick={() => go("#/play")}>
              {t("daily.toGames")}
            </button>
          </div>
          <p class="muted">{t("daily.tomorrow")}</p>
        </div>
      ) : (
        <div class="daily-keys" role="group" aria-label={t("daily.keyboard")}>
          {rows.map((row, i) => (
            <div key={i} class="daily-keyrow">
              {i === rows.length - 1 && (
                <button class="daily-key wide" onClick={() => key("enter")}>
                  {t("daily.enter")}
                </button>
              )}
              {[...row].map((c) => (
                <button key={c} class={`daily-key ${states.get(c) ?? ""}`} onClick={() => key(c)}>
                  {c.toLocaleUpperCase()}
                </button>
              ))}
              {i === rows.length - 1 && (
                <button class="daily-key wide" onClick={() => key("back")} aria-label={t("daily.back")}>
                  ⌫
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <DailyGoals />
    </div>
  );
}
