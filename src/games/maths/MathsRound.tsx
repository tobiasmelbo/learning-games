import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { devExpose } from "../../app/dev";
import { sfx } from "../../audio/sfx";
import { formatSeconds, t } from "../../i18n";
import { defaultRng } from "../../loot/rng";
import { getSave, updateSave } from "../../storage/save";
import type { RoundProps } from "../registry";
import { Keypad, padMode } from "../shared/Keypad";
import { TimerBar } from "../shared/TimerBar";
import { useTimer } from "../shared/useTimer";
import { ROUND_TASKS, TIME_LIMIT_MS, checkAnswer, generateRound, type MathTask } from "./generators";
import { hintFor, showAnswer, stepsFor, toPractise } from "./tips";

const show = (task: MathTask) =>
  typeof task.text === "string" ? task.text : t(task.text.key, task.text.params);

/** Misses on one task before its hint shows (DESIGN.md §8.7). */
const HINT_AFTER = 2;

/** A practice line: the task and its answer, and the steps to it (or the check for ÷ and √). */
function practiceLine(task: MathTask): { text: string; how?: string } {
  const s = stepsFor(task);
  const how = s?.check ?? (s && s.chain.length > 1 ? [show(task), ...s.chain].join(" = ") : undefined);
  return { text: `${show(task)} = ${showAnswer(task.answer)}`, how };
}

export function MathsRound({ difficulty, onFinish }: RoundProps) {
  const limit = TIME_LIMIT_MS[difficulty] ?? 60_000;
  const tasks = useMemo(
    () => generateRound(difficulty, defaultRng(), getSave().games.maths.mastery),
    [difficulty],
  );
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState("");
  const [wrongFlash, setWrongFlash] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const mistakes = useRef(0);
  const taskStart = useRef(performance.now());
  const log = useRef<{ tag: string; wrong: number; ms: number }[]>([]);
  const wrongHere = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const ended = useRef(false);

  const finish = (cleared: boolean, durationMs: number) => {
    if (ended.current) return;
    ended.current = true;
    // Mastery: per skill tag, error count and average time (§8.2)
    updateSave((s) => {
      for (const l of log.current) {
        const m = (s.games.maths.mastery[l.tag] ??= { seen: 0, wrong: 0, avgMs: 0 });
        m.avgMs = (m.avgMs * m.seen + l.ms) / (m.seen + 1);
        m.seen += 1;
        m.wrong += l.wrong;
      }
    });
    const solved = log.current.length;
    // Not reached in time: the task on screen, with the misses made on it so far.
    const attempts = log.current.map((l) => ({ wrong: l.wrong, ms: l.ms }));
    const unsolved = cleared || solved >= ROUND_TASKS ? null : solved;
    if (unsolved !== null) attempts.push({ wrong: wrongHere.current, ms: 0 });
    onFinish({
      cleared,
      accuracy: solved / Math.max(1, solved + mistakes.current),
      score: cleared ? -durationMs : 0,
      durationMs,
      flawless: cleared && mistakes.current === 0,
      details: [
        { label: t("games.maths.solved"), value: `${solved} / ${ROUND_TASKS}` },
        { label: t("results.time"), value: t("results.seconds", { s: formatSeconds(durationMs) }) },
        { label: t("results.mistakes"), value: String(mistakes.current) },
      ],
      review: tasks.slice(0, Math.max(solved, Math.min(i + 1, ROUND_TASKS))).map((task, k) => ({
        prompt: show(task),
        answer: String(task.answer),
        ok: k < solved,
      })),
      practice: toPractise(attempts, unsolved).map((k) => practiceLine(tasks[k]!)),
    });
  };

  const timer = useTimer(limit, () => finish(false, limit));
  devExpose({
    __answer: String(tasks[i]?.answer ?? ""),
    __step: i,
    // For the checks: whether this task has a hint after two misses.
    __hasHint: !!tasks[i] && hintFor(tasks[i]!) !== null,
  });

  useEffect(() => input.current?.focus(), [i]);

  // Clears the field. Setting `typed` alone isn't enough: after a one-digit
  // answer it is already "", so nothing re-renders and the digit would stay.
  const clear = () => {
    setTyped("");
    if (input.current) input.current.value = "";
  };

  const onInput = (raw: string) => {
    const v = raw.replace(/[^\d-]/g, "").replace(/(?!^)-/g, "");
    const task = tasks[i]!;
    const state = checkAnswer(v, task.answer);
    if (state === "correct") {
      sfx.correct();
      const now = performance.now();
      log.current.push({ tag: task.tag, wrong: wrongHere.current, ms: now - taskStart.current });
      taskStart.current = now;
      wrongHere.current = 0;
      setHint(null);
      clear();
      if (i + 1 >= ROUND_TASKS) finish(true, timer.stop());
      else setI(i + 1);
      return;
    }
    if (state === "wrong") {
      sfx.wrong();
      mistakes.current += 1;
      wrongHere.current += 1;
      if (wrongHere.current >= HINT_AFTER) setHint(hintFor(task));
      setWrongFlash(true);
      setTimeout(() => setWrongFlash(false), 300);
      clear();
      return;
    }
    setTyped(v);
    // Keep the field in step when filtering changed nothing in state (e.g. a letter typed).
    if (input.current && input.current.value !== v) input.current.value = v;
  };

  return (
    <div class="run-card">
      <TimerBar remaining={timer.remaining} limit={limit} />
      <div class="dots" aria-label={t("games.maths.progress", { n: i, total: ROUND_TASKS })}>
        {tasks.map((_, k) => (
          <span key={k} class={`dot ${k < i ? "done" : k === i ? "now" : ""}`} />
        ))}
      </div>
      <div class="task" aria-live="polite">
        {show(tasks[i]!)}
      </div>
      <input
        ref={input}
        class={`answer ${wrongFlash ? "wrong" : ""}`}
        inputMode={padMode("numeric")}
        autoComplete="off"
        aria-label={t("games.maths.answer")}
        value={typed}
        onInput={(e) => onInput((e.target as HTMLInputElement).value)}
      />
      <Keypad target={input} extra={["-"]} />
      {hint && (
        <p class="round-hint" aria-live="polite">
          {t("game.tip")} {hint}
        </p>
      )}
    </div>
  );
}
