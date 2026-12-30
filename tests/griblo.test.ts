import { describe, expect, it } from "vitest";
import { mulberry32 } from "../src/loot/rng";
import {
  blockCount,
  generatePuzzle,
  run,
  toPython,
  type Block,
  type GMap,
  type Program,
} from "../src/games/griblo/logic";
import { parsePython } from "../src/games/griblo/python";

/** A map from text: # wall, . floor, $ gold, @ start. */
function map(rows: string[], mana = 99): GMap {
  const w = rows[0]!.length;
  const cells = rows.join("");
  return {
    w,
    h: rows.length,
    walls: [...cells].map((c) => c === "#"),
    gold: [...cells].flatMap((c, i) => (c === "$" ? [i] : [])),
    start: cells.indexOf("@"),
    mana,
  };
}
const P = (main: Block[], spells: Record<string, Block[]> = {}): Program => ({ main, spells });
const mv = (dir: "up" | "down" | "left" | "right"): Block => ({ k: "move", dir });

describe("running a program", () => {
  const m = map(["#####", "#@.$#", "#####"]);
  it("picks up the gold and wins", () => {
    const r = run(P([mv("right"), mv("right")]), m);
    expect(r.outcome).toBe("win");
    expect(r.frames.at(-1)).toMatchObject({ x: 3, y: 1, mana: 97, gold: [] });
  });
  it("bumps into walls", () => {
    expect(run(P([mv("up")]), m).outcome).toBe("wall");
  });
  it("runs out of mana", () => {
    expect(run(P([mv("right"), mv("right")]), { ...m, mana: 1 }).outcome).toBe("mana");
  });
  it("leaves gold behind", () => {
    expect(run(P([mv("right")]), m).outcome).toBe("gold");
  });
  it("loops while the way is free", () => {
    const long = map(["#######", "#@...$#", "#######"]);
    const p = P([{ k: "while", cond: { dir: "right" }, body: [mv("right")] }]);
    expect(run(p, long).outcome).toBe("win");
    expect(run(p, m).outcome).toBe("win");
  });
  it("stops endless loops", () => {
    const p = P([{ k: "while", cond: { dir: "up", not: true }, body: [] }]);
    expect(run(p, m).outcome).toBe("loop");
    expect(run(P([{ k: "call", name: "f" }], { f: [{ k: "call", name: "f" }] }), m).outcome).toBe("loop");
  });
  it("counts blocks, containers and spells", () => {
    const p = P([{ k: "repeat", n: 3, body: [mv("up"), { k: "call", name: "z" }] }], { z: [mv("left")] });
    expect(blockCount(p)).toBe(4);
  });
});

describe("puzzles", () => {
  it("are solved by their recipe at every level, within the limit", () => {
    for (let d = 1; d <= 5; d++)
      for (let seed = 1; seed <= 30; seed++) {
        const p = generatePuzzle(d, mulberry32(seed * 31 + d));
        for (const m of p.maps) expect(run(p.recipe, m).outcome).toBe("win");
        if (p.limit !== null) expect(blockCount(p.recipe)).toBeLessThanOrEqual(p.limit);
        if (d === 3) expect(p.maps).toHaveLength(2);
      }
  });
  it("need the level's idea: the plain moves don't fit the block limit", () => {
    for (let d = 2; d <= 4; d++)
      for (let seed = 1; seed <= 20; seed++) {
        const p = generatePuzzle(d, mulberry32(seed * 7 + d));
        if (d === 3) continue; // two maps: no list of moves clears both
        const moves = run(p.recipe, p.maps[0]!).frames.length - 1;
        expect(moves).toBeGreaterThan(p.limit!);
      }
  });
  it("don't repeat", () => {
    for (let d = 1; d <= 5; d++) {
      const seen = new Set(
        Array.from({ length: 30 }, (_, s) => JSON.stringify(generatePuzzle(d, mulberry32(s + 100)).maps)),
      );
      expect(seen.size).toBeGreaterThanOrEqual(29);
    }
  });
});

describe("Python", () => {
  it("reads moves, loops, ifs and spells", () => {
    const src = `# Griblo
def zap():
    move("up")
    griblo.move('right')

for i in range(3):
    zap()
while free("right"):
    move("right")
if not free("up"):
    move("left")
elif wall("down"):
    pass
else:
    zap()
`;
    const r = parsePython(src);
    expect("program" in r).toBe(true);
    if (!("program" in r)) return;
    expect(r.program.spells.zap).toHaveLength(2);
    expect(r.program.main.map((b) => b.k)).toEqual(["repeat", "while", "if"]);
    const iff = r.program.main[2]!;
    expect(iff.k === "if" && iff.cond).toEqual({ dir: "up", not: true });
    expect(iff.k === "if" && iff.orElse[0]).toMatchObject({ k: "if", cond: { dir: "down", not: true } });
  });
  it("names the line of a mistake", () => {
    const err = (s: string) =>
      "error" in parsePython(s) ? (parsePython(s) as { error: { line: number; key: string } }).error : null;
    expect(err('move("up")\nmove(up)')).toMatchObject({ line: 2, key: "badDir" });
    expect(err("for i in range(3)\n    move('up')")).toMatchObject({ line: 1, key: "colon" });
    expect(err("for i in range(3):\nmove('up')")).toMatchObject({ line: 1, key: "noBody" });
    expect(err("move('up')\n    move('up')")).toMatchObject({ line: 2, key: "indent" });
    expect(err("zap()")).toMatchObject({ line: 1, key: "noSpell" });
    expect(err("jump()\nfly up")).toMatchObject({ line: 2, key: "unknown" });
  });
  it("reads what toPython writes, and it runs the same", () => {
    for (let d = 2; d <= 5; d++)
      for (let seed = 1; seed <= 10; seed++) {
        const p = generatePuzzle(d, mulberry32(seed + 50 * d));
        const back = parsePython(toPython(p.recipe));
        expect("program" in back).toBe(true);
        if (!("program" in back)) continue;
        for (const m of p.maps) expect(run(back.program, m).outcome).toBe("win");
      }
  });
});
