import { describe, expect, it } from "vitest";
import { HEAR, LISTENER, MAX_LOOPS, NEAR, ROLLOFF, chooseLoops, falloff, panOf } from "../src/audio/mix";
import {
  CALLS,
  LOOPS,
  MACHINES,
  STEPS,
  TALK,
  babble,
  duration,
  radio,
  type LoopSpec,
  type Recipe,
} from "../src/audio/recipes";
import { soundOf } from "../src/audio/voices";
import type { Item } from "../src/catalog/schema";
import catalog from "../data/items.json";

const items = catalog.items as Item[];
const movers = items.filter((i) => ["creature", "character", "vehicle"].includes(i.shape));

/** A sequence of numbers counting from 0. */
const seq = (n: number) => {
  let i = 0;
  return () => (i++ % n) / n;
};

describe("falloff and pan", () => {
  it("is full up close, fades as the distance doubles, and is silent beyond hearing", () => {
    expect(falloff(0)).toBe(1);
    expect(falloff(NEAR)).toBe(1);
    expect(falloff(2 * NEAR)).toBeCloseTo(0.5 ** ROLLOFF);
    expect(falloff(4 * NEAR)).toBeCloseTo(0.25 ** ROLLOFF);
    expect(falloff(HEAR)).toBe(0);
    expect(falloff(HEAR + 10)).toBe(0);
  });
  it("only ever gets quieter further away", () => {
    let last = Infinity;
    for (let d = 0; d <= HEAR; d += 0.5) {
      const g = falloff(d);
      expect(g).toBeLessThanOrEqual(last);
      last = g;
    }
  });
  it("is quiet from the usual building view, and only near the middle of the screen", () => {
    // The camera 50 from the point it looks at: the listener is 20 above it.
    const up = 50 * LISTENER;
    const at = (r: number) => falloff(Math.hypot(up, r));
    expect(at(0)).toBeLessThan(0.01);
    expect(at(10)).toBeLessThan(at(0));
    expect(at(30)).toBeLessThan(0.02);
    // Zoomed in close, what's in the middle is at full loudness.
    expect(falloff(Math.hypot(8 * LISTENER, 2))).toBe(1);
    // Fully zoomed out (70), nothing.
    expect(falloff(70 * LISTENER)).toBeLessThan(0.02);
    // Zooming in brings it up: camera 20 away, then 15; 30 is near silent.
    expect(falloff(30 * LISTENER)).toBeLessThan(0.05);
    expect(falloff(20 * LISTENER)).toBeGreaterThan(0.1);
    expect(falloff(15 * LISTENER)).toBeGreaterThan(0.25);
  });
  it("pans right for things on the right, never all the way", () => {
    expect(panOf(0, -10)).toBe(0);
    expect(panOf(5, -10)).toBeGreaterThan(0);
    expect(panOf(-5, -10)).toBeLessThan(0);
    expect(panOf(100, -1)).toBe(0.8);
    expect(panOf(-100, -1)).toBe(-0.8);
  });
});

describe("choosing loops", () => {
  const cands = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, gain: 0.1 + i * 0.01 }));
  it("plays only the loudest few", () => {
    const got = chooseLoops(cands, new Set());
    expect(got.size).toBe(MAX_LOOPS);
    expect(got.has("m9")).toBe(true);
    expect(got.has("m0")).toBe(false);
  });
  it("leaves out what can't be heard", () => {
    expect(chooseLoops([{ id: "a", gain: 0.001 }], new Set()).size).toBe(0);
  });
  it("keeps one playing rather than swap for one just as loud", () => {
    const two = [
      { id: "a", gain: 0.3 },
      { id: "b", gain: 0.32 },
    ];
    expect([...chooseLoops(two, new Set(["a"]), 1)]).toEqual(["a"]);
    expect([...chooseLoops(two, new Set(), 1)]).toEqual(["b"]);
    // Clearly louder wins anyway.
    expect([...chooseLoops([two[0]!, { id: "b", gain: 0.5 }], new Set(["a"]), 1)]).toEqual(["b"]);
  });
});

/** Checks a recipe is playable: times go forward, loudness ends at silence, pitches are real. */
function valid(name: string, r: Recipe) {
  expect(r.length, name).toBeGreaterThan(0);
  for (const p of r) {
    expect(p.vol.at(-1)![1], `${name} ends silent`).toBe(0);
    const curves = [p.vol, p.freq ?? [], p.filter?.freq ?? []];
    for (const c of curves)
      for (let i = 1; i < c.length; i++)
        expect(c[i]![0], `${name} time order`).toBeGreaterThanOrEqual(c[i - 1]![0]);
    for (const [, v] of p.vol) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    for (const [, f] of [...(p.freq ?? []), ...(p.filter?.freq ?? [])]) expect(f).toBeGreaterThan(0);
    if (p.wave !== "noise") expect(p.freq, `${name} has a pitch`).toBeDefined();
  }
  expect(duration(r), name).toBeLessThanOrEqual(1.8);
}

describe("recipes", () => {
  it("are all playable and short", () => {
    for (const [k, r] of Object.entries({ ...CALLS, ...STEPS, ...TALK, ...MACHINES })) valid(k, r);
    for (const s of ["Hi!", "Well met, friend!", "Where is the treasure?", "🐶 ❤️"])
      valid(s, babble(s, 1, Math.random));
    valid("radio", radio(babble("Ground control", 1, Math.random)));
  });
  it("babbles a syllable per few letters, rising at a question", () => {
    expect(babble("Hi", 1, seq(7))).toHaveLength(2);
    expect(babble("A very long sentence indeed, with many words", 1, seq(7))).toHaveLength(7);
    const ask = babble("Is it?", 1, () => 0.5).at(-1)!.freq!;
    const tell = babble("It is.", 1, () => 0.5).at(-1)!.freq!;
    expect(ask[1]![1]).toBeGreaterThan(ask[0]![1]);
    expect(tell[1]![1]).toBeLessThan(tell[0]![1]);
  });
  it("loops have sane ranges", () => {
    for (const [k, l] of Object.entries(LOOPS) as [string, LoopSpec][]) {
      expect(l.pitch[0], k).toBeGreaterThan(0);
      expect(l.idle, k).toBeGreaterThanOrEqual(0);
      expect(l.idle, k).toBeLessThanOrEqual(1);
      expect(l.level, k).toBeGreaterThan(0);
      expect(l.level, k).toBeLessThanOrEqual(1);
      expect(l.osc.length + (l.noise ? 1 : 0), k).toBeGreaterThan(0);
    }
  });
});

describe("what movers sound like", () => {
  it("every animal calls, every vehicle has an engine or a paddle, every figure talks", () => {
    for (const i of movers) {
      const s = soundOf(i);
      if (i.category === "creature") expect(s.call, i.id).toBeDefined();
      if (i.category === "vehicle") expect(s.loop ?? s.step, i.id).toBeDefined();
      expect(s.talk, i.id).toBeDefined();
      if (s.call) expect(s.every, i.id).toBeDefined();
    }
  });
  it("picks a fitting sound", () => {
    const of = (id: string) => soundOf(items.find((i) => i.id.endsWith(`.${id}`))!);
    expect(of("cat").call).toBe("meow");
    expect(of("cow").call).toBe("moo");
    expect(of("bee").loop).toBe("bee");
    expect(of("bunny").step?.kind).toBe("thump");
    expect(of("tractor").loop).toBe("tractor");
    expect(of("firetruck").call).toBe("siren");
    expect(of("ufo").loop).toBe("ufo");
    expect(of("canoe").step?.kind).toBe("paddle");
    expect(of("tugboat").loop).toBe("motorboat");
    expect(of("robot").talk).toEqual({ sound: "robot" });
    expect(of("ghost").talk).toEqual({ sound: "ghost" });
    expect(of("oobi").step?.kind).toBe("boing");
  });
  it("gives villagers voices of their own", () => {
    const pitches = movers
      .filter((i) => /villager/.test(i.id))
      .map((i) => (soundOf(i).talk as { babble: number }).babble);
    expect(new Set(pitches).size).toBe(pitches.length);
  });
});
