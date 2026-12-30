"""Rarities and drop amounts by rule (DECISIONS.md 94, step 4).

    python scripts/rarity_rules.py [--dry]      then: npm run balance-tables

The rules, from the user's notes ("unique, interactable blocks should be
quite scarce, basic building items given more freely"; animals, creatures
and vehicles one at a time):

- Movers (animals, figures, vehicles): their rarity as it is, 1 at a time.
- Usable or moving pieces (machines, seats, beds, chests, springs, siege
  engines…): rare, 1. Showpieces among them: epic, 1.
- Unique showpieces that aren't used (statues, the hangar, the mausoleum):
  rare or epic, 1.
- Basic building pieces (blocks, floors, walls, slopes, tower and module
  parts): common, 3–6; their special variants (doors, windows, corners,
  crossings): uncommon, 2–4; one-off parts (a gate, a roof): as listed.
- Small nature (flowers, grass, crops): common, 2–5. Trees: common, 1–2;
  special trees uncommon or rare.
- Plain props: common, 1–3; fancier ones uncommon, 1–2.

Run again after adding items: anything new falls under a rule; the lists
below are only for the pieces a rule can't tell by its category.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Used by figures, or moving on their own: scarce.
USABLE = {
    "basic.chest", "fantasy.treasure_chest", "basic.spring",
    "city.air_hockey", "city.arcade_machine", "city.basketball_game", "city.cash_register",
    "city.gacha_machine", "city.pinball", "city.vending_machine", "city.prize_wheel",
    "fantasy.ballista", "fantasy.cannon", "fantasy.potion", "fantasy.weapon_rack",
    "nature.anvil", "nature.camp_tent", "nature.campfire",
    "home.tv", "home.fridge", "home.stove", "home.sofa", "home.armchair", "home.bed",
    "home.bed_double", "home.toilet", "spooky.bench",
    "tech.robot_arm", "space.planet_table", "space.satellite_dish", "winter.christmas_tree",
}
EPIC = {
    "city.claw_machine", "city.dance_machine", "fantasy.catapult", "fantasy.trebuchet",
    "space.hangar", "spooky.crypt_large", "fantasy.stone_tower", "fantasy.statue",
    "nature.stone_head", "basic.star", "home.giant_cake",
}
# One of a kind, not used: rare, 1.
RARE_ONE = {
    "basic.jewel", "fantasy.trophy", "spooky.altar", "spooky.crypt", "nature.column",
    "nature.obelisk", "nature.rock_arch", "nature.tent", "fantasy.castle_gate",
    "fantasy.castle_bridge", "fantasy.tower_arch", "space.rocket_middle", "space.rocket_top",
    "nature.tree_autumn_large", "nature.tree_plateau", "home.giant_ice_cream",
}
# A little special: uncommon, 1–2.
UNCOMMON_FEW = {
    "basic.crate_strong", "city.light_post", "fantasy.flag", "fantasy.archery_target",
    "fantasy.wall_torch", "home.bathtub", "home.giant_burger", "home.giant_donut",
    "home.giant_watermelon", "spooky.coffin", "spooky.gravestone_fancy", "spooky.lamp",
    "spooky.lantern", "winter.lantern", "winter.sled", "winter.snowman_hat", "space.computer",
    "nature.fence_gate", "fantasy.tower_roof", "space.rocket_base", "space.rocket_fuel",
    "basic.arch", "city.grandstand", "nature.bridge_wood", "fantasy.castle_stairs",
    "nature.cactus", "nature.lily", "nature.rock_tall", "nature.stone_tall", "nature.palm_tall",
    "nature.tree_oak", "nature.tree_palm", "nature.tree_autumn", "nature.tree_pine_snow",
    "nature.tree_snow", "spooky.tree_crooked_autumn", "fantasy.tree_large", "fantasy.rocks",
    "space.crystals", "home.table_round", "tech.solar_panel",
}
# Building pieces' variants: uncommon, 2–4.
BUILD_VARIANT = re.compile(
    r"(door|window|wall_corner|crossing|cross|split|large|tall|long_|battlement|wreath|steps|hill"
    r"|corridor)"
)
SMALL_NATURE = re.compile(r"(flower|grass|carrot|corn|wheat|mushroom|pumpkin|crater|snow_pile|stump)")
# Floors that are furnishings, not building: common, 1–2.
FURNISHING = {"home.rug_round"}


def rule(it) -> tuple[str, list[int]]:
    i = it["id"]
    if it.get("movement"):
        return it["rarity"], [1, 1]
    if i in EPIC:
        return "epic", [1, 1]
    if i in USABLE or i in RARE_ONE:
        return "rare", [1, 1]
    if i in UNCOMMON_FEW:
        return "uncommon", [1, 2]
    if i in FURNISHING:
        return "common", [1, 2]
    cat = it["category"]
    if cat in ("block", "floor", "wall", "slope", "building"):
        return ("uncommon", [2, 4]) if BUILD_VARIANT.search(i.split(".", 1)[1]) else ("common", [3, 6])
    if cat == "nature":
        if SMALL_NATURE.search(i.split(".", 1)[1]):
            return "common", [2, 5]
        return "common", [1, 2]
    return "common", [1, 3]


def main(dry: bool):
    p = ROOT / "data/items.json"
    doc = json.loads(p.read_text(encoding="utf8"))
    items = doc if isinstance(doc, list) else doc["items"]
    n = 0
    for it in items:
        rarity, stack = rule(it)
        if (rarity, stack) != (it["rarity"], it["stack"]):
            n += 1
            print(f"{it['id']:32s} {it['rarity']:9s} {it['stack']} -> {rarity:9s} {stack}")
            it["rarity"], it["stack"] = rarity, stack
    print(f"{n} changed")
    if not dry:
        p.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    main("--dry" in sys.argv)
