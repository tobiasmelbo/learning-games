import { useEffect, useState } from "preact/hooks";
import { dropTables } from "../../catalog";
import { gameById } from "../../games/registry";
import { RANKING } from "../../games/shared/progress";
import { formatSeconds, t } from "../../i18n";
import { go } from "../router";
import { useSave } from "../state";
import { OddsTable } from "./OddsTable";
import { lazy, Suspense } from "preact/compat";

const KeyHeatmap = lazy(() =>
  import("../../games/typing/KeyHeatmap").then((m) => ({ default: m.KeyHeatmap })),
);
const WeakSpots = lazy(() => import("../../games/maths/WeakSpots").then((m) => ({ default: m.WeakSpots })));
const MasteryTable = lazy(() =>
  import("../../games/elements/MasteryTable").then((m) => ({ default: m.MasteryTable })),
);

export function GameHome({ game }: { game: string }) {
  const def = gameById(game);
  const save = useSave();
  const g = def ? save.games[def.id] : null;
  const [sel, setSel] = useState(g?.unlocked ?? 1);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!def) return;
      if (e.key === "Enter") go(`#/play/${def.id}/run?d=${sel}`);
      const n = Number(e.key);
      if (n >= 1 && n <= g!.unlocked) setSel(n);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  if (!def || !g) return <div class="page">{t("common.notFound")}</div>;
  const table = dropTables[def.id]!;
  const tierId = def.tierId(sel);
  const best = (d: number) => {
    const b = g.best[String(d)];
    if (!b) return null;
    return RANKING[def.id] === "time"
      ? t("results.seconds", { s: formatSeconds(b.timeMs ?? 0) })
      : (def.formatScore?.(b.score) ?? String(b.score));
  };
  return (
    <div class="stack" style={{ "--accent-game": def.accent } as Record<string, string>}>
      <p style={{ margin: 0 }}>{t(`games.${def.id}.blurb`)}</p>
      <div class="levels">
        {Array.from({ length: def.difficulties }, (_, i) => i + 1).map((d) => {
          const locked = d > g.unlocked;
          const done = g.firstClears.includes(d);
          return (
            <button
              key={d}
              class={`level ${sel === d ? "on" : ""}`}
              disabled={locked}
              onClick={() => setSel(d)}
              onDblClick={() => go(`#/play/${def.id}/run?d=${d}`)}
            >
              <span class="level-num">
                {locked ? "🔒 " : ""}
                {t("game.difficulty", { d })} {done && <span class="level-star">★</span>}
              </span>
              <span class="muted" style={{ fontSize: "var(--fs-s)" }}>
                {t(`games.${def.id}.rules.d${d}`)}
              </span>
              <span style={{ fontSize: "var(--fs-s)", fontWeight: 600 }}>
                {locked
                  ? t("game.locked", { d: d - 1 })
                  : done
                    ? t("game.best", { v: best(d) ?? "–" })
                    : t("game.firstClearBonus")}
              </span>
            </button>
          );
        })}
      </div>
      <div class="row" style={{ justifyContent: "center" }}>
        <button class="btn good big" onClick={() => go(`#/play/${def.id}/run?d=${sel}`)}>
          {t("game.playDifficulty", { d: sel })}
        </button>
        <span class="muted">{t("game.enterHint")}</span>
      </div>
      {def.id === "maths" && (
        <div class="panel">
          <h2>{t("games.maths.weakTitle")}</h2>
          <Suspense fallback={null}>
            <WeakSpots mastery={save.games.maths.mastery} />
          </Suspense>
        </div>
      )}
      {def.id === "elements" && (
        <div class="panel">
          <h2>{t("games.elements.tableTitle")}</h2>
          <Suspense fallback={null}>
            <MasteryTable leitner={save.games.elements.leitner} difficulty={sel} />
          </Suspense>
        </div>
      )}
      {def.id === "typing" && (
        <div class="panel">
          <h2>{t("games.typing.heatmapTitle")}</h2>
          <Suspense fallback={null}>
            <KeyHeatmap stats={save.games.typing.keyStats} />
          </Suspense>
        </div>
      )}
      {table.tiers.some((x) => x.minScore !== undefined) ? (
        <div class="panel stack">
          <h2>{t("odds.byScore")}</h2>
          <p class="muted" style={{ margin: 0 }}>
            {t(`games.${def.id}.scoreHelp`)}
          </p>
          {table.tiers.map((tier) => (
            <details key={tier.id}>
              <summary>
                {t("odds.tierAt", { tier: tier.id.split(".")[1]!.toUpperCase(), n: tier.minScore ?? 0 })}
              </summary>
              <OddsTable table={table} tierId={tier.id} pityCount={save.loot.pity[tier.id] ?? 0} />
            </details>
          ))}
        </div>
      ) : (
        <div class="panel">
          <h2>{t("odds.title", { d: sel })}</h2>
          <OddsTable table={table} tierId={tierId} pityCount={save.loot.pity[tierId] ?? 0} />
        </div>
      )}
    </div>
  );
}
