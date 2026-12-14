import { z } from "zod";

// Save schema v1 (DESIGN.md §11.2). Change it only together with a migration.

export const SCHEMA_VERSION = 1;
export const GAMES = ["maths", "elements", "typing", "target"] as const;
export type GameId = (typeof GAMES)[number];

export const WORLD_SIZE = { x: 32, y: 12, z: 32 } as const;
export const MAX_WORLDS = 5;

const SkillStat = z.object({ seen: z.number(), wrong: z.number(), avgMs: z.number() });
export type SkillStat = z.infer<typeof SkillStat>;

const GameProgress = z.object({
  unlocked: z.number().int().min(1),
  firstClears: z.array(z.number().int()),
  best: z.record(z.string(), z.object({ score: z.number(), timeMs: z.number().optional(), at: z.string() })),
  stats: z.object({
    played: z.number(),
    cleared: z.number(),
    playTimeMs: z.number(),
    boxesByTier: z.record(z.string(), z.number()),
    dropsByRarity: z.record(z.string(), z.number()),
  }),
});
export type GameProgress = z.infer<typeof GameProgress>;

export const PieceSchema = z.object({
  item: z.string(),
  x: z.number().int(),
  y: z.number().int(),
  z: z.number().int(),
  rot: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  edge: z.enum(["n", "e", "s", "w"]).optional(),
});
export type Piece = z.infer<typeof PieceSchema>;

export const WorldSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  size: z.object({ x: z.number().int(), y: z.number().int(), z: z.number().int() }),
  pieces: z.array(PieceSchema),
});
export type World = z.infer<typeof WorldSchema>;

const RoundLog = z.object({
  game: z.string(),
  difficulty: z.number(),
  tierId: z.string(),
  at: z.string(),
  cleared: z.boolean(),
  score: z.number(),
  drop: z.object({ item: z.string(), qty: z.number(), rarity: z.string() }).optional(),
});
export type RoundLog = z.infer<typeof RoundLog>;

const DailyState = z.object({
  date: z.string(),
  puzzle: z.object({ guesses: z.array(z.string()), solved: z.boolean() }),
  goals: z.array(z.object({ id: z.string(), progress: z.number(), done: z.boolean() })),
});

export const SaveSchema = z.object({
  schema: z.literal(SCHEMA_VERSION),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastExportAt: z.string().optional(),
  settings: z.object({
    locale: z.string(),
    sound: z.boolean(),
    music: z.boolean(),
    reducedMotion: z.enum(["system", "on", "off"]),
    shadows: z.boolean(),
  }),
  inventory: z.record(z.string(), z.number().int().min(0)),
  discovered: z.record(z.string(), z.string()),
  worlds: z.array(WorldSchema),
  activeWorldId: z.string(),
  loot: z.object({ pity: z.record(z.string(), z.number().int().min(0)) }),
  games: z.object({
    maths: GameProgress.extend({ mastery: z.record(z.string(), SkillStat) }),
    elements: GameProgress.extend({ leitner: z.record(z.string(), z.number().int().min(1).max(5)) }),
    typing: GameProgress.extend({ keyStats: z.record(z.string(), SkillStat) }),
    target: GameProgress.extend({ mastery: z.record(z.string(), SkillStat) }),
  }),
  daily: DailyState,
  history: z.array(RoundLog),
});
export type Save = z.infer<typeof SaveSchema>;

export const HISTORY_CAP = 200;

const emptyProgress = (): GameProgress => ({
  unlocked: 1,
  firstClears: [],
  best: {},
  stats: { played: 0, cleared: 0, playTimeMs: 0, boxesByTier: {}, dropsByRarity: {} },
});

export const newId = (): string =>
  typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Math.random().toString(36).slice(2);

export function newWorld(name: string, now = new Date().toISOString()): World {
  return { id: newId(), name, createdAt: now, size: { ...WORLD_SIZE }, pieces: [] };
}

// TODO(design): starter kit contents are [OPEN] (DESIGN.md §5).
export const STARTER_KIT: Record<string, number> = {
  "basic.block_grass": 12,
  "nature.rock_block": 6,
  "nature.path_straight": 4,
  "nature.tree": 2,
  "nature.flower_red": 3,
};

export function newSave(locale = "en", now = new Date().toISOString()): Save {
  const world = newWorld("World 1", now);
  return {
    schema: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    settings: { locale, sound: true, music: false, reducedMotion: "system", shadows: true },
    inventory: { ...STARTER_KIT },
    discovered: Object.fromEntries(Object.keys(STARTER_KIT).map((k) => [k, now])),
    worlds: [world],
    activeWorldId: world.id,
    loot: { pity: {} },
    games: {
      maths: { ...emptyProgress(), mastery: {} },
      elements: { ...emptyProgress(), leitner: {} },
      typing: { ...emptyProgress(), keyStats: {} },
      target: { ...emptyProgress(), mastery: {} },
    },
    daily: { date: "", puzzle: { guesses: [], solved: false }, goals: [] },
    history: [],
  };
}
