// Items taken out of the catalog, and the item that takes each one's place
// in a save (DECISIONS.md 83). Applied whenever a save is read, so pieces
// already built stay in the world and none of the player's items are lost.
// No schema bump: a save without these ids is unchanged.

import type { Save } from "./schema";

/** Removed item id → the item that replaces it. */
export const REPLACED: Readonly<Record<string, string>> = {
  // Two benches were one too many: the smaller (the park bench) stays, as "Bench".
  "winter.bench": "spooky.bench",
  // Plank fence and fence were the same thing.
  "nature.fence_planks": "nature.fence",
  // The banner tower went; the banner, now on a stand, is the nearest thing.
  "city.banner_tower": "fantasy.banner",
  // The one-piece castle tower went (DECISIONS.md 87): towers are built from
  // a base, walls and a top. Its base takes its place.
  "fantasy.tower": "fantasy.tower_base",
  // Your notes of 2026-12-25 (DECISIONS.md 90): the key went (the jewel is
  // the nearest pick-up thing), and one jack-o'-lantern is enough.
  "basic.key": "basic.jewel",
  "spooky.jack_o_lantern_tall": "spooky.jack_o_lantern",
  // The long list of 2026-12-25 (DECISIONS.md 91): one tower roof, one bush;
  // the rest to the nearest kept thing.
  "fantasy.tower_roof_high": "fantasy.tower_roof",
  "fantasy.tower_roof_round": "fantasy.tower_roof",
  "tech.hopper": "tech.crate_large",
  "basic.bomb": "basic.barrel",
  "winter.wreath": "winter.present_red",
  "fantasy.flag_pirate": "fantasy.flag",
  "basic.coin_gold": "basic.jewel",
  "basic.heart": "basic.star",
  "nature.pot": "basic.barrel",
  "nature.firewood": "nature.log_stack",
  "nature.bush": "nature.bush_large",
  "home.bunk_bed": "home.bed",
};

const swap = (id: string): string => REPLACED[id] ?? id;

/** Changes every removed item in `save` into its replacement, in place. Returns whether anything changed. */
export function replaceRemoved(save: Save): boolean {
  let changed = false;
  const old = (id: string) => id in REPLACED;
  for (const w of save.worlds)
    for (const p of w.pieces)
      if (old(p.item)) {
        p.item = swap(p.item);
        changed = true;
      }
  for (const [id, n] of Object.entries(save.inventory))
    if (old(id)) {
      delete save.inventory[id];
      save.inventory[swap(id)] = (save.inventory[swap(id)] ?? 0) + n;
      changed = true;
    }
  for (const [id, at] of Object.entries(save.discovered))
    if (old(id)) {
      delete save.discovered[id];
      const to = swap(id);
      const had = save.discovered[to];
      save.discovered[to] = had && had < at ? had : at;
      changed = true;
    }
  for (const b of save.boxes)
    if (old(b.item)) {
      b.item = swap(b.item);
      changed = true;
    }
  for (const h of save.history)
    if (h.drop && old(h.drop.item)) {
      h.drop.item = swap(h.drop.item);
      changed = true;
    }
  return changed;
}
