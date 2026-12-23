// Caps drop-table weights so that, within a tier, an item of a rarer class
// never drops more often than an item of a more common class (DESIGN.md §7.2).
// Run after changing rarities or families: npm run balance-tables
// tests/balance.test.ts checks the rule.

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"];
const items = JSON.parse(readFileSync(path.join(ROOT, "data/items.json"), "utf8")).items.filter(
  (i) => !i.retired,
);
const dir = path.join(ROOT, "data/drop-tables");

for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
  const file = path.join(dir, f);
  const table = JSON.parse(readFileSync(file, "utf8"));
  const pool = items.filter((i) => table.families.includes(i.family) || table.include.includes(i.id));
  const n = Object.fromEntries(RARITIES.map((r) => [r, pool.filter((i) => i.rarity === r).length]));
  let changed = false;
  for (const tier of table.tiers) {
    let prev = null;
    for (const r of RARITIES) {
      const w = tier.weights;
      if (!w[r] || !n[r]) continue;
      if (prev) {
        const cap = Math.floor(((w[prev] * n[r]) / n[prev]) * 10) / 10;
        if (w[r] > cap) {
          console.log(`${tier.id} ${r}: ${w[r]} -> ${cap}`);
          w[r] = cap;
          changed = true;
        }
      }
      prev = r;
    }
  }
  if (changed) writeFileSync(file, JSON.stringify(table, null, 2) + "\n");
}
console.log("done");
