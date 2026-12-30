import { z } from "zod";
import { RARITIES } from "../catalog/schema";
import { GROUND_PATTERN, starterGround } from "../hub/ground";

// Save schema v2 (DESIGN.md §11.2). Change it only together with a migration.
// v2: worlds have paintable ground (§10.8); v1 saves start fresh (user's choice).

export const SCHEMA_VERSION = 2;
export const GAMES = [
  "maths",
  "elements",
  "typing",
  "target",
  "magic",
  "griblo",
  "binary",
  "astronomy",
  "advmath",
  "units",
  "cloze",
  "graphs",
] as const;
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

/** A quiz game's record of each kind of question (DECISIONS.md 142): rounds lean toward the weak ones. */
const Weak = z.object({ seen: z.number(), wrong: z.number(), last: z.string().optional() });
const QuizProgress = GameProgress.extend({ weak: z.record(z.string(), Weak).default({}) });
export type QuizProgress = z.infer<typeof QuizProgress>;
/** Which texts a game takes (DECISIONS.md 142): "all", "general" or a course id such as "fysikk-1". */
const Course = z.string().default("all");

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
  /** One character per cell, row by row (z * size.x + x); see src/hub/ground.ts. */
  ground: z.string().regex(GROUND_PATTERN),
});
export type World = z.infer<typeof WorldSchema>;

/**
 * A box earned but not opened yet (§7.6). Its contents were rolled when it
 * was earned (so odds and pity work as before); the item goes to the
 * inventory when it's opened.
 */
const PendingBox = z.object({
  id: z.string(),
  /** Drop-table tier, for the box's colour ("daily.crate" for the daily crate). */
  tierId: z.string(),
  item: z.string(),
  qty: z.number().int().min(1),
  rarity: z.enum(RARITIES),
  pity: z.boolean(),
  /** The first-clear bonus box. */
  bonus: z.boolean(),
  /** Daily rewards: a finished daily goal, or a daily crate. */
  source: z.enum(["goal", "crate"]).optional(),
  at: z.string(),
});
export type PendingBox = z.infer<typeof PendingBox>;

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
  puzzle: z.object({
    guesses: z.array(z.string()),
    solved: z.boolean(),
    // Language the day's word was picked in, set on the first guess (added without a schema bump),
    // so switching language mid-puzzle doesn't swap the answer under the saved guesses.
    locale: z.string().optional(),
  }),
  goals: z.array(z.object({ id: z.string(), progress: z.number(), done: z.boolean() })),
  // Added without a schema bump: older saves get the default.
  stats: z
    .object({ daysPlayed: z.number().int(), puzzlesSolved: z.number().int() })
    .default({ daysPlayed: 0, puzzlesSolved: 0 }),
});

export const SaveSchema = z.object({
  schema: z.literal(SCHEMA_VERSION),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastExportAt: z.string().optional(),
  settings: z.object({
    locale: z.string(),
    sound: z.boolean(),
    /** All sound, 0–1 (Settings slider). Added without a schema bump: older saves get the default. */
    volume: z.number().min(0).max(1).default(0.8),
    music: z.boolean(),
    reducedMotion: z.enum(["system", "on", "off"]),
    shadows: z.boolean(),
    /** "auto" follows the local clock; a number is a fixed hour, 0–24. */
    timeOfDay: z.union([z.literal("auto"), z.number().min(0).max(24)]).default("auto"),
    /** Figures of the two sides fight (DECISIONS.md 135–136). Added without a schema bump. */
    fighting: z.boolean().default(true),
  }),
  inventory: z.record(z.string(), z.number().int().min(0)),
  discovered: z.record(z.string(), z.string()),
  worlds: z.array(WorldSchema),
  activeWorldId: z.string(),
  loot: z.object({ pity: z.record(z.string(), z.number().int().min(0)) }),
  /** Earned boxes waiting to be opened, oldest first. */
  boxes: z.array(PendingBox).default([]),
  games: z.object({
    maths: GameProgress.extend({ mastery: z.record(z.string(), SkillStat) }),
    elements: GameProgress.extend({ leitner: z.record(z.string(), z.number().int().min(1).max(5)) }),
    typing: GameProgress.extend({ keyStats: z.record(z.string(), SkillStat), course: Course }),
    target: GameProgress.extend({ mastery: z.record(z.string(), SkillStat) }),
    // Added without a schema bump (DECISIONS.md 111): older saves get a fresh start.
    magic: GameProgress.default(() => emptyProgress()),
    griblo: GameProgress.default(() => emptyProgress()),
    units: QuizProgress.default(() => ({ ...emptyProgress(), weak: {} })),
    advmath: QuizProgress.default(() => ({ ...emptyProgress(), weak: {} })),
    astronomy: QuizProgress.default(() => ({ ...emptyProgress(), weak: {} })),
    binary: QuizProgress.default(() => ({ ...emptyProgress(), weak: {} })),
    cloze: QuizProgress.extend({ course: Course }).default(() => ({
      ...emptyProgress(),
      weak: {},
      course: "all",
    })),
    graphs: QuizProgress.default(() => ({ ...emptyProgress(), weak: {} })),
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
  return {
    id: newId(),
    name,
    createdAt: now,
    size: { ...WORLD_SIZE },
    pieces: [],
    ground: starterGround(WORLD_SIZE.x, WORLD_SIZE.z),
  };
}

// TODO(design): starter kit contents are [OPEN] (DESIGN.md §5).
export const STARTER_KIT: Record<string, number> = {
  "basic.block_grass": 12,
  "nature.rock_block": 6,
  "nature.fence": 4,
  "nature.tree": 2,
  "nature.flower_red": 3,
};

export function newSave(locale = "en", now = new Date().toISOString()): Save {
  const world = newWorld("World 1", now);
  return {
    schema: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    settings: {
      locale,
      sound: true,
      volume: 0.8,
      music: false,
      reducedMotion: "system",
      shadows: true,
      timeOfDay: "auto",
      fighting: true,
    },
    inventory: { ...STARTER_KIT },
    discovered: Object.fromEntries(Object.keys(STARTER_KIT).map((k) => [k, now])),
    worlds: [world],
    activeWorldId: world.id,
    loot: { pity: {} },
    boxes: [],
    games: {
      maths: { ...emptyProgress(), mastery: {} },
      elements: { ...emptyProgress(), leitner: {} },
      typing: { ...emptyProgress(), keyStats: {}, course: "all" },
      target: { ...emptyProgress(), mastery: {} },
      magic: emptyProgress(),
      griblo: emptyProgress(),
      units: { ...emptyProgress(), weak: {} },
      advmath: { ...emptyProgress(), weak: {} },
      astronomy: { ...emptyProgress(), weak: {} },
      binary: { ...emptyProgress(), weak: {} },
      cloze: { ...emptyProgress(), weak: {}, course: "all" },
      graphs: { ...emptyProgress(), weak: {} },
    },
    daily: {
      date: "",
      puzzle: { guesses: [], solved: false },
      goals: [],
      stats: { daysPlayed: 0, puzzlesSolved: 0 },
    },
    history: [],
  };
}
