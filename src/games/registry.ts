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

export interface GameDef {
  id: GameId;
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
    difficulties: 5,
    accent: "var(--g-maths)",
    tierId: (d) => `maths.d${d}`,
    Round: lazy(() => import("./maths/MathsRound").then((m) => ({ default: m.MathsRound }))),
  },
  {
    id: "elements",
    difficulties: 5,
    accent: "var(--g-elements)",
    tierId: (d) => `elements.d${d}`,
    formatScore: (s) => `${Math.floor(s / 1000)} / 12`,
    Round: lazy(() => import("./elements/ElementsRound").then((m) => ({ default: m.ElementsRound }))),
  },
  {
    id: "target",
    difficulties: 4,
    accent: "var(--g-target)",
    tierId: (d) => `target.d${d}`,
    Round: lazy(() => import("./target/TargetRound").then((m) => ({ default: m.TargetRound }))),
  },
  {
    id: "typing",
    difficulties: 4,
    accent: "var(--g-typing)",
    // The score picks the tier (§8.4); the run reports it.
    tierId: () => "typing.t1",
    formatScore: (s) => `${s} p`,
    Round: lazy(() => import("./typing/TypingRound").then((m) => ({ default: m.TypingRound }))),
  },
];

export const gameById = (id: string): GameDef | undefined => GAMES.find((g) => g.id === id);
