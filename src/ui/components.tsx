import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import type { Item } from "../catalog/schema";
import { t } from "../i18n";
import { Icon } from "./icons";

export function Modal({
  children,
  onClose,
  label,
}: {
  children: ComponentChildren;
  onClose?: () => void;
  label: string;
}) {
  useEffect(() => {
    if (!onClose) return;
    // Capture phase, so the window under this dialog doesn't also close on Esc.
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, [onClose]);
  return (
    <div class="modal-back" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div class="panel modal" role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

export const RarityTag = ({ rarity }: { rarity: Item["rarity"] }) => (
  <span class={`tag rarity ${rarity}`}>{t(`rarity.${rarity}`)}</span>
);

/** Display name of an item (i18n: items.<id>.name). */
export const itemName = (id: string): string => t(`items.${id}.name`);

export type TerrainKind = "road" | "water" | "air" | "land";

/**
 * Where an item goes or what it's for: road floors (catalog `terrain:
 * "road"`) and movers by their `movement`: drivers on roads, boats and fish
 * in water, flyers in the air, walkers and hoppers on land.
 */
export function terrainKind(item: Item): TerrainKind | null {
  switch (item.movement) {
    case "drive":
      return "road";
    case "sail":
    case "swim":
      return "water";
    case "fly":
      return "air";
    case "walk":
    case "hop":
      return "land";
  }
  return item.terrain === "road" ? "road" : null;
}

/** The badge's explanation: a road floor, or what a mover travels on. */
export const terrainHint = (item: Item): string | null => {
  const k = terrainKind(item);
  if (!k) return null;
  return item.movement ? t(`collection.moves.${k}`) : t("collection.roadHint");
};

/**
 * A small sign in a corner of the item's card (the card must be
 * `position: relative`): road, water, air or land, as `terrainKind`.
 */
export function TerrainBadge({ item }: { item: Item }) {
  const k = terrainKind(item);
  if (!k) return null;
  const hint = terrainHint(item)!;
  return (
    <span class={`road-badge ${k}`} title={hint} aria-label={hint} role="img">
      <Icon name={k} size={14} />
    </span>
  );
}
