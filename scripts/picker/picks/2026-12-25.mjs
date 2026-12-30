// Castle round, tagged by Claude on 2026-12-25 (DECISIONS.md 87), from the
// user's castle testing. Applied with scripts/picker/autotag.mjs.
// Each pick: [kit/model, id, category, shape, rarity, en name, nb name, extra?]
// The gate and the wall torch are built by scripts/make_castle.py (they
// combine or add to kit models), not picked here.

// Castle walls are 1.31 high with their walkway at 1.22: one level, the
// model squeezed to fit it, so the walkway lines up with a block's top.
const oneLevel = { size: [1, 1, 1], fill: true };

export const PICKS = [
  [
    "castle/wall-corner",
    "fantasy.castle_wall_corner",
    "wall",
    "block",
    "uncommon",
    "Castle wall corner",
    "Murhjørne",
    oneLevel,
  ],
  [
    "castle/wall-narrow-stairs",
    "fantasy.castle_stairs",
    "slope",
    "slope",
    "uncommon",
    "Castle stairs",
    "Murtrapp",
    oneLevel,
  ],
  ["castle/tower-square-mid", "fantasy.tower_mid", "building", "block", "common", "Tower wall", "Tårnmur"],
];
