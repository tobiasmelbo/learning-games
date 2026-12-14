import { z } from "zod";

// Data formats from DESIGN.md §6.3 and §7.2. Kept in sync with the picker's validation.

export const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"] as const;
export type Rarity = (typeof RARITIES)[number];
export const rarityRank = (r: Rarity): number => RARITIES.indexOf(r);

export const CATEGORIES = [
  "block", "slope", "wall", "floor", "building", "nature", "prop", "character", "creature", "vehicle",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const SHAPES = [
  "block", "slope", "floor", "wall", "prop", "decor", "passage", "creature", "character", "vehicle",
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
  uphill: Dir.optional(),
  through: z.enum(["ns", "ew", "both"]).optional(),
  clearance: z.number().int().min(1).optional(),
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
