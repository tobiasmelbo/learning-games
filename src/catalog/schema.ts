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
   * would sink in.
   */
  top: z.number().gt(0).lt(1).optional(),
  /**
   * Conveyors: the way the belt carries what stands on it, at rot 0 (turned
   * with the piece). Walkers and hoppers on it move slowly along.
   */
  belt: Dir.optional(),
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
