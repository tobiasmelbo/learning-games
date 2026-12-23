import { describe, expect, it } from "vitest";
import type { Item } from "../src/catalog/schema";
import { pickLine, voiceOf } from "../src/hub/chatter";
import en from "../src/i18n/locales/en.json";
import nb from "../src/i18n/locales/nb.json";
import catalog from "../data/items.json";

const item = (id: string, category: Item["category"], movement?: Item["movement"]): Item =>
  ({
    id,
    category,
    movement,
    family: "f",
    shape: "prop",
    size: [1, 1, 1],
    rarity: "common",
    model: "m",
    kit: "k",
    stack: [1, 1],
  }) as Item;
const seq = (...v: number[]) => {
  let i = 0;
  return () => v[i++ % v.length]!;
};

describe("who says what", () => {
  it("animals use their emoji, figures their role, vehicles a sound", () => {
    expect(voiceOf(item("creatures.cat", "creature", "walk"))).toEqual({ kind: "emoji", emoji: "😺" });
    expect(voiceOf(item("characters.knight", "character", "walk"))).toEqual({ kind: "line", role: "knight" });
    expect(voiceOf(item("space.astronaut_b", "character", "walk"))).toEqual({
      kind: "line",
      role: "astronaut",
    });
    expect(voiceOf(item("spooky.ghost", "character", "fly"))).toEqual({ kind: "line", role: "spooky" });
    expect(voiceOf(item("spooky.keeper", "character", "walk"))).toEqual({ kind: "line", role: "spooky" });
    expect(voiceOf(item("characters.shopkeeper", "character", "walk"))).toEqual({
      kind: "line",
      role: "villager",
    });
    expect(voiceOf(item("characters.guard", "character", "walk"))).toEqual({ kind: "line", role: "soldier" });
    expect(voiceOf(item("characters.villager_c", "character", "walk"))).toEqual({
      kind: "line",
      role: "villager",
    });
    expect(voiceOf(item("tech.rowboat", "vehicle", "sail")).kind).toBe("vehicle");
  });

  it("a knight and an astronaut say different things", () => {
    const lines = (role: string) => (en.hub.chatter as Record<string, string>)[role]!;
    const knight = pickLine({ kind: "line", role: "knight" }, lines, seq(0));
    const astro = pickLine({ kind: "line", role: "astronaut" }, lines, seq(0));
    expect(knight).not.toBe(astro);
    expect(lines("knight").split("//")[0]).toContain(knight);
  });

  it("the second speaker answers", () => {
    const lines = () => "Hello!|Hi! // Good, thanks!";
    expect(pickLine({ kind: "line", role: "x" }, lines, seq(0.9), true)).toBe("Good, thanks!");
    expect(pickLine({ kind: "line", role: "x" }, lines, seq(0.9), false)).toBe("Hi!");
  });

  it("every figure in the catalogue has phrases, in both languages", () => {
    for (const i of catalog.items as Item[]) {
      if (!i.movement || i.retired) continue;
      const v = voiceOf(i);
      if (v.kind !== "line") continue;
      for (const loc of [en, nb]) {
        const text = (loc.hub.chatter as Record<string, string>)[v.role];
        expect(text, `${i.id} → ${v.role}`).toBeTruthy();
        expect(text!.split("//")).toHaveLength(2);
      }
    }
  });

  it("emoji lines are short: the animal, sometimes a feeling", () => {
    expect(pickLine({ kind: "emoji", emoji: "🐷" }, () => "", seq(0.1))).toBe("🐷");
    expect(pickLine({ kind: "emoji", emoji: "🐷" }, () => "", seq(0.5, 0))).toBe("🐷 ❤️");
  });
});
