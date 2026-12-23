import { LOCALES, setLocale, t } from "../../i18n";
import { updateSave } from "../../storage/save";
import { useLocale, useSave } from "../state";
import { Window } from "../../ui/Window";

export function Welcome({ onDone }: { onDone: () => void }) {
  useLocale();
  const save = useSave();
  const pick = async (code: string) => {
    await setLocale(code);
    updateSave((s) => void (s.settings.locale = code));
  };
  return (
    <Window title={t("welcome.title", { name: t("app.name") })} size="s" escape={false}>
      <div class="stack" style={{ textAlign: "center" }}>
        <p>{t("welcome.intro")}</p>
        <p class="muted">{t("welcome.language")}</p>
        <div class="row" style={{ justifyContent: "center" }}>
          {LOCALES.map((l) => (
            <button
              key={l.code}
              class={`btn ${save.settings.locale === l.code ? "primary" : ""}`}
              onClick={() => pick(l.code)}
            >
              {l.name}
            </button>
          ))}
        </div>
        <p class="muted">{t("welcome.privacy")}</p>
        <button class="btn good big" onClick={onDone} autoFocus>
          {t("welcome.start")}
        </button>
      </div>
    </Window>
  );
}
