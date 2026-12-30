import { useState } from "preact/hooks";
import { sfx } from "../../audio/sfx";
import { formatDate, has, LOCALES, setLocale, t } from "../../i18n";
import { getSave, replaceSave, resetSave, updateSave } from "../../storage/save";
import type { Save } from "../../storage/schema";
import {
  exportFileName,
  exportJson,
  fromTransferCode,
  readExport,
  toTransferCode,
  type ImportSummary,
} from "../../storage/transfer";
import { Modal } from "../../ui/components";
import { devEnabled, disableDev, giveAllItems } from "../dev";
import { useSave } from "../state";

type Animations = "system" | "on" | "off";
/** The setting as shown: animations on or off, or as the device says. */
const ANIMATIONS: Record<Save["settings"]["reducedMotion"], Animations> = {
  system: "system",
  on: "off",
  off: "on",
};

export function Settings() {
  const save = useSave();
  const s = save.settings;
  const [pending, setPending] = useState<{ save: Save; summary: ImportSummary } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [myCode, setMyCode] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [dev, setDev] = useState(devEnabled);
  const [given, setGiven] = useState(false);
  const set = (fn: (d: Save["settings"]) => void) => updateSave((x) => fn(x.settings));

  const markExported = () => updateSave((x) => void (x.lastExportAt = new Date().toISOString()));
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([exportJson(getSave())], { type: "application/json" }));
    a.download = exportFileName();
    a.click();
    markExported();
  };
  const tryRead = (text: string) => {
    try {
      setPending(readExport(text));
      setError(null);
    } catch (e) {
      // t() returns the key itself when it's missing, so check first: schema and
      // migration errors carry free text, not one of our error keys.
      const key = `settings.importErrors.${(e as Error).message}`;
      setError(has(key) ? t(key) : t("settings.importErrors.invalid"));
    }
  };
  const onFile = async (f: File | undefined) => f && tryRead(await f.text());
  const onCode = async () => {
    try {
      tryRead(await fromTransferCode(code));
    } catch {
      setError(t("settings.importErrors.badCode"));
    }
  };
  const makeCode = async () => {
    setMyCode(await toTransferCode(getSave()));
    markExported();
  };
  const daysSince = save.lastExportAt ? (Date.now() - Date.parse(save.lastExportAt)) / 864e5 : Infinity;

  return (
    <div class="page stack" style={{ maxWidth: 760 }}>
      <section class="panel stack">
        <h2>{t("settings.general")}</h2>
        <label class="row">
          <span class="grow">{t("settings.language")}</span>
          <select
            value={s.locale}
            onChange={async (e) => {
              const v = (e.target as HTMLSelectElement).value;
              await setLocale(v);
              set((d) => void (d.locale = v));
            }}
          >
            {LOCALES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        {/* Saved as reducedMotion: animations "off" is reduced motion "on" (WCAG 2.3.3). */}
        <label class="row">
          <span class="grow">
            {t("settings.animations")}
            <small class="muted settings-help">{t("settings.animationsHelp")}</small>
          </span>
          <select
            value={ANIMATIONS[s.reducedMotion]}
            onChange={(e) => {
              const v = (e.target as HTMLSelectElement).value as Animations;
              set((d) => void (d.reducedMotion = v === "on" ? "off" : v === "off" ? "on" : "system"));
            }}
          >
            {(["system", "on", "off"] as const).map((v) => (
              <option key={v} value={v}>
                {t(`settings.animationsOptions.${v}`)}
              </option>
            ))}
          </select>
        </label>
        <label class="row">
          <span class="grow">{t("settings.shadows")}</span>
          <input
            type="checkbox"
            checked={s.shadows}
            onChange={(e) => set((d) => void (d.shadows = (e.target as HTMLInputElement).checked))}
          />
        </label>
        <label class="row">
          <span class="grow">
            {t("settings.fighting")}
            <small class="muted settings-help">{t("settings.fightingHelp")}</small>
          </span>
          <input
            type="checkbox"
            checked={s.fighting}
            onChange={(e) => set((d) => void (d.fighting = (e.target as HTMLInputElement).checked))}
          />
        </label>
        <label class="row">
          <span class="grow">{t("settings.sound")}</span>
          <input
            type="checkbox"
            checked={s.sound}
            onChange={(e) => set((d) => void (d.sound = (e.target as HTMLInputElement).checked))}
          />
        </label>
        <label class="row">
          <span class="grow">{t("settings.volume")}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.volume}
            disabled={!s.sound}
            aria-valuetext={`${Math.round(s.volume * 100)} %`}
            onInput={(e) => set((d) => void (d.volume = +(e.target as HTMLInputElement).value))}
            onChange={() => sfx.tick()}
          />
        </label>
      </section>

      <section class="panel stack">
        <h2>{t("settings.backup")}</h2>
        <p
          class={daysSince > 7 ? "" : "muted"}
          style={daysSince > 7 ? { color: "var(--bad)", fontWeight: 600 } : undefined}
        >
          {save.lastExportAt
            ? t("settings.lastExport", { date: formatDate(save.lastExportAt) })
            : t("settings.neverExported")}{" "}
          {daysSince > 7 && t("settings.backupReminder")}
        </p>
        <div class="row">
          <button class="btn primary" onClick={download}>
            {t("settings.exportFile")}
          </button>
          <label class="btn">
            {t("settings.importFile")}
            <input
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => onFile((e.target as HTMLInputElement).files?.[0])}
            />
          </label>
        </div>
        <h3>{t("settings.transfer")}</h3>
        <p class="muted">{t("settings.transferHelp")}</p>
        <div class="row">
          <button class="btn" onClick={makeCode}>
            {t("settings.makeCode")}
          </button>
          {myCode && (
            <button class="btn small" onClick={() => navigator.clipboard?.writeText(myCode)}>
              {t("settings.copy")}
            </button>
          )}
        </div>
        {myCode && (
          <textarea
            readOnly
            value={myCode}
            rows={3}
            style={{ width: "100%", fontFamily: "monospace", fontSize: 12 }}
            onFocus={(e) => (e.target as HTMLTextAreaElement).select()}
          />
        )}
        <textarea
          value={code}
          onInput={(e) => setCode((e.target as HTMLTextAreaElement).value)}
          rows={3}
          placeholder={t("settings.pasteCode")}
          style={{ width: "100%", fontFamily: "monospace", fontSize: 12 }}
        />
        <div>
          <button class="btn" disabled={!code.trim()} onClick={onCode}>
            {t("settings.useCode")}
          </button>
        </div>
        {error && <p style={{ color: "var(--bad)" }}>{error}</p>}
      </section>

      {dev && (
        <section class="panel stack">
          <h2>{t("settings.dev.title")}</h2>
          <p class="muted">{t("settings.dev.help")}</p>
          <div class="row">
            <button class="btn primary" onClick={() => (giveAllItems(20), setGiven(true))}>
              {t("settings.dev.giveAll", { count: 20 })}
            </button>
            {!import.meta.env.DEV && (
              <button class="btn" onClick={() => (disableDev(), setDev(false))}>
                {t("settings.dev.off")}
              </button>
            )}
          </div>
          {given && <p class="muted">{t("settings.dev.given")}</p>}
        </section>
      )}

      <section class="panel stack">
        <h2>{t("settings.danger")}</h2>
        <div>
          <button class="btn bad" onClick={() => setConfirmReset(true)}>
            {t("settings.reset")}
          </button>
        </div>
      </section>
      <p>
        <a href="#/about">{t("nav.about")}</a>
      </p>

      {pending && (
        <Modal label={t("settings.importTitle")} onClose={() => setPending(null)}>
          <div class="stack">
            <h2>{t("settings.importTitle")}</h2>
            <ul>
              <li>
                {t("settings.summary.worlds", {
                  count: pending.summary.worlds,
                  pieces: pending.summary.pieces,
                })}
              </li>
              <li>{t("settings.summary.items", { count: pending.summary.items })}</li>
              <li>{t("settings.summary.discovered", { count: pending.summary.discovered })}</li>
              <li>
                {pending.summary.lastPlayed
                  ? t("settings.summary.lastPlayed", { date: formatDate(pending.summary.lastPlayed) })
                  : t("settings.summary.neverPlayed")}
              </li>
            </ul>
            <p>{t("settings.importWarning")}</p>
            <div class="row">
              <button
                class="btn bad"
                onClick={async () => {
                  replaceSave(pending.save);
                  await setLocale(pending.save.settings.locale);
                  setPending(null);
                }}
              >
                {t("settings.importConfirm")}
              </button>
              <button class="btn" onClick={() => setPending(null)} autoFocus>
                {t("common.cancel")}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {confirmReset && (
        <Modal label={t("settings.reset")} onClose={() => setConfirmReset(false)}>
          <div class="stack">
            <h2>{t("settings.reset")}</h2>
            <p>{t("settings.resetWarning")}</p>
            <div class="row">
              <button class="btn bad" onClick={() => (resetSave(), setConfirmReset(false))}>
                {t("settings.resetConfirm")}
              </button>
              <button class="btn" onClick={() => setConfirmReset(false)} autoFocus>
                {t("common.cancel")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
