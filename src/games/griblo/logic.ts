// Griblo's Greed (DECISIONS.md 113): program Griblo the goblin wizard to pick
// up all the gold on a grid. Pure and seedable.
//
// Every puzzle comes from a random hidden program (the "recipe"), run on an
// open plane: its path becomes the floor, gold lies along it, and the rest is
// wall. The block limit and the mana come from the recipe, so a solution
// always exists, and the limit makes the level's idea (repeat, while, spells)
// the way through. Levels with "while" give two maps of different lengths:
// one program must clear both.

import { pick, randInt, shuffle, type Rng } from "../../loot/rng";

export type Dir = "up" | "down" | "left" | "right";
export const DIRS: Dir[] = ["up", "right", "down", "left"];
const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

/** A condition: is the square in `dir` free (not a wall)? `not` turns it round. */
export interface Cond {
  dir: Dir;
  not?: boolean;
}

export type Block =
  | { k: "move"; dir: Dir; id?: number; line?: number }
  | { k: "repeat"; n: number; body: Block[]; id?: number; line?: number }
  | { k: "while"; cond: Cond; body: Block[]; id?: number; line?: number }
  | { k: "if"; cond: Cond; body: Block[]; orElse: Block[]; id?: number; line?: number }
  | { k: "call"; name: string; id?: number; line?: number };

export interface Program {
  main: Block[];
  /** Spells: named block lists (functions). */
  spells: Record<string, Block[]>;
}

export interface GMap {
  w: number;
  h: number;
  /** Row by row: "#" wall, "." floor. */
  walls: boolean[];
  gold: number[];
  start: number;
  mana: number;
}

export interface Frame {
  x: number;
  y: number;
  mana: number;
  /** Gold squares still lying there. */
  gold: number[];
  /** The block that ran (its id or Python line). */
  at?: number;
  bump?: Dir;
}

export type Outcome = "win" | "wall" | "mana" | "gold" | "loop";

export interface RunResult {
  outcome: Outcome;
  frames: Frame[];
}

const MAX_OPS = 5000;
const MAX_DEPTH = 40;

/** How many blocks a program has: each block once, containers too, spell definitions not. */
export function blockCount(p: Program): number {
  const count = (bs: Block[]): number =>
    bs.reduce(
      (s, b) =>
        s +
        1 +
        (b.k === "repeat" || b.k === "while" ? count(b.body) : 0) +
        (b.k === "if" ? count(b.body) + count(b.orElse) : 0),
      0,
    );
  return count(p.main) + Object.values(p.spells).reduce((s, bs) => s + count(bs), 0);
}

const wallAt = (m: GMap, x: number, y: number) =>
  x < 0 || y < 0 || x >= m.w || y >= m.h || m.walls[y * m.w + x]!;

/** Run a program on a map, frame by frame. Stops when the gold is all picked up. */
export function run(p: Program, m: GMap): RunResult {
  let x = m.start % m.w,
    y = Math.floor(m.start / m.w),
    mana = m.mana,
    ops = 0;
  const gold = new Set(m.gold);
  const frames: Frame[] = [{ x, y, mana, gold: [...gold] }];
  const free = (c: Cond) => {
    const [dx, dy] = STEP[c.dir];
    return wallAt(m, x + dx, y + dy) === !!c.not;
  };
  class Stop {
    constructor(public outcome: Outcome) {}
  }
  const exec = (bs: Block[], depth: number) => {
    if (depth > MAX_DEPTH) throw new Stop("loop");
    for (const b of bs) {
      if (++ops > MAX_OPS) throw new Stop("loop");
      const at = b.id ?? b.line;
      switch (b.k) {
        case "move": {
          const [dx, dy] = STEP[b.dir];
          if (mana <= 0) throw new Stop("mana");
          if (wallAt(m, x + dx, y + dy)) {
            frames.push({ x, y, mana, gold: [...gold], at, bump: b.dir });
            throw new Stop("wall");
          }
          x += dx;
          y += dy;
          mana--;
          gold.delete(y * m.w + x);
          frames.push({ x, y, mana, gold: [...gold], at });
          if (!gold.size) throw new Stop("win");
          break;
        }
        case "repeat":
          for (let i = 0; i < b.n; i++) exec(b.body, depth + 1);
          break;
        case "while":
          while (free(b.cond)) {
            if (++ops > MAX_OPS) throw new Stop("loop");
            exec(b.body, depth + 1);
          }
          break;
        case "if":
          exec(free(b.cond) ? b.body : b.orElse, depth + 1);
          break;
        case "call": {
          const body = p.spells[b.name];
          if (body) exec(body, depth + 1);
          break;
        }
      }
    }
  };
  try {
    exec(p.main, 0);
    return { outcome: gold.size ? "gold" : "win", frames };
  } catch (e) {
    if (e instanceof Stop) return { outcome: e.outcome, frames };
    throw e;
  }
}

// --- puzzles --------------------------------------------------------------

export interface Level {
  /** Blocks in the palette. */
  palette: ("move" | "repeat" | "while" | "spell")[];
  /** Python instead of blocks. */
  python: boolean;
  ms: number;
}

export const LEVELS: Record<number, Level> = {
  1: { palette: ["move"], python: false, ms: 120_000 },
  2: { palette: ["move", "repeat"], python: false, ms: 180_000 },
  3: { palette: ["move", "repeat", "while"], python: false, ms: 180_000 },
  4: { palette: ["move", "repeat", "spell"], python: false, ms: 240_000 },
  5: { palette: [], python: true, ms: 300_000 },
};

export interface Puzzle {
  maps: GMap[];
  /** Most blocks allowed (null: no limit). */
  limit: number | null;
  /** The recipe: one way through, for the results screen. */
  recipe: Program;
}

/** A run of the recipe on the open plane: cells visited, in order, with while-loop lengths. */
type Walk = { cells: [number, number][]; stops: [number, number][] };

/**
 * Walk a recipe on an open plane. `lens` gives each while loop's number of
 * turns, in the order they come; where one stops, the next square in its
 * direction must be a wall (`stops`).
 */
function walk(p: Program, lens: number[]): Walk | null {
  let x = 0,
    y = 0,
    w = 0;
  const cells: [number, number][] = [[0, 0]];
  const stops: [number, number][] = [];
  const move = (d: Dir) => {
    x += STEP[d][0];
    y += STEP[d][1];
    cells.push([x, y]);
  };
  const exec = (bs: Block[]) => {
    for (const b of bs) {
      if (b.k === "move") move(b.dir);
      else if (b.k === "repeat") for (let i = 0; i < b.n; i++) exec(b.body);
      else if (b.k === "call") exec(p.spells[b.name] ?? []);
      else if (b.k === "while") {
        const n = lens[w++] ?? 2;
        for (let i = 0; i < n; i++) exec(b.body);
        stops.push([x + STEP[b.cond.dir][0], y + STEP[b.cond.dir][1]]);
      }
    }
  };
  exec(p.main);
  // Never cross itself: every square once.
  const keys = new Set(cells.map(([a, b]) => `${a},${b}`));
  return keys.size === cells.length ? { cells, stops } : null;
}

/** Turn a walk into a map: its path is floor, gold along it (always at the end). */
function mapOf(wk: Walk, rng: Rng, goldCount: number, slack: number): GMap | null {
  const xs = wk.cells.map((c) => c[0]),
    ys = wk.cells.map((c) => c[1]);
  const x0 = Math.min(...xs) - 1,
    y0 = Math.min(...ys) - 1;
  const w = Math.max(...xs) - x0 + 2,
    h = Math.max(...ys) - y0 + 2;
  if (w > 12 || h > 10) return null;
  const idx = ([x, y]: [number, number]) => (y - y0) * w + (x - x0);
  const walls = new Array<boolean>(w * h).fill(true);
  for (const c of wk.cells) walls[idx(c)] = false;
  for (const s of wk.stops) if (!walls[idx(s)]) return null; // a loop's stop must be a wall
  // A few dead ends off the path, so the floor isn't only the answer.
  const stopSet = new Set(wk.stops.map(idx));
  for (let k = 0; k < 3; k++) {
    const [cx, cy] = pick(rng, wk.cells);
    const d = pick(rng, DIRS);
    const nx = cx + STEP[d][0],
      ny = cy + STEP[d][1];
    const i = (ny - y0) * w + (nx - x0);
    if (nx > x0 && ny > y0 && nx < x0 + w - 1 && ny < y0 + h - 1 && !stopSet.has(i)) walls[i] = false;
  }
  const path = wk.cells.slice(1).map(idx);
  const gold = new Set([path.at(-1)!, ...shuffle(rng, path.slice(0, -1)).slice(0, goldCount - 1)]);
  return { w, h, walls, gold: [...gold], start: idx(wk.cells[0]!), mana: path.length + slack };
}

const moves = (d: Dir, n: number): Block[] => Array.from({ length: n }, () => ({ k: "move", dir: d }));

/** A short run of moves that doesn't turn straight back. */
function bit(rng: Rng, len: number, avoid?: Dir): Block[] {
  const out: Block[] = [];
  let last = avoid;
  for (let i = 0; i < len; i++) {
    const d = pick(
      rng,
      DIRS.filter((x) => !last || x !== OPPOSITE[last]),
    );
    out.push({ k: "move", dir: d });
    last = d;
  }
  return out;
}

const lastDir = (bs: Block[]): Dir | undefined => {
  const b = bs.at(-1);
  return b?.k === "move" ? b.dir : b?.k === "repeat" ? lastDir(b.body) : undefined;
};

/** A recipe for a level. */
function recipe(d: number, rng: Rng): Program {
  const main: Block[] = [];
  const spells: Record<string, Block[]> = {};
  if (d === 1) {
    // Straight runs: 3–4 legs of 1–3 squares.
    let last: Dir | undefined;
    for (let i = randInt(rng, 3, 4); i > 0; i--) {
      const dir = pick(
        rng,
        DIRS.filter((x) => x !== last && (!last || x !== OPPOSITE[last])),
      );
      main.push(...moves(dir, randInt(rng, 1, 3)));
      last = dir;
    }
  } else if (d === 2) {
    // A pattern repeated (stairs, zigzags), between plain moves.
    if (rng.next() < 0.5) main.push(...bit(rng, randInt(rng, 1, 2)));
    const body = bit(rng, randInt(rng, 2, 3), lastDir(main));
    main.push({ k: "repeat", n: randInt(rng, 3, 5), body });
    if (rng.next() < 0.6) main.push(...bit(rng, randInt(rng, 1, 2), lastDir(body)));
  } else if (d === 3) {
    // Corridors of unknown length: "while free" loops, joined by turns.
    let last: Dir | undefined;
    for (let i = randInt(rng, 2, 3); i > 0; i--) {
      const dir = pick(
        rng,
        DIRS.filter((x) => x !== last && (!last || x !== OPPOSITE[last])),
      );
      main.push({ k: "while", cond: { dir }, body: [{ k: "move", dir }] });
      last = dir;
    }
  } else if (d === 4) {
    // A spell used several times, with moves between.
    const spell = bit(rng, randInt(rng, 3, 4));
    spells.zap = spell;
    const end = lastDir(spell);
    for (let i = randInt(rng, 3, 4); i > 0; i--) {
      main.push({ k: "call", name: "zap" });
      if (rng.next() < 0.4) main.push(...bit(rng, 1, end));
    }
  } else {
    return recipe(randInt(rng, 2, 4), rng);
  }
  return { main, spells };
}

const whileCount = (p: Program): number => {
  const c = (bs: Block[]): number =>
    bs.reduce((s, b) => s + (b.k === "while" ? 1 : 0) + ("body" in b ? c(b.body) : 0), 0);
  return c(p.main) + Object.values(p.spells).reduce((s, bs) => s + c(bs), 0);
};

const moveCount = (wk: Walk) => wk.cells.length - 1;

/** A puzzle that the recipe solves, and that needs the level's idea within the block limit. */
export function generatePuzzle(difficulty: number, rng: Rng): Puzzle {
  for (let attempt = 0; ; attempt++) {
    const r = recipe(difficulty, rng);
    const loops = whileCount(r);
    const variants = loops ? 2 : 1;
    const maps: GMap[] = [];
    for (let v = 0; v < variants; v++) {
      const lens = Array.from({ length: loops }, () => randInt(rng, 2, 5));
      const wk = walk(r, lens);
      if (!wk) break;
      const m = mapOf(wk, rng, loops ? 1 : randInt(rng, 2, 4), difficulty === 1 ? 2 : 1);
      if (!m) break;
      maps.push(m);
    }
    if (maps.length < variants) continue;
    // The two maps must differ, and the recipe must clear each.
    if (variants === 2 && maps[0]!.walls.join() === maps[1]!.walls.join()) continue;
    if (!maps.every((m) => run(r, m).outcome === "win")) continue;
    const blocks = blockCount(r);
    const steps = moveCount(walk(r, [])!) || 0;
    // The idea must pay: plain moves (no loops) wouldn't fit the limit.
    if (difficulty >= 2 && difficulty <= 4 && !loops && steps < blocks + 3) continue;
    const limit = difficulty === 1 ? null : difficulty === 5 ? null : blocks + (difficulty === 3 ? 0 : 1);
    return { maps, limit, recipe: r };
  }
}

/** Number ids on every block, depth first (for highlighting the running block). */
export function numberBlocks(p: Program): Program {
  let id = 1;
  const go = (bs: Block[]): Block[] =>
    bs.map((b) => {
      const c = { ...b, id: id++ } as Block;
      if ("body" in c) c.body = go(c.body);
      if (c.k === "if") c.orElse = go(c.orElse);
      return c;
    });
  return {
    main: go(p.main),
    spells: Object.fromEntries(Object.entries(p.spells).map(([k, v]) => [k, go(v)])),
  };
}

/** A program in Python, as the level 5 editor reads it. */
export function toPython(p: Program): string {
  const out: string[] = [];
  const cond = (c: Cond) => `${c.not ? "not " : ""}free("${c.dir}")`;
  const emit = (bs: Block[], ind: string) => {
    if (!bs.length) out.push(`${ind}pass`);
    for (const b of bs) {
      if (b.k === "move") out.push(`${ind}move("${b.dir}")`);
      else if (b.k === "call") out.push(`${ind}${b.name}()`);
      else if (b.k === "repeat") {
        out.push(`${ind}for i in range(${b.n}):`);
        emit(b.body, ind + "    ");
      } else if (b.k === "while") {
        out.push(`${ind}while ${cond(b.cond)}:`);
        emit(b.body, ind + "    ");
      } else {
        out.push(`${ind}if ${cond(b.cond)}:`);
        emit(b.body, ind + "    ");
        if (b.orElse.length) {
          out.push(`${ind}else:`);
          emit(b.orElse, ind + "    ");
        }
      }
    }
  };
  for (const [name, body] of Object.entries(p.spells)) {
    out.push(`def ${name}():`);
    emit(body, "    ");
    out.push("");
  }
  emit(p.main, "");
  return out.join("\n");
}
