import credits from "../../../data/credits.json";
import { t } from "../../i18n";

export function About() {
  const groups = ["assets", "tech", "content"] as const;
  return (
    <div class="page stack" style={{ maxWidth: 760 }}>
      <p>{t("about.intro", { name: t("app.name") })}</p>
      <p class="muted">{t("about.privacy")}</p>
      {groups.map((g) => {
        const list = credits.credits.filter((c) => c.role === g);
        if (!list.length) return null;
        return (
          <section key={g} class="panel">
            <h2>{t(`about.roles.${g}`)}</h2>
            <ul>
              {list.map((c) => (
                <li key={c.name}>
                  <a href={c.url} target="_blank" rel="noopener noreferrer">
                    {c.name}
                  </a>{" "}
                  <span class="muted">· {c.licence}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
