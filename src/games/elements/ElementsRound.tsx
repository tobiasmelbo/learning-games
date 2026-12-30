import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { devExpose } from "../../app/dev";
import { sfx } from "../../audio/sfx";
import { formatSeconds, getLocale, t } from "../../i18n";
import { defaultRng } from "../../loot/rng";
import { getSave, updateSave } from "../../storage/save";
import type { RoundProps } from "../registry";
import { isTouch } from "../../ui/touch";
import { TimerBar } from "../shared/TimerBar";
import { useTimer } from "../shared/useTimer";
import {
  CLEAR_AT,
  ROUND_SIZE,
  follows,
  TIME_LIMIT_MS,
  isPrefix,
  loadNames,
  matches,
  nextBox,
  pickRound,
  type Element,
  type ElementNames,
} from "./logic";

/** Where the symbol comes from, when it doesn't follow the name (DESIGN.md §8.7): "Fe comes from Latin ferrum." */
function originTip(el: Element, name: string): string | undefined {
  if (!el.origin || follows(el.symbol, name)) return undefined;
  return t("games.elements.origin", {
    symbol: el.symbol,
    lang: t(`games.elements.lang.${el.origin.lang}`),
    word: el.origin.word,
  });
}

export function ElementsRound(props: RoundProps) {
  const [names, setNames] = useState<{ names: ElementNames; fallback: boolean } | null>(null);
  useEffect(() => void loadNames(getLocale()).then(setNames), []);
  if (!names) return <div class="muted">{t("common.loading")}</div>;
  return <Round {...props} names={names.names} fallback={names.fallback} />;
}

function Round({
  difficulty,
  onFinish,
  names,
  fallback,
}: RoundProps & { names: ElementNames; fallback: boolean }) {
  const tasks = useMemo(
    () => pickRound(difficulty, defaultRng(), getSave().games.elements.leitner),
    [difficulty],
  );
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState("");
  const [showing, setShowing] = useState<string | null>(null); // the correct name after a miss
  const results = useRef<boolean[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const ended = useRef(false);

  const finish = (durationMs: number) => {
    if (ended.current) return;
    ended.current = true;
    const right = results.current.filter(Boolean).length;
    updateSave((s) => {
      results.current.forEach((ok, k) => {
        const sym = tasks[k]!.symbol;
        s.games.elements.leitner[sym] = nextBox(s.games.elements.leitner[sym], ok);
      });
    });
    const cleared = right >= CLEAR_AT && durationMs < TIME_LIMIT_MS;
    onFinish({
      cleared,
      accuracy: right / ROUND_SIZE,
      // Correct answers first, then time as the tiebreaker (§8.3).
      score: right * 1000 + Math.max(0, Math.round((TIME_LIMIT_MS - durationMs) / 100)),
      durationMs,
      flawless: right === ROUND_SIZE,
      details: [
        { label: t("games.elements.correct"), value: `${right} / ${ROUND_SIZE}` },
        { label: t("results.time"), value: t("results.seconds", { s: formatSeconds(durationMs) }) },
      ],
      review: tasks.map((e, k) => ({
        prompt: e.symbol,
        answer: names[e.symbol]?.name ?? "?",
        ok: results.current[k] === true,
      })),
      // The ones missed, at most three, with where an odd symbol comes from.
      practice: tasks
        .filter((_, k) => results.current[k] === false)
        .slice(0, 3)
        .map((e) => {
          const name = names[e.symbol]?.name ?? "?";
          return { text: `${e.symbol} = ${name}`, how: originTip(e, name) };
        }),
    });
  };

  const timer = useTimer(TIME_LIMIT_MS, () => finish(TIME_LIMIT_MS));
  useEffect(() => input.current?.focus(), [i, showing]);

  const advance = (ok: boolean) => {
    if (ok) sfx.correct();
    results.current.push(ok);
    setTyped("");
    if (i + 1 >= tasks.length) finish(timer.stop());
    else setI(i + 1);
  };

  const entry = names[tasks[i]!.symbol]!;
  devExpose({ __answer: entry.name, __step: i });
  const onInput = (v: string) => {
    if (showing) return;
    if (matches(v, entry)) return advance(true);
    setTyped(v);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || showing) return;
    e.preventDefault();
    skip();
  };
  const skip = () => {
    if (showing) return;
    // Enter (or "Show the answer" on a touch screen) on a wrong or unfinished answer: show the name ~1 s, count it wrong (§8.3).
    sfx.wrong();
    setShowing(entry.name);
    setTimeout(() => {
      setShowing(null);
      advance(false);
    }, 1100);
  };
  const off = typed && !isPrefix(typed, entry);
  const el = tasks[i]!;

  return (
    <div class="run-card">
      <TimerBar remaining={timer.remaining} limit={TIME_LIMIT_MS} />
      <div class="dots">
        {tasks.map((_, k) => (
          <span
            key={k}
            class={`dot ${k < i ? (results.current[k] ? "done" : "miss") : k === i ? "now" : ""}`}
          />
        ))}
      </div>
      <div class="element-tile" aria-live="polite">
        <span class="element-number">{el.number}</span>
        <span class="element-symbol">{el.symbol}</span>
      </div>
      {showing ? (
        <div class="answer-shown">
          {showing}
          {originTip(el, showing) && <small class="answer-origin">{originTip(el, showing)}</small>}
        </div>
      ) : (
        <input
          ref={input}
          class={`answer wide ${off ? "off" : ""}`}
          autoComplete="off"
          autoCapitalize="off"
          spellcheck={false}
          aria-label={t("games.elements.answer")}
          value={typed}
          onInput={(e) => onInput((e.target as HTMLInputElement).value)}
          onKeyDown={onKey}
        />
      )}
      {!showing && isTouch() && (
        <button class="btn small quiz-giveup" onClick={skip}>
          {t("quiz.giveUp")}
        </button>
      )}
      <p class="muted" style={{ fontSize: "var(--fs-s)" }}>
        {t("games.elements.enterHint")} {fallback && t("games.elements.fallback")}
      </p>
    </div>
  );
}
