import { describe, expect, it } from "vitest";
import type { Item } from "../src/catalog/schema";
import { converse, dayPart, pickLine, voiceOf, type Speaker } from "../src/hub/chatter";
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
    const lines = (role: string) => (en.hub.chatter as unknown as Record<string, string>)[role]!;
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
        const text = (loc.hub.chatter as unknown as Record<string, string>)[v.role];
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

/** A phrase list by key under hub.chatter, in English. */
const enLines = (key: string): string =>
  key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en.hub.chatter) as string;
const fig = (role: string, carry: string | null = null): Speaker => ({
  voice: { kind: "line", role },
  carry,
});
const pet = (animal: string, emoji: string): Speaker => ({ voice: { kind: "emoji", emoji }, animal });

describe("conversations (DECISIONS.md 104)", () => {
  it("knows the part of the day", () => {
    expect([6, 12, 18, 23, 2].map(dayPart)).toEqual(["morning", "day", "evening", "night", "night"]);
  });

  it("an astronaut and an alien have their own exchange, whoever comes first", () => {
    const [x, y] = enLines("pairs.astronautAlien").split("//");
    const turns = converse(fig("alien"), fig("astronaut"), "day", enLines, seq(0));
    expect(turns[0]!.who).toBe(1); // the astronaut greets
    expect(x).toContain(turns[0]!.text);
    expect(y).toContain(turns[1]!.text);
  });

  it("a cat hisses at a dog, whoever comes first; two dogs are friends", () => {
    expect(converse(pet("dog", "🐶"), pet("cat", "😺"), "day", enLines, seq(0)).map((t) => t.text)).toEqual([
      "😺 😾",
      "🐶 ❗",
    ]);
    expect(converse(pet("dog", "🐶"), pet("dog", "🐶"), "day", enLines, seq(0)).map((t) => t.text)).toEqual([
      "🐶 ❤️",
      "🐶 ❤️",
    ]);
  });

  it("a figure talks to an animal, and the animal answers", () => {
    const turns = converse(pet("cat", "😺"), fig("villager"), "day", enLines, seq(0));
    expect(turns[0]).toEqual({ who: 1, text: "Hello, little 😺!" });
    expect(turns[1]!.who).toBe(0);
    expect(turns[1]!.text.startsWith("😺 ")).toBe(true);
  });

  it("animals are sleepy at night", () => {
    const turns = converse(pet("pig", "🐷"), pet("cow", "🐮"), "night", enLines, seq(0.5));
    for (const t of turns) expect(["💤", "🌙", "🥱"]).toContain(t.text.split(" ")[1]);
  });

  it("figures greet by the time of day, and sometimes say goodbye", () => {
    const turns = converse(fig("villager"), fig("worker"), "morning", enLines, seq(0.1));
    expect(enLines("time.morning").split("//")[0]).toContain(turns[0]!.text);
    expect(turns).toHaveLength(3);
    expect(turns[2]!.who).toBe(0);
    expect(enLines("bye")).toContain(turns[2]!.text);
  });

  it("someone carrying a weapon is asked about it", () => {
    const turns = converse(fig("villager"), fig("knight", "sword"), "day", enLines, seq(0.1));
    expect(enLines("carry.sword")).toContain(turns[0]!.text);
    expect(turns[0]!.who).toBe(0);
    expect(enLines("carry.reply")).toContain(turns[1]!.text);
  });

  it("every phrase list has the same keys in both languages", () => {
    const keys = (o: object, pre = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === "string" ? [pre + k] : keys(v as object, `${pre}${k}.`),
      );
    expect(keys(nb.hub.chatter).sort()).toEqual(keys(en.hub.chatter).sort());
  });
});
