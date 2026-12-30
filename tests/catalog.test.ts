import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "../src/i18n/locales/en.json";
import { allItems } from "../src/catalog";
import { CASTLE, FUN, MENU_TABS, menuTab } from "../src/catalog/menu";

const get = (tree: unknown, key: string) =>
  key
    .split(".")
    .reduce<unknown>(
      (n, p) => (n && typeof n === "object" ? (n as Record<string, unknown>)[p] : undefined),
      tree,
    );

describe("catalog files", () => {
  it("every model file exists in public/", () => {
    const missing = allItems.filter((i) => !existsSync(`public/${i.model}`)).map((i) => i.model);
    expect(missing).toEqual([]);
  });
  it("every item has an English name", () => {
    expect(
      allItems.filter((i) => typeof get(en, `items.${i.id}.name`) !== "string").map((i) => i.id),
    ).toEqual([]);
  });
});

describe("build menu tabs (DECISIONS.md 125)", () => {
  it("name only items that exist", () => {
    const ids = new Set(allItems.map((i) => i.id));
    expect([...CASTLE, ...FUN].filter((id) => !ids.has(id))).toEqual([]);
  });
  it("each hold something, the castle all its pieces", () => {
    const used = new Set(allItems.map(menuTab));
    expect(MENU_TABS.filter((t) => !used.has(t))).toEqual([]);
    const castle = allItems.filter((i) => /^fantasy\.(castle_|tower_)/.test(i.id) && menuTab(i) !== "castle");
    expect(castle.map((i) => i.id)).toEqual([]);
  });
});
