import { describe, expect, it } from "vitest";
import { dropTables, items } from "../src/catalog";
import type { Topic } from "../src/content/knowledge";
import {
  dailyWords,
  goalsForDate,
  letterStates,
  scoreGuess,
  shareGrid,
  wordForDate,
} from "../src/games/daily/logic";
import { applyGoals, applyGuess, ensureDay } from "../src/games/daily/progress";
import { mulberry32 } from "../src/loot/rng";
import { newSave } from "../src/storage/schema";

const topic = (id: string, words: [string, boolean][]): Topic => ({
  id,
  subject: "s",
  title: "T",
  level: 1,
  source: "x",
  licence: "CC0",
  reviewed: true,
  paragraphs: [{ id: "p1", text: "A paragraph that is long enough to pass the schema check here." }],
  keywords: words.map(([word, daily]) => ({ word, explanation: "e", paragraph: "p1", daily })),
});

describe("daily word", () => {
  it("uses single daily words of 4–8 letters, lowercased", () => {
    const w = dailyWords([
      topic("a", [
        ["Oslo", true],
        ["cat", true],
        ["midnight sun", true],
        ["photosynthesis", true],
        ["nucleus", true],
        ["orbit", false],
      ]),
    ]);
    expect(w.map((x) => x.word)).toEqual(["oslo", "nucleus"]);
    expect(w[0]!.display).toBe("Oslo");
  });
  it("is the same for a date and goes through every word before repeating", () => {
    const words = ["a", "b", "c", "d", "e"];
    expect(wordForDate(words, "2027-03-04")).toBe(wordForDate(words, "2027-03-04"));
    const first5 = ["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05"].map((d) =>
      wordForDate(words, d),
    );
    expect(new Set(first5).size).toBe(5);
  });
});

describe("marking guesses", () => {
  it("marks right place, wrong place and missing letters", () => {
    expect(scoreGuess("orbit", "orbit")).toEqual(["hit", "hit", "hit", "hit", "hit"]);
    expect(scoreGuess("tibro", "orbit")).toEqual(["near", "near", "hit", "near", "near"]);
  });
  it("counts repeated letters only as often as they occur", () => {
    // answer has one "l": only the first extra "l" is near
    expect(scoreGuess("llama", "oslos")).toEqual(["near", "miss", "miss", "miss", "miss"]);
    expect(scoreGuess("sells", "oslos")).toEqual(["near", "miss", "hit", "miss", "hit"]);
  });
  it("keeps the best state per letter and shares a grid without letters", () => {
    const st = letterStates(["tibro", "orbit"], "orbit");
    expect(st.get("o")).toBe("hit");
    expect(shareGrid(["tibro", "orbit"], "orbit", "Daily")).toBe("Daily 2/6\n🟨🟨🟩🟨🟨\n🟩🟩🟩🟩🟩");
  });
});

describe("daily save", () => {
  const rng = () => mulberry32(7);
  it("solving gives a daily crate and counts the day once", () => {
    const s = newSave();
    expect(applyGuess(s, "2027-01-01", "aaaaa", "orbit", dropTables.daily!, items, rng()).drops).toEqual([]);
    const out = applyGuess(s, "2027-01-01", "orbit", "orbit", dropTables.daily!, items, rng());
    expect(out.solved).toBe(true);
    expect(out.drops).toHaveLength(1);
    expect(out.drops[0]!.source).toBe("crate");
    expect(out.drops[0]!.tierId).toBe("daily.crate");
    expect(s.boxes).toHaveLength(1);
    expect(out.drops[0]!.rarity).not.toBe("common");
    expect(s.daily.stats).toEqual({ daysPlayed: 1, puzzlesSolved: 1 });
    expect(applyGuess(s, "2027-01-01", "orbit", "orbit", dropTables.daily!, items, rng()).over).toBe(true);
  });
  it("a new date resets the puzzle and goals", () => {
    const s = newSave();
    applyGuess(s, "2027-01-01", "orbit", "orbit", dropTables.daily!, items, rng());
    ensureDay(s, "2027-01-02");
    expect(s.daily.puzzle).toEqual({ guesses: [], solved: false });
    expect(s.daily.goals.map((g) => g.id)).toEqual(goalsForDate("2027-01-02").map((g) => g.id));
  });
  it("finished goals give boxes, and all of them a daily crate", () => {
    const s = newSave();
    const date = "2027-01-01";
    ensureDay(s, date);
    let drops = 0;
    // Play many cleared rounds of every game, perfect and fast: every goal gets done.
    for (let i = 0; i < 6; i++)
      for (const game of ["maths", "elements", "typing", "target"] as const)
        drops += applyGoals(
          s,
          date,
          {
            game,
            tierId: game === "typing" ? "typing.t1" : `${game}.d1`,
            cleared: true,
            accuracy: 1,
            wpm: 50,
          },
          dropTables[game]!,
          dropTables.daily!,
          items,
          rng(),
        ).length;
    expect(s.daily.goals.every((g) => g.done)).toBe(true);
    expect(drops).toBe(s.daily.goals.length + 1);
  });
  it("goals are 3 different ones, at most one clear goal per game", () => {
    for (const d of ["2027-01-01", "2027-02-14", "2027-07-30"]) {
      const g = goalsForDate(d);
      expect(new Set(g.map((x) => x.id)).size).toBe(3);
      const games = g.filter((x) => x.kind === "clear").map((x) => (x as { game: string }).game);
      expect(new Set(games).size).toBe(games.length);
    }
  });
});

describe("older saves", () => {
  it("load without daily stats", async () => {
    const { parseSave } = await import("../src/storage/save");
    const old = newSave() as unknown as { daily: Record<string, unknown> };
    delete old.daily.stats;
    expect(parseSave(JSON.stringify(old)).save.daily.stats).toEqual({ daysPlayed: 0, puzzlesSolved: 0 });
  });
});
