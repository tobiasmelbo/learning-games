import { lazy, Suspense } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import { dropTables, items } from "../../catalog";
import { RARITIES } from "../../catalog/schema";
import { gameById, type RoundReport } from "../../games/registry";
import { applyRound, type RoundOutcome } from "../../games/shared/progress";
import { formatPercent, t } from "../../i18n";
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
    if (phase.k !== "countdown") return;
    const id = setTimeout(() => setPhase(phase.n > 1 ? { k: "countdown", n: phase.n - 1 } : { k: "play", key: round }), 700);
    return () => clearTimeout(id);
  }, [phase]);

  if (!def || difficulty < 1 || difficulty > def.difficulties) return <div class="page">{t("common.notFound")}</div>;
  if (difficulty > unlocked)
    return (
      <div class="run">
        <div class="panel run-card stack">
          <p>{t("game.locked", { d: difficulty - 1 })}</p>
          <button class="btn" onClick={() => go(`#/play/${game}`)}>{t("common.back")}</button>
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
        { game: def.id, difficulty, tierId, cleared: report.cleared, accuracy: report.accuracy, score: report.score, durationMs: report.durationMs, flawless: report.flawless },
        dropTables[def.id]!,
        items,
        defaultRng(),
        def.difficulties,
      );
    });
    setPhase({ k: "results", report, tierId, outcome });
  };

  const style = { "--accent-game": def.accent } as Record<string, string>;
  return (
    <div class="run" style={style}>
      <h1>
        {t(`games.${def.id}.title`)} · {t("game.difficulty", { d: difficulty })}
      </h1>
      {phase.k === "ready" && (
        <div class="panel run-card stack">
          <p>{t(`games.${def.id}.rules.d${difficulty}`)}</p>
          <p class="muted">{t(`games.${def.id}.howTo`)}</p>
          <div class="row" style={{ justifyContent: "center" }}>
            <button class="btn primary big" onClick={start} autoFocus>
              {t("game.start")}
            </button>
          </div>
          <p class="muted">{t("game.keys")}</p>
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
          <BoxOpening drops={phase.outcome.drops} tierId={phase.tierId} onDone={() => setPhase({ ...phase, k: "results", outcome: { ...phase.outcome, drops: [] } })} onAgain={start} />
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
          {outcome.firstClear && <span class="tag" style={{ background: "var(--warn)", color: "#fff" }}>{t("results.firstClear")}</span>}
          {outcome.personalBest && <span class="tag">{t("results.personalBest", { x: BONUS.personalBest })}</span>}
          {report.flawless && <span class="tag">{t("results.flawless", { x: BONUS.flawless })}</span>}
          {outcome.unlocked && <span class="tag">{t("results.unlocked", { d: outcome.unlocked })}</span>}
        </div>
      )}
      {report.cleared && !opened && (
        <p class="muted" style={{ fontSize: "var(--fs-s)" }}>
          {t("results.odds")}{" "}
          {RARITIES.filter((r) => odds[r]).map((r) => `${t(`rarity.${r}`)} ${formatPercent(odds[r]!)}`).join(" · ")}
        </p>
      )}
      {!report.cleared && <p class="muted">{t("results.noLoot")}</p>}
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
          <button class="btn good big" onClick={props.onOpen} autoFocus>
            {t("results.openBox", { count: outcome.drops.length })}
          </button>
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
