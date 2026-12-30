// What happens after a round (DESIGN.md §7, §8.1): stats, personal best,
// unlocking, loot with bonuses and pity, first-clear bonus box, history.

import type { DropTable, Item, Rarity } from "../../catalog/schema";
import { poolOf, rarityOdds } from "../../loot/odds";
import { keepBox } from "../../loot/boxes";
import { nextPityCount, rollDrop } from "../../loot/roll";
import type { Rng } from "../../loot/rng";
import type { GameId, PendingBox, Save } from "../../storage/schema";

export interface RoundResult {
  game: GameId;
  difficulty: number;
  tierId: string;
  cleared: boolean;
  accuracy: number;
  /** Game-specific, higher is better (see `better`). */
  score: number;
  durationMs: number;
  flawless: boolean;
}

export interface RoundOutcome {
  /** Boxes earned, kept in the save's box pile until opened. */
  drops: PendingBox[];
  personalBest: boolean;
  firstClear: boolean;
  /** A difficulty this round unlocked. */
  unlocked: number | null;
  /** Rarity odds the main box was rolled with (after bonuses and pity). */
  odds: Partial<Record<Rarity, number>>;
}

/** How a game ranks results: by time (lower is better) or by score (higher is better). */
export const RANKING: Record<GameId, "time" | "score"> = {
  maths: "time",
  target: "time",
  magic: "time",
  griblo: "time",
  elements: "score",
  typing: "score",
  units: "score",
  advmath: "score",
  astronomy: "score",
  binary: "score",
  cloze: "score",
  graphs: "score",
};

export function better(
  game: GameId,
  a: { score: number; timeMs?: number },
  b: { score: number; timeMs?: number } | undefined,
): boolean {
  if (!b) return true;
  if (RANKING[game] === "time") return (a.timeMs ?? Infinity) < (b.timeMs ?? Infinity);
  return a.score > b.score || (a.score === b.score && (a.timeMs ?? Infinity) < (b.timeMs ?? Infinity));
}

/** Applies a finished round to `draft` (a mutable save) and returns what happened. */
export function applyRound(
  draft: Save,
  result: RoundResult,
  table: DropTable,
  items: readonly Item[],
  rng: Rng,
  maxDifficulty: number,
  now = new Date().toISOString(),
): RoundOutcome {
  const g = draft.games[result.game];
  g.stats.played += 1;
  g.stats.playTimeMs += result.durationMs;
  const outcome: RoundOutcome = {
    drops: [],
    personalBest: false,
    firstClear: false,
    unlocked: null,
    odds: {},
  };

  if (result.cleared) {
    g.stats.cleared += 1;
    const key = String(result.difficulty);
    const entry = { score: result.score, timeMs: result.durationMs, at: now };
    // A first clear is not a "personal best" bonus; there was nothing to beat.
    outcome.personalBest = !!g.best[key] && better(result.game, entry, g.best[key]);
    if (better(result.game, entry, g.best[key])) g.best[key] = entry;

    if (!g.firstClears.includes(result.difficulty)) {
      g.firstClears.push(result.difficulty);
      outcome.firstClear = true;
      if (result.difficulty + 1 <= maxDifficulty && g.unlocked < result.difficulty + 1) {
        g.unlocked = result.difficulty + 1;
        outcome.unlocked = g.unlocked;
      }
    }

    const boxes = outcome.firstClear ? [false, true] : [false];
    for (const bonus of boxes) {
      const pityCount = draft.loot.pity[result.tierId] ?? 0;
      const opts = {
        personalBest: !bonus && outcome.personalBest,
        flawless: !bonus && result.flawless,
        pityCount,
      };
      if (!bonus) outcome.odds = rarityOdds(table, result.tierId, poolOf(table, items), opts);
      const drop = rollDrop(table, result.tierId, items, rng, opts);
      draft.loot.pity[result.tierId] = nextPityCount(table, pityCount, drop);
      if (!drop) continue;
      g.stats.boxesByTier[result.tierId] = (g.stats.boxesByTier[result.tierId] ?? 0) + 1;
      g.stats.dropsByRarity[drop.rarity] = (g.stats.dropsByRarity[drop.rarity] ?? 0) + 1;
      outcome.drops.push(keepBox(draft, drop, result.tierId, now, { bonus }));
    }
  }

  const first = outcome.drops[0];
  draft.history.push({
    game: result.game,
    difficulty: result.difficulty,
    tierId: result.tierId,
    at: now,
    cleared: result.cleared,
    score: result.score,
    ...(first ? { drop: { item: first.item, qty: first.qty, rarity: first.rarity } } : {}),
  });
  return outcome;
}
