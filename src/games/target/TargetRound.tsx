import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { devExpose } from "../../app/dev";
import { sfx } from "../../audio/sfx";
import { formatSeconds, t } from "../../i18n";
import { defaultRng } from "../../loot/rng";
import { getSave, updateSave } from "../../storage/save";
import type { RoundProps } from "../registry";
import { TimerBar } from "../shared/TimerBar";
import { useTimer } from "../shared/useTimer";
import { canAppend, closeParen, evalNumbers, evalPoly, usedTiles, type Op, type Token } from "./expr";
import { ROUND, generateRound, type Puzzle } from "./generators";
import * as P from "./poly";

const LETTERS = "abcde";
const OPS: Record<string, Op> = { "+": "+", "-": "−", "*": "×", x: "×", X: "×", "/": "÷", ":": "÷" };

export function TargetRound({ difficulty, onFinish }: RoundProps) {
  const poly = difficulty === 4;
  const live = ROUND[difficulty]!.live;
  const TIME_LIMIT_MS = ROUND[difficulty]!.ms;
  const puzzles = useMemo(
    () => generateRound(difficulty, defaultRng(), getSave().games.target.mastery),
    [difficulty],
  );
  const [i, setI] = useState(0);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [buffer, setBuffer] = useState("");
  const [shake, setShake] = useState(0);
  const edited = useRef(false);
  const solved = useRef<number[]>([]); // ms per solved puzzle
  const started = useRef(performance.now());
  const ended = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const pz: Puzzle = puzzles[i]!;
  devExpose({
    __answer: pz.solution.expr.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-"),
    __step: i,
  });
  const used = usedTiles(tokens);

  const finish = (cleared: boolean, durationMs: number) => {
    if (ended.current) return;
    ended.current = true;
    const n = solved.current.length;
    updateSave((s) => {
      puzzles.slice(0, Math.min(puzzles.length, n + 1)).forEach((p, k) => {
        const ok = k < n;
        for (const tag of p.tags) {
          const m = (s.games.target.mastery[tag] ??= { seen: 0, wrong: 0, avgMs: 0 });
          if (ok) m.avgMs = (m.avgMs * (m.seen - m.wrong) + solved.current[k]!) / (m.seen - m.wrong + 1);
          m.seen += 1;
          if (!ok) m.wrong += 1;
        }
      });
    });
    onFinish({
      cleared,
      accuracy: n / puzzles.length,
      score: cleared ? -durationMs : 0,
      durationMs,
      flawless: cleared && (live ? !edited.current : durationMs < TIME_LIMIT_MS / 2),
      details: [
        { label: t("games.target.solved"), value: `${n} / ${puzzles.length}` },
        { label: t("results.time"), value: t("results.seconds", { s: formatSeconds(durationMs) }) },
      ],
      // One solution for every target, solved or not: a shorter route is worth seeing (§8.5).
      review: puzzles.map((p, k) => ({
        prompt: `${p.targetLabel}  ←  ${p.labels.join(", ")}`,
        answer: p.solution.expr,
        ok: k < n,
      })),
      // Not reached: one way there, in the open (DESIGN.md §8.7).
      practice: puzzles
        .slice(n)
        .map((p) => ({ text: `${p.solution.expr} = ${p.targetLabel}`, how: t("games.target.oneWay") })),
      tip: cleared ? undefined : t("games.target.tipNear"),
    });
  };
  const timer = useTimer(TIME_LIMIT_MS, () => finish(false, TIME_LIMIT_MS));

  useEffect(() => box.current?.focus(), []);

  const bump = () => setShake((s) => s + 1);
  const value = (toks: Token[]) =>
    poly ? evalPoly(toks, pz.tiles as P.Poly[]) : evalNumbers(toks, pz.tiles as number[]);
  const isTarget = (v: ReturnType<typeof value>) =>
    typeof v !== "string" && (poly ? P.equal(v as P.Poly, pz.target as P.Poly) : v === pz.target);

  const solve = () => {
    sfx.correct();
    const now = performance.now();
    solved.current.push(now - started.current);
    started.current = now;
    setTokens([]);
    setBuffer("");
    if (i + 1 >= puzzles.length) finish(true, timer.stop());
    else setI(i + 1);
  };

  /** Apply a new expression; in live mode (D1) a hit moves on at once. */
  const commit = (next: Token[]) => {
    setTokens(next);
    if (live && isTarget(value(next))) solve();
  };
  const append = (tk: Token, base = tokens): Token[] | null => {
    if (!canAppend(base, tk, usedTiles(base))) {
      bump();
      return null;
    }
    return [...base, tk];
  };
  /** Turn typed digits into a free tile with that value. */
  const resolveBuffer = (buf: string): Token[] | null => {
    if (!buf) return tokens;
    const idx = pz.labels.findIndex((l, k) => l === buf && !used.has(k));
    if (idx < 0) {
      bump();
      setBuffer("");
      return null;
    }
    setBuffer("");
    return append({ t: "tile", i: idx });
  };

  const onDigit = (d: string) => {
    const buf = buffer + d;
    const free = pz.labels.filter((_, k) => !used.has(k));
    if (!free.some((l) => l.startsWith(buf))) {
      bump();
      return setBuffer("");
    }
    // Commit as soon as nothing longer could still match (e.g. "7" with no 70-something tile).
    if (free.includes(buf) && !free.some((l) => l !== buf && l.startsWith(buf))) {
      const r = resolveBuffer(buf);
      if (r) commit(r);
      return;
    }
    // Live mode: "1" could still become 10, but if 1 already hits the target, take it.
    const idx = pz.labels.findIndex((l, k) => l === buf && !used.has(k));
    if (live && idx >= 0) {
      const next = [...tokens, { t: "tile", i: idx } as Token];
      if (canAppend(tokens, next.at(-1)!, used) && isTarget(value(next))) return solve();
    }
    setBuffer(buf);
  };

  const onToken = (tk: Token) => {
    const base = resolveBuffer(buffer);
    if (!base) return;
    const next = tk.t === ")" ? closeParen(base) : append(tk, base);
    if (!next) return bump();
    if (next) commit(next);
  };

  const submit = () => {
    const base = resolveBuffer(buffer);
    if (!base || !base.length) return;
    const v = value(base);
    if (v === "incomplete") return bump();
    if (isTarget(v)) solve();
    else finish(false, timer.stop()); // D2–D4: a wrong answer ends the round (§8.5)
  };

  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    if (/^\d$/.test(k) && !poly) return (e.preventDefault(), onDigit(k));
    if (poly && LETTERS.includes(k.toLowerCase()) && LETTERS.indexOf(k.toLowerCase()) < pz.labels.length)
      return (e.preventDefault(), onToken({ t: "tile", i: LETTERS.indexOf(k.toLowerCase()) }));
    if (OPS[k]) return (e.preventDefault(), onToken({ t: "op", op: OPS[k] }));
    if (k === "(" || k === ")") return (e.preventDefault(), onToken({ t: k }));
    if (k === "Backspace") {
      e.preventDefault();
      edited.current = true;
      if (buffer) setBuffer(buffer.slice(0, -1));
      else setTokens(tokens.slice(0, -1));
      return;
    }
    if (k === "Escape" && (tokens.length || buffer)) {
      e.preventDefault(); // clear, don't leave the round
      edited.current = true;
      setTokens([]);
      setBuffer("");
      return;
    }
    if (k === "Enter" && !live) return (e.preventDefault(), submit());
  };

  const label = (k: number) =>
    pz.labels[k]!.includes(" ") && tokens.length > 1 ? `(${pz.labels[k]})` : pz.labels[k]!;
  const shown =
    tokens.map((tk) => (tk.t === "tile" ? label(tk.i) : tk.t === "op" ? tk.op : tk.t)).join(" ") +
    (buffer ? ` ${buffer}` : "");
  const running = live ? value(tokens) : null;

  return (
    <div class="run-card target" ref={box} tabIndex={0} onKeyDown={onKey}>
      <TimerBar remaining={timer.remaining} limit={TIME_LIMIT_MS} />
      <div class="dots">
        {puzzles.map((_, k) => (
          <span key={k} class={`dot ${k < i ? "done" : k === i ? "now" : ""}`} />
        ))}
      </div>
      <div class="target-number" aria-live="polite">
        {pz.targetLabel}
      </div>
      <div class="tiles">
        {pz.labels.map((l, k) => (
          <button
            key={k}
            class={`tile ${used.has(k) ? "used" : ""}`}
            disabled={used.has(k)}
            onClick={() => (onToken({ t: "tile", i: k }), box.current?.focus())}
          >
            {poly && <span class="tile-key">{LETTERS[k]}</span>}
            {l}
          </button>
        ))}
      </div>
      <div key={shake} class={`expr ${shake ? "shake" : ""}`}>
        {shown || (
          <span class="muted">{t(poly ? "games.target.typeLetters" : "games.target.typeNumbers")}</span>
        )}
      </div>
      {live && <div class="running muted">= {typeof running === "number" ? running : "…"}</div>}
      <div class="row" style={{ justifyContent: "center" }}>
        {(["+", "−", "×", "÷"] as Op[]).map((op) => (
          <button key={op} class="btn op" onClick={() => (onToken({ t: "op", op }), box.current?.focus())}>
            {op}
          </button>
        ))}
        <button class="btn op" onClick={() => (onToken({ t: "(" }), box.current?.focus())}>
          (
        </button>
        <button class="btn op" onClick={() => (onToken({ t: ")" }), box.current?.focus())}>
          )
        </button>
        <button
          class="btn op"
          onClick={() => (onKey(new KeyboardEvent("keydown", { key: "Backspace" })), box.current?.focus())}
          aria-label={t("games.target.undo")}
        >
          ⌫
        </button>
        {!live && (
          <button class="btn primary" onClick={() => (submit(), box.current?.focus())}>
            {t("games.target.check")}
          </button>
        )}
      </div>
      <p class="muted" style={{ fontSize: "var(--fs-s)" }}>
        {t(live ? "games.target.liveHint" : "games.target.submitHint")}
      </p>
    </div>
  );
}
