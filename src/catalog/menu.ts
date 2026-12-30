// The build menu's tabs (DECISIONS.md 125): what you build with, not the
// catalog's categories, which say how a thing behaves (a figure walks, an
// animal grazes, a vehicle drives) and would put the castle in three tabs
// and arcade machines with gravestones.

import type { Item } from "./schema";

export const MENU_TABS = [
  "ground",
  "walls",
  "castle",
  "buildings",
  "furniture",
  "fun",
  "things",
  "nature",
  "figures",
  "animals",
  "vehicles",
] as const;
export type MenuTab = (typeof MENU_TABS)[number];

/** The castle and what goes with it: walls, towers, gate, siege machines. */
export const CASTLE = new Set([
  "fantasy.castle_wall",
  "fantasy.castle_wall_corner",
  "fantasy.castle_stairs",
  "fantasy.castle_gate",
  "fantasy.castle_bridge",
  "fantasy.stone_tower",
  "fantasy.tower_arch",
  "fantasy.tower_base",
  "fantasy.tower_mid",
  "fantasy.tower_window",
  "fantasy.tower_door",
  "fantasy.tower_battlement",
  "fantasy.tower_roof",
  "fantasy.wall_torch",
  "fantasy.flag",
  "fantasy.banner",
  "fantasy.catapult",
  "fantasy.trebuchet",
  "fantasy.ballista",
  "fantasy.cannon",
  "fantasy.weapon_rack",
  "fantasy.archery_target",
]);

/** Things to play with: arcade machines and the like. */
export const FUN = new Set([
  "city.air_hockey",
  "city.arcade_machine",
  "city.basketball_game",
  "city.claw_machine",
  "city.dance_machine",
  "city.pinball",
  "city.prize_wheel",
  "city.gacha_machine",
  "basic.spring",
]);

/** Which tab of the build menu an item is in. */
export function menuTab(item: Pick<Item, "id" | "family" | "category">): MenuTab {
  if (CASTLE.has(item.id)) return "castle";
  if (FUN.has(item.id)) return "fun";
  switch (item.category) {
    case "block":
    case "slope":
    case "floor":
      return "ground";
    case "wall":
      return "walls";
    case "building":
      return "buildings";
    case "nature":
      return "nature";
    case "character":
      return "figures";
    case "creature":
      return "animals";
    case "vehicle":
      return "vehicles";
    case "prop":
      // Home things, but not the giant food.
      return item.family === "home" && !item.id.startsWith("home.giant_") ? "furniture" : "things";
  }
}
