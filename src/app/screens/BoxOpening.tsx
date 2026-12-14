import { useEffect, useState } from "preact/hooks";
import { itemById } from "../../catalog";
import type { BoxDrop } from "../../games/shared/progress";
import { t } from "../../i18n";
import { RarityTag, itemName } from "../../ui/components";
import { Turntable } from "../../ui/Turntable";
import { go } from "../router";
import { useSave } from "../state";
import "./box.css";

const TIER_COLOURS = ["#8d99ae", "#3aa655", "#2f7be0", "#8a4bd6", "#e0a21a"];

function tierColour(tierId: string): string {
  if (tierId === "daily.crate") return "#e0a21a";
  const n = Number(tierId.match(/(\d+)$/)?.[1] ?? 1);
  return TIER_COLOURS[Math.min(TIER_COLOURS.length - 1, n - 1)]!;
}

/** Opens each box in turn (§7.6). Any key skips the animation. */
export function BoxOpening({ drops, tierId, onDone, onAgain }: { drops: BoxDrop[]; tierId: string; onDone: () => void; onAgain: () => void }) {
  const save = useSave();
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  const reduce =
    save.settings.reducedMotion === "on" ||
    (save.settings.reducedMotion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const drop = drops[i];

  useEffect(() => {
    setOpen(false);
    const id = setTimeout(() => setOpen(true), reduce ? 0 : 1300);
    return () => clearTimeout(id);
  }, [i]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!open) return setOpen(true);
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (i + 1 < drops.length) setI(i + 1);
      else onAgain();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  if (!drop) return null;
  const item = itemById.get(drop.item);
  const last = i + 1 >= drops.length;
  return (
    <div class="panel run-card stack box-stage">
      {drop.bonus && <div class="banner">{t("results.firstClear")}</div>}
      {!open ? (
        <div class={`box ${reduce ? "" : "shake"}`} style={{ background: tierColour(tierId) }} onClick={() => setOpen(true)} aria-label={t("box.opening")}>
          <div class="lid" />
        </div>
      ) : (
        item && (
          <div class={`reveal rarity ${drop.rarity}`}>
            <div class="glow" />
            <Turntable item={item} spin={!reduce} />
            <div class="row" style={{ justifyContent: "center" }}>
              {drop.isNew && <span class="tag new">{t("box.new")}</span>}
              <RarityTag rarity={drop.rarity} />
              {drop.pity && <span class="tag">{t("box.pity")}</span>}
            </div>
            <h2>
              {itemName(item.id)} {drop.qty > 1 && <span class="muted">× {drop.qty}</span>}
            </h2>
          </div>
        )
      )}
      {open && (
        <div class="row" style={{ justifyContent: "center" }}>
          {last ? (
            <>
              <button class="btn primary big" onClick={onAgain} autoFocus>
                {t("results.again")}
              </button>
              <button class="btn big" onClick={() => go("#/")}>
                {t("results.build")}
              </button>
              <button class="btn" onClick={onDone}>
                {t("box.back")}
              </button>
            </>
          ) : (
            <button class="btn good big" onClick={() => setI(i + 1)} autoFocus>
              {t("box.next")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
