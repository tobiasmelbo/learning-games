import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { devExpose } from "../../app/dev";
import { dropTables } from "../../catalog";
import { formatNumber, formatPercent, getLocale, t } from "../../i18n";
import { defaultRng } from "../../loot/rng";
import { loadTopics, type Topic } from "../../content/knowledge";
import { getSave, updateSave } from "../../storage/save";
import type { RoundProps } from "../registry";
import { TimerBar } from "../shared/TimerBar";
import { useTimer } from "../shared/useTimer";
import { BoxMeter } from "./BoxMeter";
import { MULTIPLIER, ROUND_MS, buildText, clearAccuracy, points, score, tierFor } from "./logic";
import { fingerFor, missedKeys } from "./fingers";
import { inCourse } from "../cloze/logic";

export function TypingRound(props: RoundProps) {
  const [topics, setTopics] = useState<Topic[] | null>(null);
  useEffect(() => void loadTopics(getLocale()).then((r) => setTopics(r.topics)), []);
  if (!topics) return <div class="muted">{t("common.loading")}</div>;
  return <Round {...props} topics={topics} />;
}

function Round({ difficulty, onFinish, topics }: RoundProps & { topics: Topic[] }) {
  const text = useMemo(() => {
    const { keyStats, course } = getSave().games.typing;
    return buildText(difficulty, defaultRng(), inCourse(topics, course), keyStats, course === "all");
  }, [difficulty, topics]);
  devExpose({ __answer: text });
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const caret = useRef<HTMLSpanElement>(null);
  const keys = useRef({ all: 0, wrong: 0, last: 0 });
  const perKey = useRef<Record<string, { seen: number; wrong: number; ms: number }>>({});
  const ended = useRef(false);
  const need = clearAccuracy(difficulty);

  const finish = (elapsedMs: number, finalTyped = typed) => {
    if (ended.current) return;
    ended.current = true;
    const st = score(text, finalTyped, keys.current.all, keys.current.wrong, elapsedMs);
    const pts = points(st.wpm, difficulty);
    const tierId = tierFor(dropTables.typing!, pts);
    const cleared = st.accuracy >= need && st.correctChars > 0;
    updateSave((s) => {
      for (const [k, v] of Object.entries(perKey.current)) {
        const m = (s.games.typing.keyStats[k] ??= { seen: 0, wrong: 0, avgMs: 0 });
        m.avgMs = (m.avgMs * m.seen + v.ms) / (m.seen + v.seen);
        m.seen += v.seen;
        m.wrong += v.wrong;
      }
    });
    const mult = MULTIPLIER[difficulty] ?? 1;
    // The letters missed most, and the finger that should take each (DESIGN.md §8.7).
    const practice = missedKeys(perKey.current).map(({ key, wrong }) => {
      const finger = fingerFor(key);
      return {
        text: t("games.typing.missedKey", { key, n: wrong }),
        how: finger
          ? t("games.typing.useFinger", { finger: t(`games.typing.fingers.${finger}`) })
          : undefined,
      };
    });
    onFinish({
      cleared,
      accuracy: st.accuracy,
      score: pts,
      wpm: st.wpm,
      durationMs: elapsedMs,
      flawless: cleared && st.accuracy === 1,
      tierId,
      practice,
      tip: st.correctChars > 0 && st.accuracy < need ? t("games.typing.tipSlow") : undefined,
      details: [
        { label: t("games.typing.wpm"), value: formatNumber(Math.round(st.wpm)) },
        { label: t("games.typing.accuracy"), value: formatPercent(st.accuracy) },
        { label: t("games.typing.raw"), value: formatNumber(Math.round(st.rawWpm)) },
        {
          label: t("games.typing.calc"),
          value: t("games.typing.calcValue", {
            wpm: Math.round(st.wpm),
            mult: formatNumber(mult),
            pts,
            tier: tierId.split(".")[1]!.toUpperCase(),
          }),
        },
      ],
    });
  };

  const timer = useTimer(ROUND_MS, () => finish(ROUND_MS));
  useEffect(() => input.current?.focus(), []);
  useLayoutEffect(() => {
    // Keep the caret's line second from the top, whole lines only. The box
    // is the characters' offsetParent (position: relative), so their
    // offsetTop is already measured from its top.
    const c = caret.current;
    const b = box.current;
    if (!c || !b) return;
    const line = parseFloat(getComputedStyle(b).lineHeight) || 44;
    const row = Math.floor((c.offsetTop + c.offsetHeight / 2) / line);
    b.scrollTop = Math.max(0, row - 1) * line;
  }, [typed]);

  const onInput = (e: InputEvent) => {
    if (e.isComposing) return; // dead keys and IME: wait for the finished letter
    const el = e.target as HTMLInputElement;
    const v = el.value.normalize("NFC").slice(0, text.length);
    const added = v.length - typed.length;
    // Light anti-cheat: more than 3 characters in one event is not typing.
    // Rewriting the value can move the caret to the start; always put it back at the end.
    const setValue = (x: string) => {
      if (el.value !== x) el.value = x;
      el.setSelectionRange(x.length, x.length);
    };
    if (added > 3 || (added > 0 && !v.startsWith(typed))) return setValue(typed);
    const now = performance.now();
    for (let k = typed.length; k < v.length; k++) {
      const want = text[k]!;
      const ok = v[k] === want;
      keys.current.all++;
      if (!ok) keys.current.wrong++;
      const id = want.toLocaleLowerCase();
      if (/\p{L}/u.test(id)) {
        const s = (perKey.current[id] ??= { seen: 0, wrong: 0, ms: 0 });
        s.seen++;
        if (!ok) s.wrong++;
        s.ms += Math.min(2000, keys.current.last ? now - keys.current.last : 300);
      }
    }
    if (added > 0) keys.current.last = now;
    setValue(v);
    setTyped(v);
    if (v.length >= text.length) finish(timer.stop(), v);
  };

  const live = score(
    text,
    typed,
    keys.current.all,
    keys.current.wrong,
    Math.max(1000, ROUND_MS - timer.remaining),
  );

  return (
    <div class="run-card typing" onClick={() => input.current?.focus()}>
      <TimerBar remaining={timer.remaining} limit={ROUND_MS} />
      <div class="row" style={{ justifyContent: "center", gap: 24, margin: "12px 0" }}>
        <span>
          {t("games.typing.wpm")}: <b>{Math.round(live.wpm)}</b>
        </span>
        <span>
          {t("games.typing.accuracy")}: <b>{keys.current.all ? formatPercent(live.accuracy) : "–"}</b>
        </span>
      </div>
      <BoxMeter
        table={dropTables.typing!}
        points={points(live.wpm, difficulty)}
        need={need}
        clears={
          keys.current.all === 0 || (live.accuracy >= need && live.correctChars > 0) || typed.length < 8
        }
      />
      <div class="typing-text" ref={box} lang={getLocale()}>
        {[...text].map((ch, k) => {
          const cls = k < typed.length ? (typed[k] === ch ? "ok" : "bad") : "";
          return (
            <span
              key={k}
              ref={k === typed.length ? caret : undefined}
              class={`${cls} ${k === typed.length ? "caret" : ""}`}
            >
              {ch}
            </span>
          );
        })}
      </div>
      <input
        ref={input}
        class="typing-input"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellcheck={false}
        aria-label={t("games.typing.input")}
        onInput={(e) => onInput(e as unknown as InputEvent)}
        onCompositionEnd={(e) => onInput(e as unknown as InputEvent)}
        onPaste={(e) => e.preventDefault()}
        onDrop={(e) => e.preventDefault()}
        onKeyDown={(e) =>
          ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key) &&
          e.preventDefault()
        }
        onMouseDown={(e) => e.preventDefault()}
      />
      <p class="muted" style={{ fontSize: "var(--fs-s)" }}>
        {t("games.typing.hint")}
      </p>
    </div>
  );
}
