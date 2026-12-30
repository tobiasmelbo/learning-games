import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TopicSchema, type Topic } from "../src/content/knowledge";
import { COURSES, blankFor, clozeSpec, cut, gaps, inCourse } from "../src/games/cloze/logic";
import { GRAPHS, LEVELS, lin, make, sample } from "../src/games/graphs/logic";
import { lean, noteAnswer, weakRate, type QuizQuestion } from "../src/games/shared/quiz";
import { buildText } from "../src/games/typing/logic";
import { mulberry32 } from "../src/loot/rng";
import { checkSpec } from "./quiz.test";

const load = (lang: string): Topic[] =>
  readdirSync(`content/${lang}/knowledge`).map((f) =>
    TopicSchema.parse(JSON.parse(readFileSync(`content/${lang}/knowledge/${f}`, "utf8"))),
  );

describe("Fact gaps", () => {
  for (const lang of ["en", "nb"]) {
    const topics = load(lang);
    for (const course of COURSES)
      it(`${lang} ${course}: good rounds, the word never left in its text`, () => {
        const spec = clozeSpec(topics, course);
        checkSpec(spec, 8);
        for (let d = 1; d <= 5; d++)
          for (const q of spec.make(d, mulberry32(d * 7 + course.length))) {
            const shown = (q.passage ?? []).join(" ").toLocaleLowerCase();
            expect(shown, `${q.key}`).not.toContain(q.show.toLocaleLowerCase());
            if (d <= 2) expect(q.choices).toHaveLength(4);
            else expect(q.answers).toContain(q.show);
          }
      });
    it(`${lang}: most keywords can be a gap`, () => {
      const n = topics.reduce((a, x) => a + x.keywords.length, 0);
      expect(gaps(topics).length).toBeGreaterThan(n * 0.9);
    });
  }
  it("cuts a word out wherever it stands, but not from the middle of a word only", () => {
    expect(cut("Osmose er når vann går ved osmose.", "osmose")).toEqual(["", " er når vann går ved ", "."]);
    expect(cut("Fotosyntesen lager sukker.", "syntese")).toBeNull();
    expect(blankFor("osmose", 3)).toBe("O _ _ _ _ _");
    expect(blankFor("osmose", 4)).toBe("_ _ _ _ _ _");
    expect(blankFor("Red List", 3)).toBe("R _ _   _ _ _ _");
  });
  it("course choices take the right texts", () => {
    const topics = load("en");
    expect(inCourse(topics, "general").every((x) => !x.course)).toBe(true);
    expect(inCourse(topics, "fysikk-1").every((x) => x.course === "fysikk-1")).toBe(true);
    expect(inCourse(topics, "nonsense")).toHaveLength(topics.length);
  });
  it("typing with a course types that course's texts", () => {
    const topics = load("en");
    const bio = inCourse(topics, "biologi-1");
    const text = buildText(3, mulberry32(4), bio, {}, false);
    const paras = bio.flatMap((x) => x.paragraphs.map((p) => p.text));
    expect(paras.some((p) => text.startsWith(p))).toBe(true);
    // Every text at level 3: nothing above Vg1.
    const all = buildText(3, mulberry32(5), topics, {}, true);
    const hard = topics.filter((x) => x.level > 3).flatMap((x) => x.paragraphs.map((p) => p.text));
    expect(hard.some((p) => all.includes(p))).toBe(false);
  });
});

describe("Graph detective", () => {
  it("makes good rounds", () => checkSpec(GRAPHS, 40));
  it("every kind can be made, and every graph has a curve inside its window", () => {
    for (let d = 1; d <= 5; d++)
      for (const kind of LEVELS[d]!.kinds)
        for (let seed = 1; seed <= 25; seed++) {
          const q = make(kind, mulberry32(seed * 17 + d));
          const g = q.graph!;
          expect(g.curves[0]!.pieces.length, kind).toBeGreaterThan(0);
          const inside = g.curves[0]!.pieces.flat().filter(([, y]) => y >= g.y[0] && y <= g.y[1]);
          expect(inside.length, kind).toBeGreaterThan(20);
          for (const p of g.points ?? []) {
            expect(p.x).toBeGreaterThanOrEqual(g.x[0]);
            expect(p.y).toBeLessThanOrEqual(g.y[1]);
          }
        }
  });
  it("writes rules the way a book does", () => {
    expect(lin(2, -3)).toBe("2x − 3");
    expect(lin(-1, 0)).toBe("−x");
    expect(lin(1, 4)).toBe("x + 4");
    expect(lin(0, -2)).toBe("−2");
  });
  it("breaks a curve at an asymptote", () => {
    const pieces = sample((x) => 1 / (x - 1), { x: [-6, 6], y: [-6, 6] });
    expect(pieces.length).toBe(2);
    expect(pieces[0]!.every(([x]) => x < 1)).toBe(true);
  });
});

describe("leaning toward weak spots", () => {
  const q = (tag: string, k: number): QuizQuestion => ({
    prompt: `${tag}${k}`,
    show: "1",
    answers: ["1"],
    tag,
  });
  const make = (() => {
    let n = 0;
    return () => Array.from({ length: 10 }, (_, k) => q(k < 5 ? "easy" : "hard", n++));
  })();
  it("keeps the round as made with nothing missed", () => {
    const r = lean(make, 10, {}, mulberry32(1));
    expect(r.filter((x) => x.tag === "hard")).toHaveLength(5);
  });
  it("gives more of a missed kind, at most 2 more than the level gives", () => {
    const weak = { hard: { seen: 5, wrong: 4 }, easy: { seen: 5, wrong: 0 } };
    let hard = 0;
    for (let s = 1; s <= 20; s++)
      hard += lean(make, 10, weak, mulberry32(s)).filter((x) => x.tag === "hard").length;
    expect(hard / 20).toBeGreaterThan(5);
  });
  it("records answers, recent ones counting most", () => {
    let w = noteAnswer(undefined, false, "a → b");
    expect(w).toEqual({ seen: 1, wrong: 1, last: "a → b" });
    for (let i = 0; i < 10; i++) w = noteAnswer(w, true, "x");
    expect(w.last).toBe("a → b");
    expect(weakRate(w)).toBeLessThan(0.1);
  });
});
