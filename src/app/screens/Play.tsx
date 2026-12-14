import { GAMES } from "../../games/registry";
import { t } from "../../i18n";
import { GAMES as ALL } from "../../storage/schema";
import { useSave } from "../state";

export function Play() {
  const save = useSave();
  return (
    <div class="page stack">
      <h1>{t("play.title")}</h1>
      <p class="muted">{t("play.intro")}</p>
      <div class="grid-cards" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))" }}>
        {ALL.map((id) => {
          const def = GAMES.find((g) => g.id === id);
          const g = save.games[id];
          return (
            <a
              key={id}
              href={def ? `#/play/${id}` : undefined}
              class="panel stack"
              style={{ textDecoration: "none", color: "inherit", borderColor: `var(--g-${id})`, opacity: def ? 1 : 0.55 }}
              aria-disabled={!def}
            >
              <h2 style={{ color: `var(--g-${id})` }}>{t(`games.${id}.title`)}</h2>
              <p>{t(`games.${id}.blurb`)}</p>
              <p class="muted">
                {def
                  ? t("play.progress", { d: g.unlocked, total: def.difficulties, cleared: g.stats.cleared })
                  : t("play.soon")}
              </p>
            </a>
          );
        })}
      </div>
    </div>
  );
}
