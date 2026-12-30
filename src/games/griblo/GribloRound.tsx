import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { devExpose } from "../../app/dev";
import { sfx } from "../../audio/sfx";
import { formatSeconds, t } from "../../i18n";
import { defaultRng } from "../../loot/rng";
import type { RoundProps } from "../registry";
import { TimerBar } from "../shared/TimerBar";
import { useTimer } from "../shared/useTimer";
import {
  LEVELS,
  blockCount,
  generatePuzzle,
  numberBlocks,
  run,
  toPython,
  type Block,
  type Dir,
  type Frame,
  type GMap,
  type Outcome,
  type Program,
} from "./logic";
import { parsePython, type PyError } from "./python";
import "./griblo.css";

export const ARROW: Record<Dir, string> = { up: "↑", down: "↓", left: "←", right: "→" };
const NEXT_DIR: Record<Dir, Dir> = { up: "right", right: "down", down: "left", left: "up" };
const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const SPELL = "zap";
/** Time per step when running: normal and fast (DECISIONS.md 121). */
const STEP_MS = { slow: 300, fast: 110 };
const GRIBLO = `${import.meta.env.BASE_URL}thumbs/characters.griblo.webp`;
const UNDO_MAX = 100;
/** The speed is kept between rounds (not saved). */
let fastPref = false;

/** Where new blocks go: a list (the main program or the spell, then containers by index) and a place in it. */
interface Cursor {
  area: "main" | "spell";
  path: number[];
  index: number;
}

/** The run being shown: per map, its frames and outcome; which map and frame; playing or stepping. */
interface Show {
  runs: { frames: Frame[]; outcome: Outcome }[];
  map: number;
  frame: number;
  auto: boolean;
}

function listAt(p: Program, area: Cursor["area"], path: number[]): Block[] {
  let list = area === "main" ? p.main : (p.spells[SPELL] ??= []);
  for (const i of path) {
    const b = list[i]!;
    list = (b as { body: Block[] }).body;
  }
  return list;
}

/** A short text of a program in arrows: ↑↑ 3×(→↓) ✨ … */
export function toArrows(p: Program): string {
  const s = (bs: Block[]): string =>
    bs
      .map((b) =>
        b.k === "move"
          ? ARROW[b.dir]
          : b.k === "repeat"
            ? ` ${b.n}×(${s(b.body)}) `
            : b.k === "while"
              ? ` ${t("games.griblo.b.whileShort", { dir: ARROW[b.cond.dir] })}(${s(b.body)}) `
              : b.k === "call"
                ? " ✨ "
                : ` ? `,
      )
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  const spell = p.spells[SPELL];
  return (spell?.length ? `✨ = ${s(spell)} · ` : "") + s(p.main);
}

export function GribloRound({ difficulty, onFinish }: RoundProps) {
  const level = LEVELS[difficulty]!;
  const hasSpell = level.palette.includes("spell");
  const pz = useMemo(() => generatePuzzle(difficulty, defaultRng()), [difficulty]);
  const [prog, setProg] = useState<Program>({ main: [], spells: hasSpell ? { [SPELL]: [] } : {} });
  const [cursor, setCursor] = useState<Cursor>({ area: "main", path: [], index: 0 });
  const [code, setCode] = useState(() => t("games.griblo.py.starter"));
  const [pyError, setPyError] = useState<PyError | null>(null);
  const [show, setShow] = useState<Show | null>(null);
  const [fast, setFast] = useState(fastPref);
  const [message, setMessage] = useState<{ key: string; good?: boolean } | null>(null);
  const history = useRef<{ prog: Program; cursor: Cursor }[]>([]);
  const tries = useRef(0);
  const ended = useRef(false);
  const won = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  devExpose({
    __answer: toPython(pz.recipe),
    __griblo: pz,
    // Test scripts: put the recipe in the editor.
    __solve: () => (level.python ? setCode(toPython(pz.recipe)) : setProg(structuredClone(pz.recipe))),
  });
  /** Keys go to the round; never scroll the window to do it. */
  const refocus = () => box.current?.focus({ preventScroll: true });

  const finish = (cleared: boolean, durationMs: number) => {
    if (ended.current) return;
    ended.current = true;
    onFinish({
      cleared,
      accuracy: cleared ? 1 : 0,
      score: cleared ? -durationMs : 0,
      durationMs,
      flawless: cleared && tries.current <= 1,
      details: [
        { label: t("results.time"), value: t("results.seconds", { s: formatSeconds(durationMs) }) },
        { label: t("games.griblo.tries"), value: String(tries.current) },
        ...(level.python ? [] : [{ label: t("games.griblo.blocksUsed"), value: String(blockCount(prog)) }]),
      ],
      review: cleared
        ? undefined
        : [{ prompt: t("games.griblo.oneWay"), answer: toArrows(pz.recipe), ok: false }],
      tip: cleared ? undefined : t(`games.griblo.tipD${difficulty}`),
    });
  };
  const timer = useTimer(level.ms, () => finish(false, level.ms));
  useEffect(() => {
    if (!level.python) refocus();
  }, []);

  /** The next frame of a run, or null when it has ended (the message says how). */
  const advance = (s: Show): Show | null => {
    const r = s.runs[s.map]!;
    if (s.frame < r.frames.length - 1) {
      if (r.frames[s.frame + 1]?.gold.length !== r.frames[s.frame]!.gold.length) sfx.correct();
      return { ...s, frame: s.frame + 1 };
    }
    if (r.outcome !== "win") {
      sfx.wrong();
      setMessage({ key: `games.griblo.out.${r.outcome}` });
      return null;
    }
    if (s.map < s.runs.length - 1) return { ...s, map: s.map + 1, frame: 0 };
    if (!won.current) {
      won.current = true;
      sfx.win();
      setMessage({ key: "games.griblo.out.win", good: true });
      const ms = timer.stop();
      setTimeout(() => finish(true, ms), 900);
    }
    return null;
  };

  // Play the shown run, frame by frame, then the next map.
  useEffect(() => {
    if (!show?.auto || message) return;
    const ms = fast ? STEP_MS.fast : STEP_MS.slow;
    const id = setTimeout(
      () => {
        const next = advance(show);
        if (next) setShow(next);
      },
      show.frame === 0 ? ms + 150 : ms,
    );
    return () => clearTimeout(id);
  }, [show, message, fast]);

  const running = !!show?.auto && !message;
  const used = level.python ? 0 : blockCount(prog);
  const over = pz.limit !== null && used > pz.limit;

  /** A new run from the start: playing, or one step at a time. */
  const start = (auto: boolean) => {
    if (ended.current || won.current) return;
    let p: Program;
    if (level.python) {
      const r = parsePython(code);
      if ("error" in r) {
        setPyError(r.error);
        sfx.blocked();
        return;
      }
      setPyError(null);
      p = r.program;
    } else {
      if (over) {
        sfx.blocked();
        setShow(null);
        setMessage({ key: "games.griblo.out.limit" });
        return;
      }
      p = numberBlocks(prog);
      setProg(p);
    }
    tries.current++;
    setMessage(null);
    const s0: Show = { runs: pz.maps.map((m) => run(p, m)), map: 0, frame: 0, auto };
    setShow(auto ? s0 : (advance(s0) ?? s0));
  };
  const go = () => {
    if (running) return;
    // Stepping: play on from here.
    if (show && !message) return setShow({ ...show, auto: true });
    start(true);
  };
  const step = () => {
    if (running) return setShow({ ...show!, auto: false });
    if (!show || message) return start(false);
    const next = advance(show);
    if (next) setShow(next);
  };
  const stop = () => {
    if (won.current) return;
    setShow(null);
    setMessage(null);
  };
  const toggleSpeed = () => {
    fastPref = !fast;
    setFast(fastPref);
  };

  // --- editing blocks -----------------------------------------------------

  const edit = (fn: (p: Program) => void, nextCursor?: Cursor) => {
    if (running || won.current) return;
    history.current.push({ prog, cursor });
    if (history.current.length > UNDO_MAX) history.current.shift();
    const p = structuredClone(prog);
    fn(p);
    setProg(p);
    if (nextCursor) setCursor(nextCursor);
    if (show || message) stop();
  };
  const undo = () => {
    const last = history.current.pop();
    if (!last || running || won.current) return sfx.blocked();
    setProg(last.prog);
    setCursor(last.cursor);
    if (show || message) stop();
    sfx.remove();
  };
  const clear = () => {
    if (!blockCount(prog)) return;
    edit(
      (p) => {
        p.main = [];
        for (const k of Object.keys(p.spells)) p.spells[k] = [];
      },
      { area: cursor.area, path: [], index: 0 },
    );
    sfx.remove();
  };
  const insert = (b: Block) => {
    if (running) return sfx.blocked();
    // Into a new container; after anything else.
    edit(
      (p) => listAt(p, cursor.area, cursor.path).splice(cursor.index, 0, b),
      "body" in b
        ? { ...cursor, path: [...cursor.path, cursor.index], index: 0 }
        : { ...cursor, index: cursor.index + 1 },
    );
    sfx.tap();
  };
  const remove = (area: Cursor["area"], path: number[], index: number) => {
    // The caret keeps its place among the blocks that stay; inside what goes,
    // it goes to where that was.
    const c = cursor;
    const n = path.length;
    const under = c.area === area && c.path.slice(0, n).join() === path.join();
    let next = c;
    if (under && c.path.length === n && c.index > index) next = { ...c, index: c.index - 1 };
    else if (under && c.path.length > n && c.path[n] === index) next = { area, path, index };
    else if (under && c.path.length > n && c.path[n]! > index)
      next = { ...c, path: c.path.map((x, k) => (k === n ? x - 1 : x)) };
    edit((p) => listAt(p, area, path).splice(index, 1), next);
    sfx.remove();
  };
  const outOfLoop = () => {
    if (!cursor.path.length) return false;
    setCursor({ ...cursor, path: cursor.path.slice(0, -1), index: cursor.path.at(-1)! + 1 });
    return true;
  };
  const backspace = () => {
    if (cursor.index > 0) return remove(cursor.area, cursor.path, cursor.index - 1);
    // At the start of a container: step out, before it.
    if (cursor.path.length)
      setCursor({ ...cursor, path: cursor.path.slice(0, -1), index: cursor.path.at(-1)! });
  };
  const change = (area: Cursor["area"], path: number[], index: number, fn: (b: Block) => void) =>
    edit((p) => fn(listAt(p, area, path)[index]!));
  /** 2–9: how many times, for the repeat the caret is in (or just after). */
  const setTimes = (n: number) => {
    const inRepeat =
      cursor.path.length &&
      listAt(prog, cursor.area, cursor.path.slice(0, -1))[cursor.path.at(-1)!]?.k === "repeat";
    if (inRepeat)
      return change(cursor.area, cursor.path.slice(0, -1), cursor.path.at(-1)!, (b) => {
        if (b.k === "repeat") b.n = n;
      });
    const before = listAt(prog, cursor.area, cursor.path)[cursor.index - 1];
    if (before?.k === "repeat")
      return change(cursor.area, cursor.path, cursor.index - 1, (b) => {
        if (b.k === "repeat") b.n = n;
      });
    sfx.blocked();
  };
  const switchArea = () => {
    const area = cursor.area === "main" ? "spell" : "main";
    setCursor({ area, path: [], index: listAt(prog, area, []).length });
  };

  const onKey = (e: KeyboardEvent) => {
    // Buttons and other keys keep their own way with Enter and Space.
    const onButton = (e.target as HTMLElement).tagName === "BUTTON";
    if (level.python) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        go();
      } else if (e.key === "Escape" && show) {
        e.preventDefault();
        stop();
      }
      return;
    }
    const dirs: Record<string, Dir> = {
      ArrowUp: "up",
      ArrowDown: "down",
      ArrowLeft: "left",
      ArrowRight: "right",
    };
    const k = e.key.toLowerCase();
    if (e.altKey) return;
    if ((e.ctrlKey || e.metaKey) && k === "z") undo();
    else if (e.ctrlKey || e.metaKey) return;
    else if (dirs[e.key]) insert({ k: "move", dir: dirs[e.key]! });
    else if (k === "r" && level.palette.includes("repeat")) insert({ k: "repeat", n: 2, body: [] });
    else if (k === "w" && level.palette.includes("while"))
      insert({ k: "while", cond: { dir: "right" }, body: [] });
    else if (k === "z" && hasSpell) insert({ k: "call", name: SPELL });
    else if (/^[2-9]$/.test(k) && level.palette.includes("repeat")) setTimes(Number(k));
    else if (e.key === "Backspace") backspace();
    else if (e.key === "Delete") {
      if (cursor.index < listAt(prog, cursor.area, cursor.path).length)
        remove(cursor.area, cursor.path, cursor.index);
    } else if (e.key === "Home") setCursor({ ...cursor, index: 0 });
    else if (e.key === "End") setCursor({ ...cursor, index: listAt(prog, cursor.area, cursor.path).length });
    else if (e.key === "Escape") {
      if (show) stop();
      else if (!outOfLoop()) return;
    } else if (k === "s") step();
    else if (e.key === "Enter" && !onButton) go();
    else if (e.key === " " && !onButton) {
      if (running) stop();
      else go();
    } else if (e.key === "Tab" && hasSpell) switchArea();
    else return;
    e.preventDefault();
  };

  // --- drawing ------------------------------------------------------------

  const runningAt = show ? show.runs[show.map]!.frames[show.frame]?.at : undefined;
  const failed = !!message && !message.good;
  const nowClass = (b: Block) => (b.id !== undefined && b.id === runningAt ? (failed ? "bad" : "now") : "");
  const here = (area: Cursor["area"], path: number[]) =>
    cursor.area === area && cursor.path.join() === path.join();

  const xButton = (area: Cursor["area"], path: number[], i: number) => (
    <button
      class="tx"
      title={t("games.griblo.b.remove")}
      aria-label={t("games.griblo.b.remove")}
      onClick={(e) => (e.stopPropagation(), remove(area, path, i), refocus())}
    >
      ×
    </button>
  );

  /**
   * A list of blocks: moves and casts as small tiles in rows, loops full
   * width. A plain function, not a component: the round redraws for its
   * clock, and a component made here would be thrown away and rebuilt each
   * time, losing clicks.
   */
  const renderList = (area: Cursor["area"], path: number[], list: Block[]): ComponentChildren => {
    const on = here(area, path);
    const caret = (i: number) => on && cursor.index === i && <span class="caret" key={`c${i}`} />;
    const put = (e: MouseEvent, index: number, into = path) => {
      e.stopPropagation();
      setCursor({ area, path: into, index });
      refocus();
    };
    return (
      <div class={`blist ${on ? "here" : ""}`}>
        {list.map((b, i) => [
          caret(i),
          "body" in b ? (
            <div key={`b${i}`} class={`cblk blk-${b.k} ${nowClass(b)}`}>
              <div class="cblk-head" onClick={(e) => put(e, i + 1)}>
                {b.k === "repeat" && (
                  <>
                    <span class="blk-label">{t("games.griblo.b.repeat")}</span>
                    <button
                      class="mini"
                      aria-label="−"
                      onClick={(e) => (
                        e.stopPropagation(),
                        change(area, path, i, (x) => x.k === "repeat" && (x.n = Math.max(2, x.n - 1))),
                        refocus()
                      )}
                    >
                      −
                    </button>
                    <b class="times">{b.n}×</b>
                    <button
                      class="mini"
                      aria-label="+"
                      onClick={(e) => (
                        e.stopPropagation(),
                        change(area, path, i, (x) => x.k === "repeat" && (x.n = Math.min(9, x.n + 1))),
                        refocus()
                      )}
                    >
                      +
                    </button>
                  </>
                )}
                {b.k === "while" && (
                  <>
                    <span class="blk-label">{t("games.griblo.b.while")}</span>
                    <button
                      class="mini dir"
                      title={t("games.griblo.b.turn")}
                      onClick={(e) => (
                        e.stopPropagation(),
                        change(area, path, i, (x) => x.k === "while" && (x.cond.dir = NEXT_DIR[x.cond.dir])),
                        refocus()
                      )}
                    >
                      {ARROW[b.cond.dir]}
                    </button>
                  </>
                )}
                {xButton(area, path, i)}
              </div>
              <div class="cblk-body" onClick={(e) => put(e, b.body.length, [...path, i])}>
                {renderList(area, [...path, i], b.body)}
              </div>
            </div>
          ) : (
            <div
              key={`b${i}`}
              class={`tile blk-${b.k} ${nowClass(b)}`}
              title={
                b.k === "move" ? t("games.griblo.b.move", { dir: ARROW[b.dir] }) : t("games.griblo.b.call")
              }
              onClick={(e) => put(e, i + 1)}
            >
              {b.k === "move" ? ARROW[b.dir] : `✨ ${SPELL}`}
              {xButton(area, path, i)}
            </div>
          ),
        ])}
        {caret(list.length)}
        {!list.length && <span class="blk-empty">{t("games.griblo.empty")}</span>}
      </div>
    );
  };

  const pButton = (cls: string, label: ComponentChildren, key: string | null, b: () => Block) => (
    <button class={`pblk ${cls}`} onClick={() => (insert(b()), refocus())}>
      {label}
      {key && <kbd>{key}</kbd>}
    </button>
  );

  const keyList: [string, string][] = level.python
    ? [
        ["Tab", "indent"],
        ["Ctrl+Enter", "run"],
      ]
    : [
        ["← ↑ ↓ →", "arrows"],
        ...(level.palette.includes("repeat")
          ? ([
              ["R", "repeat"],
              ["2–9", "times"],
            ] as [string, string][])
          : []),
        ...(level.palette.includes("while") ? ([["W", "while"]] as [string, string][]) : []),
        ...(hasSpell
          ? ([
              ["Z", "spell"],
              ["Tab", "tab"],
            ] as [string, string][])
          : []),
        ...(difficulty >= 2 ? ([["Esc", "esc"]] as [string, string][]) : []),
        ["⌫", "back"],
        ["Ctrl+Z", "undo"],
        ["Enter", "run"],
        ["S", "step"],
      ];

  const codeLines = code.split("\n");
  const runLine = level.python ? runningAt : undefined;
  const two = pz.maps.length > 1;

  return (
    <div class="run-card griblo" ref={box} tabIndex={-1} onKeyDown={onKey}>
      <TimerBar remaining={timer.remaining} limit={level.ms} />
      <div class={`gr-main ${level.python ? "py-level" : ""}`}>
        <section class="gr-stage">
          <p class="griblo-goal">{t(two ? "games.griblo.goalTwo" : "games.griblo.goal")}</p>
          <div class="maps">
            {pz.maps.map((m, k) => (
              <Board
                key={k}
                map={m}
                frames={show && show.map >= k ? show.runs[k]!.frames : null}
                upto={show ? (show.map === k ? show.frame : show.runs[k]!.frames.length - 1) : 0}
                label={two ? t("games.griblo.mapN", { n: k + 1 }) : null}
                active={!show || show.map === k}
                failed={failed && show?.map === k}
                two={two}
              />
            ))}
          </div>
          <div class="gr-controls">
            <button class="btn good gr-run" disabled={running} onClick={() => (go(), refocus())}>
              ▶ {t("games.griblo.run")}
            </button>
            <button
              class="btn gr-step"
              title={t("games.griblo.stepHelp")}
              onClick={() => (step(), refocus())}
            >
              ⏭ {t("games.griblo.step")}
            </button>
            {show && !won.current && (
              <button class="btn" title={t("games.griblo.reset")} onClick={() => (stop(), refocus())}>
                ⏹ {t("games.griblo.stop")}
              </button>
            )}
            <button
              class={`btn gr-speed ${fast ? "on" : ""}`}
              title={t(fast ? "games.griblo.speedFast" : "games.griblo.speedSlow")}
              aria-label={t(fast ? "games.griblo.speedFast" : "games.griblo.speedSlow")}
              onClick={() => (toggleSpeed(), refocus())}
            >
              {fast ? "🐇" : "🐢"}
            </button>
          </div>
          <div class={`gr-msg ${message ? (message.good ? "good" : "bad") : ""}`} role="status">
            {message ? t(message.key) : running ? t("games.griblo.running") : ""}
          </div>
        </section>

        <section class="gr-bench">
          {level.python ? (
            <div class="py">
              <div class="py-gutter" aria-hidden="true">
                {codeLines.map((_, i) => (
                  <div
                    key={i}
                    class={`${runLine === i + 1 ? (failed ? "err" : "now") : ""} ${pyError?.line === i + 1 ? "err" : ""}`}
                  >
                    {i + 1}
                  </div>
                ))}
              </div>
              <textarea
                class="py-code"
                spellcheck={false}
                rows={Math.max(12, codeLines.length + 1)}
                value={code}
                readOnly={running}
                onInput={(e) => (setCode(e.currentTarget.value), setPyError(null), show && stop())}
                onKeyDown={(e) => pyKeys(e, setCode)}
                ref={(el) => {
                  if (el && !el.dataset.focused) {
                    el.dataset.focused = "1";
                    el.focus({ preventScroll: true });
                  }
                }}
              />
              {pyError && (
                <p class="py-error" role="alert">
                  {t("games.griblo.py.line", { n: pyError.line })}{" "}
                  {t(`games.griblo.py.${pyError.key}`, pyError.params ?? {})}
                </p>
              )}
            </div>
          ) : (
            <>
              <div class="palette">
                {(["left", "up", "down", "right"] as Dir[]).map((d) =>
                  pButton("blk-move arrow", ARROW[d], null, () => ({ k: "move", dir: d })),
                )}
                {level.palette.includes("repeat") &&
                  pButton("blk-repeat", t("games.griblo.b.repeat"), "R", () => ({
                    k: "repeat",
                    n: 2,
                    body: [],
                  }))}
                {level.palette.includes("while") &&
                  pButton("blk-while", t("games.griblo.b.while"), "W", () => ({
                    k: "while",
                    cond: { dir: "right" },
                    body: [],
                  }))}
                {hasSpell &&
                  pButton("blk-call", `✨ ${t("games.griblo.b.call")}`, "Z", () => ({
                    k: "call",
                    name: SPELL,
                  }))}
              </div>
              <div class="gr-tools">
                {pz.limit !== null && (
                  <span class={`chip ${over ? "bad" : used === pz.limit ? "full" : ""}`}>
                    {t("games.griblo.blocks", { n: used, max: pz.limit })}
                  </span>
                )}
                <span style={{ flex: 1 }} />
                <button
                  class="btn small"
                  disabled={!history.current.length || running}
                  title="Ctrl+Z"
                  onClick={() => (undo(), refocus())}
                >
                  ↶ {t("games.griblo.undo")}
                </button>
                <button class="btn small" disabled={!used || running} onClick={() => (clear(), refocus())}>
                  🗑 {t("games.griblo.clear")}
                </button>
              </div>
              <div class="areas">
                {hasSpell && (
                  <div
                    class={`area spell ${cursor.area === "spell" ? "on" : ""}`}
                    onClick={() => (
                      setCursor({ area: "spell", path: [], index: (prog.spells[SPELL] ?? []).length }),
                      refocus()
                    )}
                  >
                    <h3>✨ {t("games.griblo.spellTitle")}</h3>
                    {renderList("spell", [], prog.spells[SPELL] ?? [])}
                  </div>
                )}
                <div
                  class={`area ${cursor.area === "main" ? "on" : ""}`}
                  onClick={() => (setCursor({ area: "main", path: [], index: prog.main.length }), refocus())}
                >
                  <h3>{t("games.griblo.mainTitle")}</h3>
                  {renderList("main", [], prog.main)}
                </div>
              </div>
              {difficulty >= 2 && used > 0 && (
                <details class="py-peek">
                  <summary>{t("games.griblo.inPython")}</summary>
                  <pre>{toPython(prog)}</pre>
                </details>
              )}
            </>
          )}
          <p class="gr-keys">
            {keyList.map(([key, what]) => (
              <span key={what}>
                <kbd>{key}</kbd> {t(`games.griblo.keys.${what}`)}
              </span>
            ))}
          </p>
        </section>
      </div>
    </div>
  );
}

/** Tab indents 4 spaces; Enter keeps the indent, and adds 4 after a ":". */
function pyKeys(e: KeyboardEvent & { currentTarget: HTMLTextAreaElement }, set: (s: string) => void) {
  const el = e.currentTarget;
  const { selectionStart: a, selectionEnd: b, value } = el;
  const replace = (text: string, caret: number) => {
    const v = value.slice(0, a) + text + value.slice(b);
    el.value = v;
    el.selectionStart = el.selectionEnd = caret;
    set(v);
  };
  if (el.readOnly) return;
  if (e.key === "Tab" && !e.shiftKey) {
    e.preventDefault();
    replace("    ", a + 4);
  } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    const lineStart = value.lastIndexOf("\n", a - 1) + 1;
    const line = value.slice(lineStart, a);
    let indent = /^ */.exec(line)![0];
    if (/:\s*$/.test(line)) indent += "    ";
    replace("\n" + indent, a + 1 + indent.length);
  } else if (e.key === "Backspace" && a === b && a > 0) {
    // Back to the previous indent step.
    const lineStart = value.lastIndexOf("\n", a - 1) + 1;
    const before = value.slice(lineStart, a);
    if (before.length && /^ +$/.test(before)) {
      e.preventDefault();
      const cut = ((before.length - 1) % 4) + 1;
      el.selectionStart = a - cut;
      replace("", a - cut);
    }
  }
}

/**
 * One map: walls, gold, the squares Griblo has walked, and Griblo where the
 * run has him (`frames` up to `upto`; no frames: at the start).
 */
function Board({
  map,
  frames,
  upto,
  label,
  active,
  failed,
  two,
}: {
  map: GMap;
  frames: Frame[] | null;
  upto: number;
  label: string | null;
  active: boolean;
  failed: boolean;
  two: boolean;
}) {
  // Fits the stage column: two maps share its width.
  const maxW = two ? 160 : 330;
  const maxH = two ? 330 : 300;
  const size = Math.max(16, Math.min(40, Math.floor(Math.min(maxW / map.w, maxH / map.h))));
  const frame = frames?.[upto] ?? null;
  const gold = new Set(frame ? frame.gold : map.gold);
  const x = frame ? frame.x : map.start % map.w;
  const y = frame ? frame.y : Math.floor(map.start / map.w);
  const mana = frame ? frame.mana : map.mana;
  // The walked squares, which way he faces, the coins just picked up, a wall he hit.
  const trail = new Set<number>();
  let faceLeft = false;
  if (frames)
    for (let i = 0; i <= upto; i++) {
      const f = frames[i]!;
      trail.add(f.y * map.w + f.x);
      const prev = frames[i - 1];
      if (prev && f.x !== prev.x) faceLeft = f.x < prev.x;
      if (f.bump === "left" || f.bump === "right") faceLeft = f.bump === "left";
    }
  const prev = frames && upto > 0 ? frames[upto - 1]! : null;
  const picked = prev ? prev.gold.filter((g) => !gold.has(g)) : [];
  const hit =
    frame?.bump && failed
      ? (() => {
          const [dx, dy] = STEP[frame.bump];
          const hx = x + dx,
            hy = y + dy;
          return hx >= 0 && hy >= 0 && hx < map.w && hy < map.h ? hy * map.w + hx : -1;
        })()
      : -1;
  return (
    <div class={`gboard-wrap ${active ? "" : "dim"}`}>
      {label && <div class="gboard-label">{label}</div>}
      <div
        class="gboard"
        style={
          { "--s": `${size}px`, gridTemplateColumns: `repeat(${map.w}, var(--s))` } as Record<string, string>
        }
      >
        {map.walls.map((wall, i) => (
          <div
            key={i}
            class={`gcell ${wall ? "wall" : "floor"} ${!wall && trail.has(i) ? "trail" : ""} ${i === hit ? "hit" : ""}`}
          >
            {gold.has(i) && <span class="gold">🪙</span>}
            {picked.includes(i) && (
              <span class="gold pop" key={`p${upto}`}>
                🪙
              </span>
            )}
          </div>
        ))}
        <div
          class="griblo-sprite"
          style={{
            transform: `translate(${x * size}px, ${y * size}px)`,
            width: `${size}px`,
            height: `${size}px`,
          }}
        >
          <img
            class={`${faceLeft ? "left" : ""} ${frame?.bump ? `bump-${frame.bump}` : ""} ${failed ? "dizzy" : ""}`}
            src={GRIBLO}
            alt="Griblo"
          />
        </div>
      </div>
      <div class="mana" title={t("games.griblo.manaHelp")}>
        <span>🔮</span>
        <div class="mana-bar">
          <div class={mana <= 0 ? "low" : ""} style={{ transform: `scaleX(${mana / map.mana})` }} />
        </div>
        <b>
          {mana} / {map.mana}
        </b>
      </div>
    </div>
  );
}
