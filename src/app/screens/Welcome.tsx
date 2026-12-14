import { LOCALES, setLocale, t } from "../../i18n";
import { updateSave } from "../../storage/save";
import { useLocale, useSave } from "../state";

export function Welcome({ onDone }: { onDone: () => void }) {
  useLocale();
  const save = useSave();
  const pick = async (code: string) => {
    await setLocale(code);
    updateSave((s) => void (s.settings.locale = code));
  };
  return (
    <div class="center" style={{ padding: "var(--space-5)" }}>
      <div class="panel stack" style={{ maxWidth: 520, textAlign: "center" }}>
        <h1>{t("welcome.title", { name: t("app.name") })}</h1>
        <p>{t("welcome.intro")}</p>
        <p class="muted">{t("welcome.language")}</p>
        <div class="row" style={{ justifyContent: "center" }}>
          {LOCALES.map((l) => (
            <button key={l.code} class={`btn ${save.settings.locale === l.code ? "primary" : ""}`} onClick={() => pick(l.code)}>
              {l.name}
            </button>
          ))}
        </div>
        <p class="muted">{t("welcome.privacy")}</p>
        <button class="btn good big" onClick={onDone} autoFocus>
          {t("welcome.start")}
        </button>
      </div>
    </div>
  );
}
