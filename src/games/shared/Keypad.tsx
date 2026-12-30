// An on-screen number pad for touch screens (DECISIONS.md 145). A phone's
// own number keyboard has no minus on an iPhone, no A–F for hex, and covers
// half the game; this pad sits under the answer field instead. The field
// keeps `inputmode="none"` on touch screens (no keyboard pops up, a real
// keyboard on a tablet still types), and each key writes into it and fires
// the same `input` event typing would.

import type { RefObject } from "preact";
import { t } from "../../i18n";
import { isTouch } from "../../ui/touch";

/** Keys besides the digits and ⌫: a character to type, or "enter". */
export type PadKey = string;

/** The input mode an answer field gets: none on touch screens (the pad types), else the given one. */
export const padMode = <M extends string>(mode: M): M | "none" => (isTouch() ? "none" : mode);

export function Keypad({
  target,
  extra = [],
  onEnter,
  enterLabel,
}: {
  target: RefObject<HTMLInputElement | null>;
  extra?: PadKey[];
  /** Shown as a key when given: what Enter does in this game. */
  onEnter?: () => void;
  enterLabel?: string;
}) {
  if (!isTouch()) return null;
  const write = (next: (v: string) => string) => {
    const el = target.current;
    if (!el) return;
    el.value = next(el.value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const key = (k: string) => (
    <button
      key={k}
      type="button"
      class="pad-key"
      // Keep the focus (and the caret) in the answer field.
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => write((v) => v + k)}
    >
      {k === "-" ? "−" : k}
    </button>
  );
  const letters = extra.filter((k) => /^[A-F]$/.test(k));
  const signs = extra.filter((k) => !letters.includes(k));
  return (
    <div class="keypad" role="group" aria-label={t("game.keypad")}>
      {letters.length > 0 && <div class="pad-row letters">{letters.map(key)}</div>}
      <div class="pad-grid">
        {["7", "8", "9", "4", "5", "6", "1", "2", "3"].map(key)}
        {signs[0] ? key(signs[0]) : <span />}
        {key("0")}
        <button
          type="button"
          class="pad-key back"
          aria-label={t("game.backspace")}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => write((v) => v.slice(0, -1))}
        >
          ⌫
        </button>
        {signs.slice(1).map(key)}
        {onEnter && (
          <button
            type="button"
            class="pad-key enter"
            onPointerDown={(e) => e.preventDefault()}
            onClick={onEnter}
          >
            {enterLabel ?? "↵"}
          </button>
        )}
      </div>
    </div>
  );
}
