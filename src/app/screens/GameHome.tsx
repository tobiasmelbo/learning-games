import { useEffect, useState } from "preact/hooks";
import { dropTables } from "../../catalog";
import { gameById } from "../../games/registry";
import { RANKING } from "../../games/shared/progress";
import { formatSeconds, t } from "../../i18n";
import { go } from "../router";
import { useSave } from "../state";
import { OddsTable } from "./OddsTable";
import { lazy, Suspense } from "preact/compat";

const MasteryTable = lazy(() => import("../../games/elements/MasteryTable").then((m) => ({ default: m.MasteryTable })));

export function GameHome({ game }: { game: string }) {
  const def = gameById(game);
  const save = useSave();
  const g = def ? save.games[def.id] : null;
  const [sel, setSel] = useState(g?.unlocked ?? 1);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Enter" && def) go(`#/play/${def.id}/run?d=${sel}`);
      if (e.key === "Escape") go("#/play");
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
    return RANKING[def.id] === "time" ? t("results.seconds", { s: formatSeconds(b.timeMs ?? 0) }) : (def.formatScore?.(b.score) ?? String(b.score));
  };
  return (
    <div class="page stack" style={{ "--accent-game": def.accent } as Record<string, string>}>
      <div class="row">
        <h1 class="grow" style={{ color: def.accent, margin: 0 }}>{t(`games.${def.id}.title`)}</h1>
        <button class="btn" onClick={() => go("#/play")}>{t("common.back")}</button>
      </div>
      <p>{t(`games.${def.id}.blurb`)}</p>
      <div class="grid-cards" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))" }}>
        {Array.from({ length: def.difficulties }, (_, i) => i + 1).map((d) => {
          const locked = d > g.unlocked;
          return (
            <button
              key={d}
              class={`panel stack ${sel === d ? "selected" : ""}`}
              disabled={locked}
              onClick={() => setSel(d)}
              onDblClick={() => go(`#/play/${def.id}/run?d=${d}`)}
              style={{ textAlign: "left", cursor: locked ? "default" : "pointer", opacity: locked ? 0.5 : 1, borderColor: sel === d ? def.accent : undefined }}
            >
              <b>{t("game.difficulty", { d })}</b>
              <span class="muted" style={{ fontSize: "var(--fs-s)" }}>{t(`games.${def.id}.rules.d${d}`)}</span>
              <span style={{ fontSize: "var(--fs-s)" }}>
                {locked ? t("game.locked", { d: d - 1 }) : g.firstClears.includes(d) ? t("game.best", { v: best(d) ?? "–" }) : t("game.firstClearBonus")}
              </span>
            </button>
          );
        })}
      </div>
      <div class="row">
        <button class="btn primary big" onClick={() => go(`#/play/${def.id}/run?d=${sel}`)}>
          {t("game.playDifficulty", { d: sel })}
        </button>
        <span class="muted">{t("game.enterHint")}</span>
      </div>
      {def.id === "elements" && (
        <div class="panel">
          <h2>{t("games.elements.tableTitle")}</h2>
          <Suspense fallback={null}>
            <MasteryTable leitner={save.games.elements.leitner} difficulty={sel} />
          </Suspense>
        </div>
      )}
      <div class="panel">
        <h2>{t("odds.title", { d: sel })}</h2>
        <OddsTable table={table} tierId={tierId} pityCount={save.loot.pity[tierId] ?? 0} />
      </div>
    </div>
  );
}
