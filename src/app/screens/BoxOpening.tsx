import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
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
import { reduceMotion } from "../../ui/motion";
import type { Rarity } from "../../catalog/schema";
import { Thumb } from "../../ui/Thumb";

const RUSH_MS = 1500;

const RARITIES: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary"];

/** A box's tier, 1–5, from its id ("maths.d3", "typing.t4"); 0 for the daily crate. */
export function tierNumber(tierId: string): number {
  if (tierId === "daily.crate") return 0;
  return Math.min(5, Math.max(1, Number(tierId.match(/(\d+)$/)?.[1] ?? 1)));
}

/** The tier as stars (a crown for the daily crate) on the closed box. Not on the find (DECISIONS.md 123). */
function TierMark({ tierId, class: cls = "" }: { tierId: string; class?: string }) {
  const n = tierNumber(tierId);
  return (
    <span
      class={`tier-mark ${cls}`}
      style={{ "--tc": tierColour(tierId) } as Record<string, string>}
      role="img"
      aria-label={n ? t("box.tier", { n }) : t("daily.crate")}
    >
      {n ? "★".repeat(n) : "👑"}
    </span>
  );
}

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
  const reduce = reduceMotion(save.settings.reducedMotion);
  const box = drops[i];
  // The opened box (with "new to you"), once its lid is off.
  const [opened, setOpened] = useState<Record<string, BoxDrop>>({});
  const drop = box ? (opened[box.id] ?? { ...box, isNew: false }) : undefined;
  // "Open all": every box left opened at once, shown together.
  const [all, setAll] = useState(false);
  const left = drops.length - i - (open ? 1 : 0);

  useEffect(() => {
    if (!open || !box || opened[box.id]) return;
    let got: BoxDrop | null = null;
    updateSave((s) => void (got = openBox(s, box.id)));
    // Null if it was opened elsewhere already: show it, just not as new.
    const shown: BoxDrop = got ?? { ...box, isNew: false };
    setOpened((o) => ({ ...o, [box.id]: shown }));
  }, [open, i]);

  // Clicking on quickly (within RUSH_MS of a reveal) opens the next box at
  // once, with no shake: going through a pile of boxes stays snappy. Timed
  // from when the click or key happened, not when it's handled: a slow PC
  // can be busy drawing the new model for a while after a reveal.
  const revealedAt = useRef(-Infinity);
  const next = (e?: Event) => {
    const rush = (e?.timeStamp ?? performance.now()) - revealedAt.current < RUSH_MS;
    setI(i + 1);
    if (rush) setOpenAt(i + 1);
  };

  useEffect(() => {
    if (openAt === i) return; // rushed: already open
    if (!reduce) sfx.rattle();
    const id = setTimeout(() => setOpenAt(i), reduce ? 0 : 1300);
    return () => clearTimeout(id);
  }, [i]);

  const openAll = () => {
    const rest = drops.slice(open ? i + 1 : i).filter((b) => !opened[b.id]);
    const got: Record<string, BoxDrop> = {};
    updateSave((s) => {
      for (const b of rest) got[b.id] = openBox(s, b.id) ?? { ...b, isNew: false };
    });
    setOpened((o) => ({ ...o, ...got }));
    setAll(true);
    const best = Math.max(...rest.map((b) => RARITIES.indexOf(b.rarity)));
    if (best >= 0) sfx.reveal(RARITIES[best]!);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (all) {
        if (e.key !== "Enter") return;
        e.preventDefault();
        return single ? onDone() : onAgain();
      }
      if (!open) return setOpen();
      if ((e.key === "a" || e.key === "A") && left >= 2) return openAll();
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (i + 1 < drops.length) next(e);
      else if (single) onDone();
      else onAgain();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  // As soon as the reveal is in the page: an effect waits for the next frame,
  // and on a slow PC a quick click can come first.
  useLayoutEffect(() => {
    if (open && drop) revealedAt.current = performance.now();
  }, [open, i]);
  useEffect(() => {
    if (open && drop) sfx.reveal(drop.rarity);
  }, [open, i]);

  if (!drop) return null;
  const item = itemById.get(drop.item);
  const last = all || i + 1 >= drops.length;
  const finish = last && (
    <div class="row" style={{ justifyContent: "center" }}>
      {single ? (
        <button class="btn primary big" onClick={onDone} autoFocus>
          {t("box.done")}
        </button>
      ) : (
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
      )}
    </div>
  );
  // The row of boxes: waiting ones in their tier's colour, opened ones as what they held.
  const queue = drops.length > 1 && (
    <div class="box-queue" aria-hidden="true">
      {drops.map((b, k) => {
        const got = opened[b.id];
        const it = got && (k < i || all || (k === i && open)) ? itemById.get(got.item) : undefined;
        return it ? (
          <span key={`o${k}`} class={`q-item rarity ${got!.rarity}`} title={itemName(it.id)}>
            <Thumb item={it} size={34} />
          </span>
        ) : (
          <span
            key={`b${k}`}
            class={`q-box ${k === i ? "now" : ""}`}
            style={{ background: tierColour(b.tierId) }}
          >
            {tierNumber(b.tierId) || "👑"}
          </span>
        );
      })}
    </div>
  );

  if (all) {
    // Best first; within a rarity, in the order they came.
    const finds = drops
      .map((b, k) => ({ d: opened[b.id] ?? { ...b, isNew: false }, k }))
      .sort((a, b) => RARITIES.indexOf(b.d.rarity) - RARITIES.indexOf(a.d.rarity) || a.k - b.k);
    return (
      <div class="panel run-card stack box-stage all">
        {queue}
        <h2 style={{ margin: 0 }}>{t("box.finds", { count: drops.length })}</h2>
        <div class="finds">
          {finds.map(({ d, k }, n) => {
            const it = itemById.get(d.item);
            if (!it) return null;
            return (
              <div
                key={k}
                class={`find rarity ${d.rarity}`}
                style={{ "--delay": `${reduce ? 0 : Math.min(n, 20) * 45}ms` } as Record<string, string>}
              >
                <Thumb item={it} size={72} />
                <b class="find-name">
                  {itemName(it.id)} {d.qty > 1 && <span class="muted">× {d.qty}</span>}
                </b>
                <span class="row" style={{ justifyContent: "center", gap: 4 }}>
                  {d.isNew && <span class="tag new">{t("box.new")}</span>}
                  <RarityTag rarity={d.rarity} />
                </span>
              </div>
            );
          })}
        </div>
        {finish}
      </div>
    );
  }

  return (
    // While a box shakes, a click anywhere opens it.
    <div class="panel run-card stack box-stage" onClick={open ? undefined : setOpen}>
      {queue}
      {drop.bonus && <div class="banner">{t("results.firstClear")}</div>}
      {drop.source && (
        <div class="banner">{t(drop.source === "goal" ? "daily.goalDone" : "daily.crate")}</div>
      )}
      {!open ? (
        <div
          key={i}
          class={`box rarity ${drop.rarity} ${reduce ? "" : "shake"}`}
          style={{ background: tierColour(drop.tierId) }}
          aria-label={t("box.opening")}
        >
          <div class="lid" />
          {/* A rare or better find shows through the gap under the lid as it shakes. */}
          <div class="seam" />
          <TierMark tierId={drop.tierId} class="on-box" />
        </div>
      ) : (
        item && (
          <div key={`r${i}`} class={`reveal rarity ${drop.rarity}`}>
            <div class="rays" />
            <div class="glow" />
            {!reduce && <Burst rarity={drop.rarity} tierId={drop.tierId} />}
            <Turntable item={item} spin={!reduce} />
            <div class="row reveal-tags" style={{ justifyContent: "center" }}>
              {drop.isNew && <span class="tag new">{t("box.new")}</span>}
              <RarityTag rarity={drop.rarity} />
              {drop.pity && <span class="tag">{t("box.pity")}</span>}
            </div>
            <h2 class="reveal-name">
              {itemName(item.id)} {drop.qty > 1 && <span class="muted">× {drop.qty}</span>}
            </h2>
          </div>
        )
      )}
      {open &&
        (last ? (
          finish
        ) : (
          <div class="row" style={{ justifyContent: "center" }}>
            <button class="btn good big" onClick={(e) => next(e)} autoFocus>
              {t("box.next")}
            </button>
            {left >= 2 && (
              <button class="btn big" onClick={openAll}>
                {t("box.openAll", { n: left })}
              </button>
            )}
          </div>
        ))}
    </div>
  );
}

/** Confetti pieces by rarity: none for the everyday, a shower for the legendary. */
const CONFETTI: Record<Rarity, number> = { common: 0, uncommon: 6, rare: 12, epic: 18, legendary: 28 };

/**
 * The moment a box opens: the box splitting, a flash, its lid flying off and, for the rarer
 * finds, confetti in the rarity's colour. Decoration only (left out when
 * animations are off).
 */
function Burst({ rarity, tierId }: { rarity: Rarity; tierId: string }) {
  const n = CONFETTI[rarity];
  const box = tierColour(tierId);
  const stars = tierNumber(tierId);
  return (
    <div class="burst" aria-hidden="true">
      {/* The box itself, in its tier's colour with its stars, splits and falls
          away: even a box opened at once shows what tier it was. */}
      <div class="half l" style={{ background: box }}>
        <span>{stars ? "★".repeat(stars) : "👑"}</span>
      </div>
      <div class="half r" style={{ background: box }} />
      <div class="flash" />
      <div class="lid-fly" style={{ background: box }} />
      {Array.from({ length: n }, (_, k) => {
        // Spread evenly round a circle, each a little off, steady per piece.
        const a = (k / n) * Math.PI * 2 + Math.sin(k * 12.9) * 0.3;
        const d = 130 + ((k * 37) % 70);
        return (
          <i
            key={k}
            style={
              {
                "--dx": `${Math.round(Math.cos(a) * d)}px`,
                "--dy": `${Math.round(Math.sin(a) * d * 0.8 - 40)}px`,
                "--rot": `${(k * 97) % 360}deg`,
                "--delay": `${(k % 5) * 25}ms`,
                background: k % 3 === 2 ? "#fff" : k % 3 === 1 ? box : "var(--rc)",
              } as Record<string, string>
            }
          />
        );
      })}
    </div>
  );
}
