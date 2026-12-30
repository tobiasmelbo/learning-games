// The HUD clock (DESIGN.md §10.9): shows the world's time of day; click to
// set a time yourself or go back to following the real clock.

import { useEffect, useRef, useState } from "preact/hooks";
import { t, getLocale } from "../i18n";
import { Icon } from "../ui/icons";

const PRESETS: { key: string; hour: number }[] = [
  { key: "dawn", hour: 6.5 },
  { key: "noon", hour: 12 },
  { key: "dusk", hour: 18.75 },
  { key: "night", hour: 22 },
];

/** "14:30" (or "2:30 PM") for an hour with fractions, in the game's language. */
export function formatHour(hour: number): string {
  const d = new Date(2000, 0, 1, Math.floor(hour) % 24, Math.round((hour % 1) * 60) % 60);
  return d.toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" });
}

const isDay = (h: number) => h >= 6 && h < 19.5;

export function Clock({
  hour,
  auto,
  onPreview,
  onSet,
}: {
  /** The hour shown in the world now. */
  hour: number;
  auto: boolean;
  /** Live while dragging the slider; not saved. */
  onPreview: (hour: number) => void;
  /** Saved: a fixed hour, or "auto" to follow the real clock. */
  onSet: (value: number | "auto") => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Close on a click elsewhere or Esc.
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    addEventListener("pointerdown", down);
    addEventListener("keydown", key, true);
    return () => {
      removeEventListener("pointerdown", down);
      removeEventListener("keydown", key, true);
    };
  }, [open]);

  return (
    <div class="hud-clock" ref={box}>
      <button
        class={`hud-chip clock ${isDay(hour) ? "day" : "night"}`}
        onClick={() => setOpen((o) => !o)}
        title={t("hub.clock.title")}
        aria-label={`${t("hub.clock.title")}: ${formatHour(hour)}`}
        aria-expanded={open}
      >
        <Icon name={isDay(hour) ? "sun" : "moon"} size={20} />
        <span class="hud-clock-text">{formatHour(hour)}</span>
      </button>
      {open && (
        <div class="hud-clock-pop" role="dialog" aria-label={t("hub.clock.title")}>
          <b class="hud-clock-time">{formatHour(hour)}</b>
          <input
            type="range"
            min={0}
            max={23.75}
            step={0.25}
            value={hour}
            aria-label={t("hub.clock.title")}
            onInput={(e) => onPreview(Number((e.target as HTMLInputElement).value))}
            onChange={(e) => onSet(Number((e.target as HTMLInputElement).value))}
          />
          <div class="hud-clock-presets">
            {PRESETS.map((p) => (
              <button key={p.key} class="btn small" onClick={() => onSet(p.hour)}>
                {t(`hub.clock.${p.key}`)}
              </button>
            ))}
          </div>
          <button
            class={`btn small ${auto ? "primary" : ""}`}
            onClick={() => onSet("auto")}
            aria-pressed={auto}
          >
            {t("hub.clock.auto")}
          </button>
        </div>
      )}
    </div>
  );
}
