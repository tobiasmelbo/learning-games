// Loot balance (DESIGN.md §7): simulates players with the real roll code.
// Report: BALANCE=1 npx vitest run tests/balance.test.ts
// The guard rails below always run.

import { describe, expect, it } from "vitest";
import { dropTables, items } from "../src/catalog";
import { RARITIES, type Rarity } from "../src/catalog/schema";
import { poolOf, rarityOdds } from "../src/loot/odds";
import { mulberry32, type Rng } from "../src/loot/rng";
import { nextPityCount, rollDrop } from "../src/loot/roll";

const GAMES = ["maths", "elements", "typing", "target"] as const;
const live = items.filter((i) => !i.retired);

/** The tier a player is on after n clears of a game: moves up as they improve. */
function tierFor(game: (typeof GAMES)[number], n: number): string {
  const tiers = dropTables[game]!.tiers.map((t) => t.id);
  const step = [0, 5, 15, 35, 70]; // clears before reaching each level
  let k = 0;
  while (k + 1 < tiers.length && n >= step[k + 1]!) k++;
  return tiers[k]!;
}

interface Run {
  /** Clears (all games together) until this share of all items was seen. */
  toShare: Record<number, number>;
  firstOf: Partial<Record<Rarity, number>>;
}

/**
 * One simulated player: `perDay` cleared rounds a day spread over the games,
 * plus the daily crate on `dailyRate` of days. Personal bests on 1 in 5.
 */
function simulate(rng: Rng, perDay: number, dailyRate: number, days: number): Run {
  const seen = new Set<string>();
  const pity: Record<string, number> = {};
  const clears: Record<string, number> = {};
  const toShare: Record<number, number> = {};
  const firstOf: Partial<Record<Rarity, number>> = {};
  let total = 0;
  const note = () => {
    for (const s of [0.25, 0.5, 0.75, 0.9, 1])
      if (!toShare[s] && seen.size >= live.length * s) toShare[s] = total;
  };
  for (let d = 0; d < days; d++) {
    for (let r = 0; r < perDay; r++) {
      const game = GAMES[Math.floor(rng.next() * GAMES.length)]!;
      const table = dropTables[game]!;
      const tierId = tierFor(game, clears[game] ?? 0);
      clears[game] = (clears[game] ?? 0) + 1;
      total++;
      const drop = rollDrop(table, tierId, items, rng, {
        pityCount: pity[tierId] ?? 0,
        personalBest: rng.next() < 0.2,
      });
      pity[tierId] = nextPityCount(table, pity[tierId] ?? 0, drop);
      if (drop) {
        seen.add(drop.item);
        firstOf[drop.rarity] ??= total;
      }
    }
    if (rng.next() < dailyRate) {
      const drop = rollDrop(dropTables.daily!, "daily.crate", items, rng);
      if (drop) {
        seen.add(drop.item);
        firstOf[drop.rarity] ??= total;
      }
    }
    note();
  }
  return { toShare, firstOf };
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN;

function report(perDay: number, dailyRate: number, days = 1500, players = 60) {
  const runs = Array.from({ length: players }, (_, i) =>
    simulate(mulberry32(1000 + i), perDay, dailyRate, days),
  );
  const share = (s: number) => median(runs.map((r) => r.toShare[s] ?? Infinity));
  const first = (r: Rarity) => median(runs.map((x) => x.firstOf[r] ?? Infinity));
  return { share, first };
}

describe("loot balance", () => {
  it("every rarity a tier names has items in its pool", () => {
    for (const table of Object.values(dropTables)) {
      const pool = poolOf(table, items);
      for (const tier of table.tiers)
        for (const [r, w] of Object.entries(tier.weights))
          if (w > 0)
            expect(
              pool.some((i) => i.rarity === r),
              `${tier.id} ${r}`,
            ).toBe(true);
    }
  });

  it("a rarer item never drops more often than a more common one (same tier)", () => {
    for (const table of Object.values(dropTables)) {
      const pool = poolOf(table, items);
      for (const tier of table.tiers) {
        const o = rarityOdds(table, tier.id, pool);
        let prev = Infinity;
        for (const r of RARITIES) {
          if (!o[r]) continue;
          const each = o[r]! / pool.filter((i) => i.rarity === r).length;
          expect(each, `${tier.id} ${r}`).toBeLessThanOrEqual(prev + 1e-9);
          prev = each;
        }
      }
    }
  });

  it("harder tiers never give worse odds of rare-or-better", () => {
    for (const table of Object.values(dropTables)) {
      const pool = poolOf(table, items);
      let prev = -1;
      for (const tier of table.tiers) {
        const o = rarityOdds(table, tier.id, pool);
        const good = (["rare", "epic", "legendary"] as Rarity[]).reduce((s, r) => s + (o[r] ?? 0), 0);
        expect(good, tier.id).toBeGreaterThanOrEqual(prev);
        prev = good;
      }
    }
  });

  it("a regular player sees half the items within ~3 months", () => {
    // 6 cleared rounds a day, the daily word most days
    const { share } = report(6, 0.7, 400, 20);
    expect(share(0.5)).toBeLessThan(6 * 90);
  });

  it.skipIf(!process.env.BALANCE)("report", { timeout: 120_000 }, () => {
    const lines: string[] = [];
    for (const [perDay, daily] of [
      [3, 0.5],
      [6, 0.7],
      [12, 0.9],
    ] as const) {
      const { share, first } = report(perDay, daily);
      const days = (n: number) =>
        Number.isFinite(n) ? `${n} clears (${Math.round(n / perDay)} d)` : "never";
      lines.push(`${perDay} clears/day, daily word ${daily * 100}% of days:`);
      for (const s of [0.25, 0.5, 0.75, 0.9, 1])
        lines.push(`  ${s * 100}% of ${live.length} items: ${days(share(s))}`);
      lines.push("  first " + RARITIES.map((r) => `${r} ${first(r)}`).join(", "));
    }
    for (const [game, table] of Object.entries(dropTables)) {
      const pool = poolOf(table, items);
      const n = Object.fromEntries(RARITIES.map((r) => [r, pool.filter((i) => i.rarity === r).length]));
      lines.push(`${game}: ${pool.length} items ${JSON.stringify(n)}`);
      for (const tier of table.tiers) {
        const o = rarityOdds(table, tier.id, pool);
        lines.push(
          `  ${tier.id}: ` +
            RARITIES.filter((r) => o[r])
              .map((r) => `${r} ${(o[r]! * 100).toFixed(1)}% (each ${((o[r]! / n[r]!) * 100).toFixed(2)}%)`)
              .join(", "),
        );
      }
    }
    console.log(lines.join("\n"));
  });
});
