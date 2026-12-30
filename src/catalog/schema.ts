import { z } from "zod";

// Data formats from DESIGN.md §6.3 and §7.2. Kept in sync with the picker's validation.

export const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"] as const;
export type Rarity = (typeof RARITIES)[number];
export const rarityRank = (r: Rarity): number => RARITIES.indexOf(r);

export const CATEGORIES = [
  "block",
  "slope",
  "wall",
  "floor",
  "building",
  "nature",
  "prop",
  "character",
  "creature",
  "vehicle",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const SHAPES = [
  "block",
  "slope",
  "floor",
  "wall",
  "prop",
  "decor",
  "passage",
  "creature",
  "character",
  "vehicle",
] as const;
export type Shape = (typeof SHAPES)[number];

const Dir = z.enum(["n", "e", "s", "w"]);

export const ItemSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]+\.[a-z0-9_]+$/),
  family: z.string(),
  category: z.enum(CATEGORIES),
  shape: z.enum(SHAPES),
  size: z.tuple([z.number().int().min(1), z.number().int().min(1), z.number().int().min(1)]),
  rarity: z.enum(RARITIES),
  model: z.string(),
  kit: z.string(),
  stack: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
  movement: z.enum(["walk", "hop", "fly", "drive", "sail", "swim"]).optional(),
  terrain: z.enum(["road", "path", "water", "river"]).optional(),
  /**
   * Road tiles: the sides the road opens to at rot 0 ("ns" straight, "es"
   * corner, "nesw" crossing). Vehicles only drive between cells whose
   * openings meet (§10.5); build mode draws them (§10.8).
   */
  exits: z
    .string()
    .regex(/^n?e?s?w?$/)
    .min(1)
    .optional(),
  /**
   * Which way the model's front points, when it isn't +Z (the way movers
   * walk and the default for Kenney kits). The space kit's movers face -Z.
   */
  forward: z.enum(["+z", "-z"]).optional(),
  uphill: Dir.optional(),
  through: z.enum(["ns", "ew", "both"]).optional(),
  clearance: z.number().int().min(1).optional(),
  /** False for props nothing should stand on (trees, lamps, gravestones); default true. */
  standOn: z.boolean().optional(),
  /** Times the kit's scale, for one model drawn bigger or smaller than its kit (the planet table). */
  scale: z.number().positive().optional(),
  /** Stretch the model to its cells' full height, so pieces stack flush (the rocket fins). */
  fill: z.boolean().optional(),
  /**
   * A floor raised above its cell's bottom, in cells (the conveyor's belt is
   * 0.4 high): movers stand on it, and nothing else goes in its cell, as it
   * would sink in. On a prop or block: how high its model is, where movers
   * stand on it (a sofa 0.46; scripts/model_tops.py writes these).
   */
  top: z.number().gt(0).lt(4).optional(),
  /** A flat roof at the top of its cells: anything can be built on it, as on a block (the hangar). */
  roof: z.boolean().optional(),
  /** A spring: what lands on it is thrown this many cells up, with a boing (DECISIONS.md 90). */
  bounce: z.number().positive().max(4).optional(),
  /**
   * Conveyors: the way the belt carries what stands on it, at rot 0 (turned
   * with the piece). Walkers and hoppers on it move slowly along.
   */
  belt: Dir.optional(),
  /**
   * Belongs on water: placed only on water cells, floating on the surface
   * (a water lily, a buoy). A prop there blocks boats and swimmers; decor
   * (the lily) doesn't.
   */
  water: z.boolean().optional(),
  /**
   * Where the model's middle is in x and z, in model units, when its bounding
   * box would put it off the line (a log wall with a wreath on one face is
   * deeper on that side). Walls are centred on their edge by this point.
   */
  centre: z.tuple([z.number(), z.number()]).optional(),
  /**
   * How far above its cell's floor the model's lowest point is drawn: a
   * torch hangs on a wall at about half a level, not on the floor.
   */
  lift: z.number().min(0).max(1).optional(),
  /**
   * false: can't be jumped onto from beside it (castle walls, towers, the
   * mausoleum). It is reached by stairs or a slope, and once up there it can
   * be walked along. A passage with it has a deck to walk over. A slope
   * with it (the castle stairs) is only walked up from its low end, not
   * jumped onto from beside it (DECISIONS.md 137).
   */
  climb: z.boolean().optional(),
  /**
   * A table to put things on (tables, crates, barrels): a prop or decor can
   * go in the cell above, and is drawn standing on the model's top.
   */
  surface: z.boolean().optional(),
  retired: z.boolean().optional(),
});
export type Item = z.infer<typeof ItemSchema>;

export const CatalogSchema = z.object({ version: z.literal(1), items: z.array(ItemSchema) });

export const KitsSchema = z.object({
  version: z.literal(1),
  kits: z.record(z.string(), z.object({ scale: z.number().positive() })),
});

const Weights = z.partialRecord(z.enum(RARITIES), z.number().min(0));

export const DropTableSchema = z.object({
  game: z.string(),
  families: z.array(z.string()),
  include: z.array(z.string()),
  pity: z.object({ rarity: z.enum(RARITIES), after: z.number().int().min(1) }).optional(),
  tiers: z.array(z.object({ id: z.string(), minScore: z.number().optional(), weights: Weights })).min(1),
});
export type DropTable = z.infer<typeof DropTableSchema>;
export type Tier = DropTable["tiers"][number];
