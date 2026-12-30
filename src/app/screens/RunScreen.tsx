import { lazy, Suspense } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import { sfx } from "../../audio/sfx";
import { dropTables, items } from "../../catalog";
import { RARITIES } from "../../catalog/schema";
import { gameById, type RoundReport } from "../../games/registry";
import { applyRound, type RoundOutcome } from "../../games/shared/progress";
import { applyGoals } from "../../games/daily/progress";
import { localDate } from "../../games/daily/logic";
import { formatPercent, has, t } from "../../i18n";
import { BONUS } from "../../loot/odds";
import { defaultRng } from "../../loot/rng";
import { updateSave } from "../../storage/save";
import type { GameId } from "../../storage/schema";
import { go } from "../router";
import { useSave } from "../state";
import "../../games/shared/game.css";

const BoxOpening = lazy(() => import("./BoxOpening").then((m) => ({ default: m.BoxOpening })));

type Phase =
  | { k: "ready" }
  | { k: "countdown"; n: number }
  | { k: "play"; key: number }
  | { k: "results"; report: RoundReport; tierId: string; outcome: RoundOutcome }
  | { k: "box"; report: RoundReport; tierId: string; outcome: RoundOutcome };

export function RunScreen({ game, difficulty }: { game: string; difficulty: number }) {
  const def = gameById(game);
  const save = useSave();
  const [phase, setPhase] = useState<Phase>({ k: "ready" });
  const [round, setRound] = useState(0);
  const unlocked = def ? save.games[def.id].unlocked : 0;

  // Keyboard: Enter starts / replays, Esc leaves (§5)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && phase.k !== "box") go(`#/play/${game}`);
      if (e.key === "Enter" && phase.k === "ready") start();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  useEffect(() => {
    if (phase.k === "play") sfx.go();
    if (phase.k !== "countdown") return;
    sfx.tick();
    const id = setTimeout(
      () => setPhase(phase.n > 1 ? { k: "countdown", n: phase.n - 1 } : { k: "play", key: round }),
      700,
    );
    return () => clearTimeout(id);
  }, [phase]);

  if (!def || difficulty < 1 || difficulty > def.difficulties)
    return <div class="page">{t("common.notFound")}</div>;
  if (difficulty > unlocked)
    return (
      <div class="run">
        <div class="panel run-card stack">
          <p>{t("game.locked", { d: difficulty - 1 })}</p>
          <button class="btn" onClick={() => go(`#/play/${game}`)}>
            {t("common.back")}
          </button>
        </div>
      </div>
    );

  function start() {
    setRound((r) => r + 1);
    setPhase({ k: "countdown", n: 3 });
  }

  const finish = (report: RoundReport) => {
    const tierId = report.tierId ?? def.tierId(difficulty);
    let outcome!: RoundOutcome;
    updateSave((s) => {
      outcome = applyRound(
        s,
        {
          game: def.id,
          difficulty,
          tierId,
          cleared: report.cleared,
          accuracy: report.accuracy,
          score: report.score,
          durationMs: report.durationMs,
          flawless: report.flawless,
        },
        dropTables[def.id]!,
        items,
        defaultRng(),
        def.difficulties,
      );
      // Daily goals (§8.6): each goal finished now adds a box, all of them a daily crate.
      const daily = applyGoals(
        s,
        localDate(),
        { game: def.id, tierId, cleared: report.cleared, accuracy: report.accuracy, wpm: report.wpm },
        dropTables[def.id]!,
        dropTables.daily!,
        items,
        defaultRng(),
      );
      outcome.drops.push(...daily);
    });
    if (report.cleared) sfx.win();
    else sfx.lose();
    setPhase({ k: "results", report, tierId, outcome });
  };

  const style = { "--accent-game": def.accent } as Record<string, string>;
  return (
    <div class="run" style={style}>
      {phase.k === "ready" && (
        <div class="panel run-card stack">
          <p>{t(`games.${def.id}.rules.d${difficulty}`)}</p>
          <p class="muted">{t(`games.${def.id}.howTo`)}</p>
          <ReadyTip game={def.id} key={round} />
          <div class="row" style={{ justifyContent: "center" }}>
            <button class="btn primary big" onClick={start} autoFocus>
              {t("game.start")}
            </button>
          </div>
          <p class="muted kbd-only">{t("game.keys")}</p>
        </div>
      )}
      {phase.k === "countdown" && (
        <div class="panel run-card">
          <div class="countdown" aria-live="assertive">
            {phase.n}
          </div>
        </div>
      )}
      {phase.k === "play" && (
        <div class="panel">
          <Suspense fallback={<div class="muted">{t("common.loading")}</div>}>
            <def.Round key={phase.key} difficulty={difficulty} onFinish={finish} />
          </Suspense>
        </div>
      )}
      {phase.k === "results" && (
        <Results
          game={def.id}
          difficulty={difficulty}
          report={phase.report}
          tierId={phase.tierId}
          outcome={phase.outcome}
          onOpen={() => setPhase({ ...phase, k: "box" })}
          onAgain={start}
        />
      )}
      {phase.k === "box" && (
        <Suspense fallback={null}>
          <BoxOpening
            drops={phase.outcome.drops}
            onDone={() => setPhase({ ...phase, k: "results", outcome: { ...phase.outcome, drops: [] } })}
            onAgain={start}
          />
        </Suspense>
      )}
    </div>
  );
}

function Results(props: {
  game: GameId;
  difficulty: number;
  report: RoundReport;
  tierId: string;
  outcome: RoundOutcome;
  onOpen: () => void;
  onAgain: () => void;
}) {
  const { report, outcome, game } = props;
  const opened = outcome.drops.length === 0;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (report.cleared && !opened) props.onOpen();
      else props.onAgain();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });
  const odds = outcome.odds;
  return (
    <div class="panel run-card stack">
      <div class="result-big" style={{ color: report.cleared ? "var(--good)" : "var(--bad)" }}>
        {report.cleared ? t("results.cleared") : t("results.lost")}
      </div>
      <dl class="kv">
        {report.details.map((d) => (
          <>
            <dt>{d.label}</dt>
            <dd>{d.value}</dd>
          </>
        ))}
      </dl>
      {report.cleared && (
        <div class="row" style={{ justifyContent: "center" }}>
          {outcome.firstClear && (
            <span class="tag" style={{ background: "var(--warn)", color: "#fff" }}>
              {t("results.firstClear")}
            </span>
          )}
          {outcome.personalBest && (
            <span class="tag">{t("results.personalBest", { x: BONUS.personalBest })}</span>
          )}
          {report.flawless && <span class="tag">{t("results.flawless", { x: BONUS.flawless })}</span>}
          {outcome.unlocked && <span class="tag">{t("results.unlocked", { d: outcome.unlocked })}</span>}
          {outcome.drops.some((d) => d.source === "goal") && (
            <span class="tag" style={{ background: "#e0a21a", color: "#fff" }}>
              {t("daily.goalDone")}
            </span>
          )}
        </div>
      )}
      {report.cleared && !opened && (
        <p class="muted" style={{ fontSize: "var(--fs-s)" }}>
          {t("results.odds")}{" "}
          {RARITIES.filter((r) => odds[r])
            .map((r) => `${t(`rarity.${r}`)} ${formatPercent(odds[r]!)}`)
            .join(" · ")}
        </p>
      )}
      {!report.cleared && <p class="muted">{t("results.noLoot")}</p>}
      {(report.practice?.length || report.tip) && (
        <section class="practice" aria-labelledby="practice-title">
          <h3 id="practice-title">{t("results.practice")}</h3>
          {report.practice?.length ? (
            <ul>
              {report.practice.map((p, i) => (
                <li key={i}>
                  <b>{p.text}</b>
                  {p.how && <span class="practice-how">{p.how}</span>}
                </li>
              ))}
            </ul>
          ) : null}
          {report.tip && <p class="practice-tip">{report.tip}</p>}
        </section>
      )}
      {report.cleared && !opened && (
        <p class="muted" style={{ fontSize: "var(--fs-s)" }}>
          {t("boxes.later")}
        </p>
      )}
      {report.review && report.review.length > 0 && (
        <details>
          <summary>{t("results.review")}</summary>
          <div class="review">
            {report.review.map((r, i) => (
              <div key={i} class={r.ok ? "" : "bad"}>
                {r.prompt} = <b>{r.answer}</b>
              </div>
            ))}
          </div>
        </details>
      )}
      <div class="row" style={{ justifyContent: "center" }}>
        {report.cleared && !opened ? (
          <>
            <button class="btn good big" onClick={props.onOpen} autoFocus>
              {t("results.openBox", { count: outcome.drops.length })}
            </button>
            <button class="btn" onClick={props.onAgain}>
              {t("boxes.again")}
            </button>
          </>
        ) : (
          <button class="btn primary big" onClick={props.onAgain} autoFocus>
            {t("results.again")}
          </button>
        )}
        <button class="btn" onClick={() => go(`#/play/${game}`)}>
          {t("results.gameHome")}
        </button>
        <button class="btn" onClick={() => go("#/")}>
          {t("results.build")}
        </button>
      </div>
    </div>
  );
}

/**
 * One tip on the ready screen (DESIGN.md §8.7), a new one each round: from
 * games.<id>.tips.t1, t2, … in the language files.
 */
function ReadyTip({ game }: { game: GameId }) {
  const [n] = useState(() => {
    let count = 0;
    while (has(`games.${game}.tips.t${count + 1}`)) count++;
    return count ? 1 + Math.floor(Math.random() * count) : 0;
  });
  if (!n) return null;
  return (
    <p class="ready-tip">
      <b>{t("game.tip")}</b> {t(`games.${game}.tips.t${n}`)}
    </p>
  );
}
