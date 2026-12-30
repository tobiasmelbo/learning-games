import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { devExpose } from "../../app/dev";
import { sfx } from "../../audio/sfx";
import { formatSeconds, t } from "../../i18n";
import { defaultRng } from "../../loot/rng";
import type { RoundProps } from "../registry";
import { TimerBar } from "../shared/TimerBar";
import { useTimer } from "../shared/useTimer";
import { LEVELS, generatePuzzle, isMagic, lineState, lines } from "./logic";
import "./magic.css";

/**
 * Magic squares (DECISIONS.md 112): fill the empty cells so every row, column
 * and diagonal adds up to the magic sum. Click a cell or move with the arrow
 * keys, then type a number or click one below. Each number once.
 */
export function MagicRound({ difficulty, onFinish }: RoundProps) {
  const level = LEVELS[difficulty]!;
  const pz = useMemo(() => generatePuzzle(difficulty, defaultRng()), [difficulty]);
  const n = pz.n;
  const [cells, setCells] = useState<(number | null)[]>(() => [...pz.given]);
  const firstEmpty = pz.given.findIndex((v) => v === null);
  const [sel, setSel] = useState(firstEmpty);
  const [typed, setTyped] = useState("");
  const [shake, setShake] = useState(0);
  const wrongTries = useRef(0);
  const ended = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  devExpose({ __answer: pz.solution.join(","), __magic: pz });

  const finish = (cleared: boolean, durationMs: number, now = cells) => {
    if (ended.current) return;
    ended.current = true;
    const empties = pz.given.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
    const right = empties.filter((i) => now[i] === pz.solution[i]).length;
    onFinish({
      cleared,
      accuracy: right / empties.length,
      score: cleared ? -durationMs : 0,
      durationMs,
      flawless: cleared && wrongTries.current === 0,
      details: [
        { label: t("results.time"), value: t("results.seconds", { s: formatSeconds(durationMs) }) },
        { label: t("games.magic.filled"), value: `${right} / ${empties.length}` },
      ],
      review: cleared
        ? undefined
        : [
            {
              prompt: t("games.magic.solution", { sum: pz.sum }),
              answer: Array.from({ length: n }, (_, r) =>
                pz.solution.slice(r * n, r * n + n).join("  "),
              ).join(" / "),
              ok: false,
            },
          ],
      tip: cleared ? undefined : t(n === 3 ? "games.magic.tipMiddle" : "games.magic.tipLines"),
    });
  };
  const timer = useTimer(level.ms, () => finish(false, level.ms));
  useEffect(() => box.current?.focus(), []);

  const used = new Set(cells.filter((v): v is number => v !== null));

  /** Put a number in the selected cell (or take it out with null). */
  const put = (v: number | null) => {
    if (sel < 0 || pz.given[sel] !== null) return;
    if (v !== null && !pz.numbers.includes(v)) return (setShake((s) => s + 1), sfx.blocked());
    const next = [...cells];
    // A number already used elsewhere moves here.
    if (v !== null) {
      const at = next.indexOf(v);
      if (at >= 0 && pz.given[at] === null) next[at] = null;
      else if (at >= 0) return (setShake((s) => s + 1), sfx.blocked());
    }
    next[sel] = v;
    setCells(next);
    setTyped("");
    if (v === null) return;
    sfx.tap();
    if (next.every((x) => x !== null)) {
      if (isMagic(n, next, pz.sum)) {
        sfx.win();
        finish(true, timer.stop(), next);
      } else {
        wrongTries.current++;
        sfx.wrong();
        setShake((s) => s + 1);
      }
      return;
    }
    // On to the next empty cell.
    const order = [...Array(n * n).keys()];
    const after = order.slice(sel + 1).concat(order.slice(0, sel));
    const nxt = after.find((i) => next[i] === null);
    if (nxt !== undefined) setSel(nxt);
  };

  /** A double click empties a square (not one that was given). */
  const clearCell = (i: number) => {
    setSel(i);
    setTyped("");
    if (pz.given[i] !== null || cells[i] === null) return;
    const next = [...cells];
    next[i] = null;
    setCells(next);
  };

  // "1" while 1…16 are in play could still become 12: it goes in after a pause (or Enter).
  useEffect(() => {
    if (!typed) return;
    const id = setTimeout(() => put(Number(typed)), 900);
    return () => clearTimeout(id);
  }, [typed]);

  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    const r = Math.floor(sel / n),
      c = sel % n;
    const moveTo = (rr: number, cc: number) => {
      e.preventDefault();
      setSel(((rr + n) % n) * n + ((cc + n) % n));
      setTyped("");
    };
    if (k === "ArrowUp") return moveTo(r - 1, c);
    if (k === "ArrowDown") return moveTo(r + 1, c);
    if (k === "ArrowLeft") return moveTo(r, c - 1);
    if (k === "ArrowRight") return moveTo(r, c + 1);
    if (k === "Backspace" || k === "Delete") {
      e.preventDefault();
      if (typed) setTyped(typed.slice(0, -1));
      else put(null);
      return;
    }
    if (/^\d$/.test(k)) {
      e.preventDefault();
      const s = typed + k;
      const v = Number(s);
      // Wait for a second digit while a longer number could still follow.
      const longer = pz.numbers.some((x) => x !== v && String(x).startsWith(s));
      if (pz.numbers.includes(v) && !longer) put(v);
      else if (longer) setTyped(s);
      else {
        setTyped("");
        setShake((x) => x + 1);
        sfx.blocked();
      }
      return;
    }
    if (k === "Enter" && typed) {
      e.preventDefault();
      put(Number(typed));
    }
  };

  const L = lines(n);
  const sumOf = (l: number[]) => l.reduce((s, i) => s + (cells[i] ?? 0), 0);
  const badge = (l: number[], key: string, arrow?: string) => {
    const st = lineState(cells, l, pz.sum);
    return (
      <span key={key} class={`msum ${st} ${arrow ? "diag" : ""}`}>
        {arrow && <span class="msum-arrow">{arrow}</span>}
        {sumOf(l)}
      </span>
    );
  };

  return (
    <div class="run-card magic" ref={box} tabIndex={0} onKeyDown={onKey}>
      <TimerBar remaining={timer.remaining} limit={level.ms} />
      <p class="magic-goal">{t("games.magic.goal", { sum: pz.sum })}</p>
      <div
        key={shake}
        class={`magic-board ${shake ? "shake" : ""}`}
        style={{ "--n": String(n) } as Record<string, string>}
      >
        {Array.from({ length: n }, (_, r) => [
          <span key={`l${r}`} />,
          ...Array.from({ length: n }, (_, c) => {
            const i = r * n + c;
            const given = pz.given[i] !== null;
            return (
              <button
                key={i}
                class={`mcell ${given ? "given" : ""} ${sel === i ? "sel" : ""}`}
                onClick={() => (setSel(i), setTyped(""), box.current?.focus())}
                onDblClick={() => clearCell(i)}
                aria-label={t("games.magic.cell", { r: r + 1, c: c + 1 })}
              >
                {sel === i && typed ? <span class="muted">{typed}</span> : (cells[i] ?? "")}
              </button>
            );
          }),
          badge(L[r]!, `r${r}`),
        ])}
        {/* Both diagonals end in the bottom corners: ↙ and ↘. */}
        {badge(L[2 * n + 1]!, "d2", "↙")}
        {Array.from({ length: n }, (_, c) => badge(L[n + c]!, `c${c}`))}
        {badge(L[2 * n]!, "d1", "↘")}
      </div>
      <div class="tiles magic-tiles">
        {pz.numbers.map((v) => (
          <button
            key={v}
            class={`tile ${used.has(v) ? "used" : ""}`}
            disabled={used.has(v)}
            onClick={() => (put(v), box.current?.focus())}
          >
            {v}
          </button>
        ))}
      </div>
      <p class="muted" style={{ fontSize: "var(--fs-s)" }}>
        {t("games.magic.hint")}
      </p>
    </div>
  );
}
