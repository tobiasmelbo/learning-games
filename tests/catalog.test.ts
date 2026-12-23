import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "../src/i18n/locales/en.json";
import { allItems } from "../src/catalog";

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
