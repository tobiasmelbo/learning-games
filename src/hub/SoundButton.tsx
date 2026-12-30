// The HUD's speaker button: a click turns sound on or off; hovering (or
// tabbing to it) shows the Volume slider below it, the same setting as in
// Settings (DECISIONS.md 78, 79).

import { sfx } from "../audio/sfx";
import { t } from "../i18n";
import { updateSave } from "../storage/save";
import { useSave } from "../app/state";
import { Icon } from "../ui/icons";

export function SoundButton({ onToggle }: { onToggle: () => void }) {
  const s = useSave().settings;
  const on = s.sound;
  const toggle = t(on ? "hub.soundOff" : "hub.soundOn");
  const pct = `${Math.round(s.volume * 100)} %`;
  return (
    <div class="hud-sound">
      {/* No title: the browser's tooltip would cover the slider. The panel says it instead. */}
      <button class={`hud-btn ${on ? "" : "off"}`} onClick={onToggle} aria-label={toggle} aria-pressed={!on}>
        <Icon name={on ? "sound" : "soundOff"} />
      </button>
      <div class="hud-sound-panel">
        <label>
          <span>
            {t("settings.volume")}
            <b>{pct}</b>
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.volume}
            disabled={!on}
            aria-valuetext={pct}
            onInput={(e) =>
              updateSave((d) => void (d.settings.volume = +(e.target as HTMLInputElement).value))
            }
            onChange={() => sfx.tick()}
          />
        </label>
        <small>{toggle} (M)</small>
      </div>
    </div>
  );
}
