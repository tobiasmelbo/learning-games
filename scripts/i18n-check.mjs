// Checks locale files (DESIGN.md §12): every item has an English name, every
// static t("…") key used in src exists in en.json, and nb keys exist in en.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const en = JSON.parse(readFileSync("src/i18n/locales/en.json", "utf8"));
const nb = JSON.parse(readFileSync("src/i18n/locales/nb.json", "utf8"));
const items = JSON.parse(readFileSync("data/items.json", "utf8"));
const errors = [];
const get = (tree, key) =>
  key.split(".").reduce((n, p) => (n && typeof n === "object" ? n[p] : undefined), tree);

for (const i of items.items ?? items)
  if (!get(en, `items.${i.id}.name`)) errors.push(`missing English name: items.${i.id}.name`);

const walk = (dir) =>
  readdirSync(dir).flatMap((f) =>
    statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : [],
  );
for (const file of walk("src")) {
  const src = readFileSync(file, "utf8");
  for (const m of src.matchAll(/\bt\(\s*"([a-zA-Z0-9_.]+)"/g))
    if (get(en, m[1]) === undefined) errors.push(`${file}: unknown key ${m[1]}`);
}

const leaves = (tree, prefix = "") =>
  Object.entries(tree).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    const plural = v && typeof v === "object" && ("other" in v || "one" in v);
    return v && typeof v === "object" && !plural ? leaves(v, key) : [key];
  });
for (const k of leaves(nb)) if (get(en, k) === undefined) errors.push(`nb has key not in en: ${k}`);
const missingNb = leaves(en).filter((k) => get(nb, k) === undefined);

if (missingNb.length) console.log(`nb: ${missingNb.length} keys fall back to English`);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("i18n OK");
