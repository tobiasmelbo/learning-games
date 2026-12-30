import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComponentType } from "preact";
import { devExpose } from "../../app/dev";
import { sfx } from "../../audio/sfx";
import { formatSeconds, t } from "../../i18n";
import { defaultRng } from "../../loot/rng";
import type { RoundProps } from "../registry";
import { getSave, updateSave } from "../../storage/save";
import { GraphView } from "./GraphView";
import { Keypad, padMode } from "./Keypad";
import { isTouch } from "../../ui/touch";
import { TimerBar } from "./TimerBar";
import { useTimer } from "./useTimer";
import {
  isRight,
  lean,
  lineOf,
  noteAnswer,
  quizScore,
  type QuizQuestion,
  type QuizSpec,
  type Weak,
} from "./quiz";
import "./quiz.css";

/** A press right after a miss doesn't skip the answer unread. */
const READ_MS = 500;

/**
 * The round of a quiz game (DECISIONS.md 130): one question at a time,
 * typed (right as soon as it's right; Enter gives up on it) or picked
 * (click, or keys 1–4). After a miss the right answer and how to get there
 * stay up until Enter or "Next". Clear with `clearAt` of `count` right.
 * Rounds lean toward the kinds of question the player misses, and every
 * answer is noted per kind (DECISIONS.md 142).
 */
export function makeQuizRound(spec: QuizSpec): ComponentType<RoundProps> {
  return function QuizRound({ difficulty, onFinish }: RoundProps) {
    const limit = spec.timeMs(difficulty);
    const qs = useMemo(() => {
      const rng = defaultRng();
      return lean(() => spec.make(difficulty, rng), spec.count, weakOf(spec.id), rng);
    }, [difficulty]);
    const [i, setI] = useState(0);
    const [typed, setTyped] = useState("");
    const [missed, setMissed] = useState<{ at: number; picked?: number } | null>(null);
    const results = useRef<boolean[]>([]);
    const input = useRef<HTMLInputElement>(null);
    const ended = useRef(false);
    const q: QuizQuestion = qs[i]!;

    const finish = (durationMs: number) => {
      if (ended.current) return;
      ended.current = true;
      const right = results.current.filter(Boolean).length;
      noteRound(spec.id, qs, results.current);
      onFinish({
        cleared: right >= spec.clearAt,
        accuracy: right / spec.count,
        score: quizScore(right, durationMs, limit),
        durationMs,
        flawless: right === spec.count,
        details: [
          { label: t("quiz.correct"), value: `${right} / ${spec.count}` },
          { label: t("results.time"), value: t("results.seconds", { s: formatSeconds(durationMs) }) },
        ],
        review: qs.slice(0, Math.max(1, results.current.length)).map((x, k) => ({
          prompt: x.recap ?? (x.big ? `${x.prompt} ${x.big}` : x.prompt),
          answer: x.show,
          ok: results.current[k] === true,
        })),
        practice: qs
          .filter((_, k) => results.current[k] === false)
          .slice(0, 3)
          .map((x) => ({ text: lineOf(x), how: x.how })),
        tip: right >= spec.clearAt ? undefined : t(`games.${spec.id}.tipMiss`),
      });
    };
    const timer = useTimer(limit, () => finish(limit));

    const next = (ok: boolean) => {
      results.current.push(ok);
      setTyped("");
      setMissed(null);
      if (input.current) input.current.value = "";
      if (i + 1 >= qs.length) finish(timer.stop());
      else setI(i + 1);
    };
    const miss = (picked?: number) => {
      sfx.wrong();
      setMissed({ at: performance.now(), picked });
    };
    const hit = () => {
      sfx.correct();
      next(true);
    };
    const onward = () => {
      if (missed && performance.now() - missed.at >= READ_MS) next(false);
    };
    const pick = (k: number) => {
      if (missed) return;
      if (k === q.correct) hit();
      else miss(k);
    };

    useEffect(() => {
      if (!missed) input.current?.focus();
    }, [i, missed]);
    useEffect(() => {
      const key = (e: KeyboardEvent) => {
        if (missed && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          return onward();
        }
        if (!q.choices || missed) return;
        const k = Number(e.key) - 1;
        if (k >= 0 && k < q.choices.length) pick(k);
      };
      window.addEventListener("keydown", key);
      return () => window.removeEventListener("keydown", key);
    });

    devExpose({
      __answer: q.answers?.[0] ?? (q.correct !== undefined ? String(q.correct + 1) : ""),
      __step: i,
      __quiz: q,
    });

    const onInput = (v: string) => {
      if (missed) return;
      if (isRight(v, q)) return hit();
      setTyped(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || missed) return;
      e.preventDefault();
      e.stopPropagation();
      miss();
    };

    const answerArea = (
      <>
        {q.choices ? (
          <div class="quiz-choices">
            {q.choices.map((c, k) => (
              <button
                key={`${i}-${k}`}
                class={`quiz-choice ${missed && k === q.correct ? "right" : ""} ${missed?.picked === k ? "wrong" : ""}`}
                disabled={!!missed}
                onClick={() => pick(k)}
              >
                <span class="tile-key">{k + 1}</span>
                {c}
              </button>
            ))}
          </div>
        ) : missed ? null : (
          <input
            ref={input}
            class="answer wide"
            inputMode={q.numeric ? padMode("decimal") : "text"}
            autoComplete="off"
            autoCapitalize="off"
            spellcheck={false}
            aria-label={t("quiz.answer")}
            value={typed}
            onInput={(e) => onInput((e.target as HTMLInputElement).value)}
            onKeyDown={onKey}
          />
        )}
        {!q.choices && !missed && !q.numeric && isTouch() && (
          <button class="btn small quiz-giveup" onClick={() => miss()}>
            {t("quiz.giveUp")}
          </button>
        )}
        {!q.choices && !missed && q.numeric && (
          <Keypad
            target={input}
            extra={[...padLetters(q), "-", ",", "/"]}
            onEnter={() => miss()}
            enterLabel={t("quiz.giveUp")}
          />
        )}
        {missed ? (
          <div class="quiz-missed" aria-live="polite">
            {!q.choices && <div class="answer-shown">{q.show}</div>}
            {q.how && <p class="quiz-how">{q.how}</p>}
            <button class="btn good" onClick={onward}>
              {t("quiz.next")}
            </button>
          </div>
        ) : (
          <p class="muted quiz-hint">{t(q.choices ? "quiz.pickHint" : "quiz.typeHint")}</p>
        )}
      </>
    );

    return (
      <div class="run-card quiz">
        <TimerBar remaining={timer.remaining} limit={limit} />
        <div class="dots">
          {qs.map((_, k) => (
            <span
              key={k}
              class={`dot ${k < i ? (results.current[k] ? "done" : "miss") : k === i ? "now" : ""}`}
            />
          ))}
        </div>
        <p class="quiz-prompt" aria-live="polite">
          {q.prompt}
        </p>
        {q.big && <div class="quiz-big">{q.big}</div>}
        {q.sky && <Sky sky={q.sky} />}
        {q.passage && (
          <p class="quiz-passage">
            {q.passage.map((part, k) => (
              <span key={k}>
                {k > 0 && (
                  <span class={`quiz-blank ${missed ? "shown" : ""}`}>{missed ? q.show : q.blank}</span>
                )}
                {part}
              </span>
            ))}
          </p>
        )}
        {q.graph ? (
          <div class="quiz-split">
            <GraphView graph={q.graph} />
            <div class="quiz-side">{answerArea}</div>
          </div>
        ) : (
          answerArea
        )}
      </div>
    );
  };
}

/** The player's record per kind of question for a quiz game, if the save keeps one. */
function weakOf(game: string): Record<string, Weak> | undefined {
  const g = (getSave().games as Record<string, { weak?: Record<string, Weak> }>)[game];
  return g?.weak;
}

/** Notes each answered question under its kind (a game without a record is left alone). */
function noteRound(game: string, qs: QuizQuestion[], results: boolean[]) {
  if (!weakOf(game)) return;
  updateSave((s) => {
    const g = (s.games as unknown as Record<string, { weak: Record<string, Weak> }>)[game]!;
    results.forEach((ok, k) => {
      const q = qs[k]!;
      g.weak[q.tag] = noteAnswer(g.weak[q.tag], ok, lineOf(q));
    });
  });
}

/** A night-sky picture: faint lines between the stars, brighter stars bigger. */
function Sky({ sky }: { sky: NonNullable<QuizQuestion["sky"]> }) {
  return (
    <svg class="quiz-sky" viewBox="0 0 1 0.75" role="img" aria-label={t("quiz.sky")}>
      {sky.lines.map(([a, b], k) => (
        <line
          key={k}
          x1={sky.stars[a]!.x}
          y1={sky.stars[a]!.y}
          x2={sky.stars[b]!.x}
          y2={sky.stars[b]!.y}
          stroke="#8fb3ff"
          stroke-opacity="0.45"
          stroke-width="0.006"
        />
      ))}
      {sky.stars.map((s, k) => (
        <circle key={k} cx={s.x} cy={s.y} r={s.r} fill="#fffbe8" />
      ))}
    </svg>
  );
}

/** Hex answers need A–F on the touch number pad. */
const padLetters = (q: QuizQuestion): string[] =>
  (q.answers ?? []).some((a) => /^(0x)?[0-9A-F]*[A-F][0-9A-F]*$/i.test(a)) ? ["A", "B", "C", "D", "E", "F"] : [];
