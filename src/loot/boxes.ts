// The box pile (DESIGN.md §7.6): boxes are kept when earned and opened
// later. Pure; works on a mutable save draft.

import type { Drop } from "./roll";
import { newId, type PendingBox, type Save } from "../storage/schema";

/** A box being shown: the kept box plus whether its item is new to you (known when opened). */
export interface BoxDrop extends PendingBox {
  isNew: boolean;
}

/** Keeps a rolled drop as an unopened box and returns it. */
export function keepBox(
  draft: Save,
  drop: Drop,
  tierId: string,
  now: string,
  extra: { bonus?: boolean; source?: PendingBox["source"] } = {},
): PendingBox {
  const box: PendingBox = {
    id: newId(),
    tierId,
    item: drop.item,
    qty: drop.qty,
    rarity: drop.rarity,
    pity: drop.pity,
    bonus: extra.bonus ?? false,
    ...(extra.source ? { source: extra.source } : {}),
    at: now,
  };
  draft.boxes.push(box);
  return box;
}

/** Opens a kept box: its item goes to the inventory. Null if it's gone (opened already). */
export function openBox(draft: Save, id: string, now = new Date().toISOString()): BoxDrop | null {
  const i = draft.boxes.findIndex((b) => b.id === id);
  if (i < 0) return null;
  const [box] = draft.boxes.splice(i, 1);
  const isNew = !draft.discovered[box!.item];
  if (isNew) draft.discovered[box!.item] = now;
  draft.inventory[box!.item] = (draft.inventory[box!.item] ?? 0) + box!.qty;
  return { ...box!, isNew };
}
