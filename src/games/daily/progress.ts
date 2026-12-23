// Daily state in the save (DESIGN.md §8.6): the puzzle, the goals, and their
// rewards. Works on a mutable draft inside updateSave. Pure, tested.

import type { DropTable, Item } from "../../catalog/schema";
import { nextPityCount, rollDrop } from "../../loot/roll";
import type { Rng } from "../../loot/rng";
import type { GameId, Save } from "../../storage/schema";
import { keepBox } from "../../loot/boxes";
import type { PendingBox } from "../../storage/schema";
import { GUESSES, goalById, goalStep, goalTarget, goalsForDate } from "./logic";

export const CRATE = "daily.crate";

/** Starts a new day if the date changed: fresh puzzle and goals. Missed days just pass. */
export function ensureDay(draft: Save, date: string): void {
  if (draft.daily.date === date) return;
  draft.daily.date = date;
  draft.daily.puzzle = { guesses: [], solved: false };
  draft.daily.goals = goalsForDate(date).map((g) => ({ id: g.id, progress: 0, done: false }));
}

/** Keeps a drop as an unopened box (the box pile, §7.6). */
function grant(
  draft: Save,
  drop: ReturnType<typeof rollDrop>,
  tierId: string,
  now: string,
  source: PendingBox["source"],
): PendingBox | null {
  return drop ? keepBox(draft, drop, tierId, now, { source }) : null;
}

/** Rolls a daily crate. Solving in 1–3 guesses counts as flawless (×1.25). No pity. */
function crate(
  draft: Save,
  table: DropTable,
  items: readonly Item[],
  rng: Rng,
  now: string,
  quick = false,
): PendingBox | null {
  return grant(draft, rollDrop(table, CRATE, items, rng, { flawless: quick }), CRATE, now, "crate");
}

export interface GuessOutcome {
  solved: boolean;
  over: boolean;
  drops: PendingBox[];
}

/** Records a guess for today's puzzle; a solve opens a daily crate. */
export function applyGuess(
  draft: Save,
  date: string,
  guess: string,
  answer: string,
  table: DropTable,
  items: readonly Item[],
  rng: Rng,
  now = new Date().toISOString(),
): GuessOutcome {
  ensureDay(draft, date);
  const p = draft.daily.puzzle;
  if (p.solved || p.guesses.length >= GUESSES) return { solved: p.solved, over: true, drops: [] };
  if (!p.guesses.length) draft.daily.stats.daysPlayed += 1;
  p.guesses.push(guess);
  const drops: PendingBox[] = [];
  if (guess === answer) {
    p.solved = true;
    draft.daily.stats.puzzlesSolved += 1;
    const d = crate(draft, table, items, rng, now, p.guesses.length <= 3);
    if (d) drops.push(d);
  }
  return { solved: p.solved, over: p.solved || p.guesses.length >= GUESSES, drops };
}

/**
 * Moves today's goals after a finished round. Each goal finished now gives a
 * box from the round's own tier; finishing the last one adds a daily crate.
 */
export function applyGoals(
  draft: Save,
  date: string,
  round: { game: GameId; tierId: string; cleared: boolean; accuracy: number; wpm?: number },
  roundTable: DropTable,
  dailyTable: DropTable,
  items: readonly Item[],
  rng: Rng,
  now = new Date().toISOString(),
): PendingBox[] {
  ensureDay(draft, date);
  const drops: PendingBox[] = [];
  const wasAllDone = draft.daily.goals.length > 0 && draft.daily.goals.every((g) => g.done);
  for (const state of draft.daily.goals) {
    const goal = goalById(date, state.id);
    if (!goal || state.done) continue;
    const step = goalStep(goal, round);
    state.progress = "set" in step ? Math.max(state.progress, step.set) : state.progress + step.add;
    if (state.progress < goalTarget(goal)) continue;
    state.done = true;
    const pity = draft.loot.pity[round.tierId] ?? 0;
    const drop = rollDrop(roundTable, round.tierId, items, rng, { pityCount: pity });
    draft.loot.pity[round.tierId] = nextPityCount(roundTable, pity, drop);
    const box = grant(draft, drop, round.tierId, now, "goal");
    if (box) drops.push(box);
  }
  if (!wasAllDone && draft.daily.goals.length && draft.daily.goals.every((g) => g.done)) {
    const box = crate(draft, dailyTable, items, rng, now);
    if (box) drops.push(box);
  }
  return drops;
}
