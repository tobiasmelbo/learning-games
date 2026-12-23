import { useEffect, useRef, useState } from "preact/hooks";
import { sfx } from "../../audio/sfx";
import { itemById } from "../../catalog";
import { openBox, type BoxDrop } from "../../loot/boxes";
import { updateSave } from "../../storage/save";
import type { PendingBox } from "../../storage/schema";
import { t } from "../../i18n";
import { RarityTag, itemName } from "../../ui/components";
import { Turntable } from "../../ui/Turntable";
import { go } from "../router";
import { useSave } from "../state";
import "./box.css";
import { tierColour } from "../../ui/tiers";

const RUSH_MS = 1500;

/**
 * Opens each box in turn (§7.6). Any key skips the animation. A box's item
 * goes to the inventory as it opens; leaving earlier keeps the rest in the
 * box pile, to open later from the hub.
 */
export function BoxOpening({
  drops,
  onDone,
  onAgain,
  single = false,
}: {
  drops: PendingBox[];
  onDone: () => void;
  onAgain: () => void;
  /** Outside a round (the daily word): one "Done" button instead of again/build/back. */
  single?: boolean;
}) {
  const save = useSave();
  const [i, setI] = useState(0);
  // Which box's lid is off; tied to the index so the next box starts closed.
  const [openAt, setOpenAt] = useState(-1);
  const open = openAt === i;
  const setOpen = () => setOpenAt(i);
  const reduce =
    save.settings.reducedMotion === "on" ||
    (save.settings.reducedMotion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const box = drops[i];
  // The opened box (with "new to you"), once its lid is off.
  const [opened, setOpened] = useState<Record<string, BoxDrop>>({});
  const drop = box ? (opened[box.id] ?? { ...box, isNew: false }) : undefined;

  useEffect(() => {
    if (!open || !box || opened[box.id]) return;
    let got: BoxDrop | null = null;
    updateSave((s) => void (got = openBox(s, box.id)));
    // Null if it was opened elsewhere already: show it, just not as new.
    const shown: BoxDrop = got ?? { ...box, isNew: false };
    setOpened((o) => ({ ...o, [box.id]: shown }));
  }, [open, i]);

  // Clicking on quickly (within RUSH_MS of a reveal) opens the next box at
  // once, with no shake: going through a pile of boxes stays snappy.
  const revealedAt = useRef(-Infinity);
  const next = () => {
    const rush = performance.now() - revealedAt.current < RUSH_MS;
    setI(i + 1);
    if (rush) setOpenAt(i + 1);
  };

  useEffect(() => {
    if (openAt === i) return; // rushed: already open
    if (!reduce) sfx.rattle();
    const id = setTimeout(() => setOpenAt(i), reduce ? 0 : 1300);
    return () => clearTimeout(id);
  }, [i]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!open) return setOpen();
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (i + 1 < drops.length) next();
      else if (single) onDone();
      else onAgain();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  useEffect(() => {
    if (!open || !drop) return;
    revealedAt.current = performance.now();
    sfx.reveal(drop.rarity);
  }, [open, i]);

  if (!drop) return null;
  const item = itemById.get(drop.item);
  const last = i + 1 >= drops.length;
  return (
    // While a box shakes, a click anywhere opens it.
    <div class="panel run-card stack box-stage" onClick={open ? undefined : setOpen}>
      {drop.bonus && <div class="banner">{t("results.firstClear")}</div>}
      {drop.source && (
        <div class="banner">{t(drop.source === "goal" ? "daily.goalDone" : "daily.crate")}</div>
      )}
      {!open ? (
        <div
          class={`box ${reduce ? "" : "shake"}`}
          style={{ background: tierColour(drop.tierId) }}
          aria-label={t("box.opening")}
        >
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
          {last && single ? (
            <button class="btn primary big" onClick={onDone} autoFocus>
              {t("box.done")}
            </button>
          ) : last ? (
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
            <button class="btn good big" onClick={next} autoFocus>
              {t("box.next")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
