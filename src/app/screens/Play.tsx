import { useEffect } from "preact/hooks";
import { GAMES } from "../../games/registry";
import { t } from "../../i18n";
import { GAMES as ALL } from "../../storage/schema";
import { go } from "../router";
import { useSave } from "../state";

const GLYPH: Record<string, string> = { maths: "+−", elements: "He", typing: "Aa", target: "24" };

/** Game picker: one big tile per game; 1–4 jump straight in. */
export function Play() {
  const save = useSave();
  const playable = ALL.filter((id) => GAMES.some((g) => g.id === id));

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const id = playable[Number(e.key) - 1];
      if (id) go(`#/play/${id}`);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  return (
    <div class="stack">
      <p class="muted" style={{ margin: 0, textAlign: "center" }}>{t("play.intro")}</p>
      <div class="game-tiles">
        {ALL.map((id) => {
          const def = GAMES.find((g) => g.id === id);
          const g = save.games[id];
          const n = playable.indexOf(id);
          return (
            <button key={id} class="game-tile" style={{ "--g": `var(--g-${id})` } as Record<string, string>} disabled={!def} onClick={() => go(`#/play/${id}`)}>
              <span class="game-glyph" aria-hidden="true">{GLYPH[id]}</span>
              <h2>{t(`games.${id}.title`)}</h2>
              <p>{t(`games.${id}.blurb`)}</p>
              {def ? (
                <div class="pips" title={t("play.progress", { d: g.unlocked, total: def.difficulties, cleared: g.stats.cleared })}>
                  {Array.from({ length: def.difficulties }, (_, i) => (
                    <span key={i} class={`pip ${g.firstClears.includes(i + 1) ? "done" : i < g.unlocked ? "open" : ""}`} />
                  ))}
                </div>
              ) : (
                <p>{t("play.soon")}</p>
              )}
              {n >= 0 && <span class="key">{n + 1}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
