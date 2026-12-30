import { lazy } from "preact/compat";
import type { ComponentType } from "preact";
import type { GameId } from "../storage/schema";

/** What a round component reports back when it ends. */
export interface RoundReport {
  cleared: boolean;
  accuracy: number;
  score: number;
  durationMs: number;
  flawless: boolean;
  /** Typing: words per minute (daily goals). */
  wpm?: number;
  /** Typing: the score decides the tier. Others: the difficulty does. */
  tierId?: string;
  /** Lines for the results screen, already translated. */
  details: { label: string; value: string }[];
  /** Something to learn from after the round (solutions, corrections). */
  review?: { prompt: string; answer: string; ok: boolean }[];
  /**
   * What to practise, from this round's misses (DESIGN.md §8.7): a line each
   * ("9 × 7 = 63") and how to get there ("10 × 7 − 7 = 70 − 7 = 63"),
   * already translated. At most three.
   */
  practice?: { text: string; how?: string }[];
  /** Advice for next time, already translated ("Slow down a little…"). */
  tip?: string;
}

export interface RoundProps {
  difficulty: number;
  onFinish: (r: RoundReport) => void;
}

/** School subjects the games are grouped by on the Play screen (DECISIONS.md 120). */
export type Subject = "maths" | "computing" | "science";
export const SUBJECTS: { id: Subject; icon: string }[] = [
  { id: "maths", icon: "🔢" },
  { id: "computing", icon: "💻" },
  { id: "science", icon: "🔬" },
];

export interface GameDef {
  id: GameId;
  subject: Subject;
  difficulties: number;
  accent: string;
  /** Tier for a difficulty (typing overrides per result). */
  tierId: (difficulty: number) => string;
  Round: ComponentType<RoundProps>;
  /** How a best score reads (score-ranked games). */
  formatScore?: (score: number) => string;
}

export const GAMES: GameDef[] = [
  {
    id: "maths",
    subject: "maths",
    difficulties: 5,
    accent: "var(--g-maths)",
    tierId: (d) => `maths.d${d}`,
    Round: lazy(() => import("./maths/MathsRound").then((m) => ({ default: m.MathsRound }))),
  },
  {
    id: "elements",
    subject: "science",
    difficulties: 5,
    accent: "var(--g-elements)",
    tierId: (d) => `elements.d${d}`,
    formatScore: (s) => `${Math.floor(s / 1000)} / 12`,
    Round: lazy(() => import("./elements/ElementsRound").then((m) => ({ default: m.ElementsRound }))),
  },
  {
    id: "target",
    subject: "maths",
    difficulties: 4,
    accent: "var(--g-target)",
    tierId: (d) => `target.d${d}`,
    Round: lazy(() => import("./target/TargetRound").then((m) => ({ default: m.TargetRound }))),
  },
  {
    id: "typing",
    subject: "computing",
    difficulties: 4,
    accent: "var(--g-typing)",
    // The score picks the tier (§8.4); the run reports it.
    tierId: () => "typing.t1",
    formatScore: (s) => `${s} p`,
    Round: lazy(() => import("./typing/TypingRound").then((m) => ({ default: m.TypingRound }))),
  },
  {
    id: "magic",
    subject: "maths",
    difficulties: 5,
    accent: "var(--g-magic)",
    tierId: (d) => `magic.d${d}`,
    Round: lazy(() => import("./magic/MagicRound").then((m) => ({ default: m.MagicRound }))),
  },
  {
    id: "griblo",
    subject: "computing",
    difficulties: 5,
    accent: "var(--g-griblo)",
    tierId: (d) => `griblo.d${d}`,
    Round: lazy(() => import("./griblo/GribloRound").then((m) => ({ default: m.GribloRound }))),
  },
  {
    id: "binary",
    subject: "computing",
    difficulties: 5,
    accent: "var(--g-binary)",
    tierId: (d) => `binary.d${d}`,
    formatScore: (s) => `${Math.floor(s / 1000)} / 10`,
    Round: lazy(() =>
      Promise.all([import("./shared/QuizRound"), import("./binary/logic")]).then(([q, m]) => ({
        default: q.makeQuizRound(m.BINARY),
      })),
    ),
  },
  {
    id: "astronomy",
    subject: "science",
    difficulties: 5,
    accent: "var(--g-astronomy)",
    tierId: (d) => `astronomy.d${d}`,
    formatScore: (s) => `${Math.floor(s / 1000)} / 10`,
    Round: lazy(() =>
      Promise.all([import("./shared/QuizRound"), import("./astronomy/logic")]).then(([q, m]) => ({
        default: q.makeQuizRound(m.ASTRONOMY),
      })),
    ),
  },
  {
    id: "advmath",
    subject: "maths",
    difficulties: 5,
    accent: "var(--g-advmath)",
    tierId: (d) => `advmath.d${d}`,
    formatScore: (s) => `${Math.floor(s / 1000)} / 10`,
    Round: lazy(() =>
      Promise.all([import("./shared/QuizRound"), import("./advmath/logic")]).then(([q, m]) => ({
        default: q.makeQuizRound(m.ADVMATH),
      })),
    ),
  },
  {
    id: "units",
    subject: "science",
    difficulties: 5,
    accent: "var(--g-units)",
    tierId: (d) => `units.d${d}`,
    formatScore: (s) => `${Math.floor(s / 1000)} / 10`,
    Round: lazy(() =>
      Promise.all([import("./shared/QuizRound"), import("./units/logic")]).then(([q, m]) => ({
        default: q.makeQuizRound(m.UNITS_GAME),
      })),
    ),
  },
  {
    id: "graphs",
    subject: "maths",
    difficulties: 5,
    accent: "var(--g-graphs)",
    tierId: (d) => `graphs.d${d}`,
    formatScore: (s) => `${Math.floor(s / 1000)} / 10`,
    Round: lazy(() =>
      Promise.all([import("./shared/QuizRound"), import("./graphs/logic")]).then(([q, m]) => ({
        default: q.makeQuizRound(m.GRAPHS),
      })),
    ),
  },
  {
    id: "cloze",
    subject: "science",
    difficulties: 5,
    accent: "var(--g-cloze)",
    tierId: (d) => `cloze.d${d}`,
    formatScore: (s) => `${Math.floor(s / 1000)} / 10`,
    Round: lazy(() => import("./cloze/ClozeRound").then((m) => ({ default: m.ClozeRound }))),
  },
];

/** The games of a subject, in the registry's order. */
export const gamesIn = (subject: Subject): GameDef[] => GAMES.filter((g) => g.subject === subject);

export const gameById = (id: string): GameDef | undefined => GAMES.find((g) => g.id === id);
