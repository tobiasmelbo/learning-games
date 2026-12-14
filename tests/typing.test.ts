import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TopicSchema, wordPools, type Topic } from "../src/content/knowledge";
import { buildText, points, score, tierFor } from "../src/games/typing/logic";
import { mulberry32 } from "../src/loot/rng";
import typing from "../data/drop-tables/typing.json";
import { DropTableSchema } from "../src/catalog/schema";

const load = (lang: string): Topic[] =>
  readdirSync(`content/${lang}/knowledge`).map((f) => TopicSchema.parse(JSON.parse(readFileSync(`content/${lang}/knowledge/${f}`, "utf8"))));

describe("knowledge base", () => {
  for (const lang of ["en", "nb"])
    it(`${lang}: valid, keywords appear in their paragraph, paragraphs 80–300 chars`, () => {
      for (const t of load(lang)) {
        for (const k of t.keywords) {
          const p = t.paragraphs.find((x) => x.id === k.paragraph);
          expect(p, `${t.id} ${k.word}`).toBeTruthy();
          expect(p!.text.toLocaleLowerCase(), `${t.id} ${k.word}`).toContain(k.word.toLocaleLowerCase());
        }
        for (const p of t.paragraphs) {
          expect(p.text.length, `${t.id}/${p.id}`).toBeGreaterThanOrEqual(80);
          expect(p.text.length, `${t.id}/${p.id}`).toBeLessThanOrEqual(300);
        }
      }
    });
  it("every topic exists in both languages", () => {
    expect(load("nb").map((t) => t.id).sort()).toEqual(load("en").map((t) => t.id).sort());
  });
});

describe("typing", () => {
  const topics = load("nb");
  it("word pools are lowercase letters only, Norwegian letters kept", () => {
    const { short, all } = wordPools(topics);
    expect(all.every((w) => /^\p{Ll}+$/u.test(w))).toBe(true);
    expect(short.every((w) => w.length <= 5)).toBe(true);
    expect(all.some((w) => /[æøå]/.test(w))).toBe(true);
  });
  it("texts per difficulty", () => {
    const easy = buildText(1, mulberry32(1), topics);
    expect(easy).toMatch(/^[\p{Ll} ]+$/u);
    const race = buildText(4, mulberry32(1), topics);
    expect(topics.some((t) => t.paragraphs.some((p) => p.text === race))).toBe(true);
  });
  it("WPM counts only fully correct words", () => {
    const text = "the cat sat on";
    // 30 s, "the cat " correct (8 chars), "sax" wrong.
    const s = score(text, "the cat sax", 11, 1, 30_000);
    expect(s.correctChars).toBe(8);
    expect(s.wpm).toBeCloseTo(8 / 5 / 0.5);
    expect(s.accuracy).toBeCloseTo(10 / 11);
  });
  it("score picks the highest reached tier", () => {
    const table = DropTableSchema.parse(typing);
    expect(points(50, 3)).toBe(60);
    expect(tierFor(table, 10)).toBe("typing.t1");
    expect(tierFor(table, 60)).toBe("typing.t4");
    expect(tierFor(table, 999)).toBe("typing.t5");
  });
});
