// Which sounds a mover makes (DESIGN.md §10.10): a cat meows, a tractor
// putt-putts, a UFO hums, a ghost goes "wooo". Pure: from the item alone.

import type { Item } from "../catalog/schema";
import type { CallKind, LoopKind, StepKind, TalkKind } from "./recipes";

export interface EntitySound {
  /** Plays while it is heard: an engine, a hum. */
  loop?: LoopKind;
  /** Its own call now and then (animals, sirens). */
  call?: CallKind;
  /** Seconds between calls, at least and at most. */
  every?: [number, number];
  /** A hop landing ("hop": each landing) or a paddle stroke ("stroke": while moving). */
  step?: { kind: StepKind; on: "hop" | "stroke" };
  /** What a speech bubble sounds like: its call, babble, or a sound of its own. */
  talk: { call: CallKind } | { babble: number; radio?: boolean } | { sound: TalkKind; pitch?: number };
}

const ANIMAL: Record<string, CallKind> = {
  cat: "meow",
  dog: "woof",
  cow: "moo",
  pig: "oink",
  hog: "oink",
  chick: "peep",
  parrot: "squawk",
  lion: "roar",
  tiger: "roar",
  polar_bear: "growl",
  elephant: "trumpet",
  penguin: "honk",
  fox: "yip",
  deer: "bleat",
  reindeer: "jingle",
  monkey: "chatter",
  fish: "bubbles",
  crab: "click",
  beaver: "slap",
  koala: "grunt",
  panda: "squeak",
  bunny: "squeak",
  giraffe: "hum",
  caterpillar: "munch",
  bee: "squeak",
};

/** Figures whose talk isn't babble. */
const FIGURES: [RegExp, EntitySound["talk"]][] = [
  [/robot/, { sound: "robot" }],
  [/ghost/, { sound: "ghost" }],
  [/skeleton/, { sound: "rattle" }],
  [/zombie/, { sound: "groan" }],
  [/^oo|alien|gingerbread/, { babble: 1.7 }],
  [/orc|vampire|^keeper/, { babble: 0.7 }],
  [/knight|soldier|guard|pirate/, { babble: 0.85 }],
];

/** A steady per-name number in [0, 1): each villager's voice is its own. */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 2 ** 32;
}

export function soundOf(item: Item): EntitySound {
  const name = item.id.slice(item.id.indexOf(".") + 1);
  if (item.category === "creature") {
    const call = ANIMAL[name] ?? "squeak";
    return {
      call,
      every: name === "fish" || name === "caterpillar" ? [14, 30] : [10, 28],
      talk: { call },
      ...(name === "bee" ? { loop: "bee" as const } : {}),
      ...(item.movement === "hop" ? { step: { kind: "thump" as const, on: "hop" as const } } : {}),
    };
  }
  if (item.category === "vehicle") {
    if (item.movement === "fly") return { loop: /ufo/.test(name) ? "ufo" : "jet", talk: { sound: "beep" } };
    if (item.movement === "sail") {
      if (/row|canoe/.test(name))
        return { step: { kind: "paddle", on: "stroke" }, talk: { sound: "horn", pitch: 1.3 } };
      if (/pirate|sailing|sailboat/.test(name)) return { loop: "waves", talk: { sound: "bell" } };
      return { loop: "motorboat", talk: /speed/.test(name) ? { sound: "horn" } : { sound: "foghorn" } };
    }
    const siren = /police|ambulance|firetruck/.test(name);
    const loop: LoopKind = /tractor/.test(name)
      ? "tractor"
      : /kart/.test(name)
        ? "kart"
        : /future|rover/.test(name)
          ? "electric"
          : /race|sports/.test(name)
            ? "race"
            : /truck|garbage|delivery/.test(name)
              ? "truck"
              : "car";
    const horn = loop === "truck" || loop === "tractor" ? 0.7 : loop === "kart" ? 1.4 : 1;
    return {
      loop,
      talk: { sound: "horn", pitch: horn },
      ...(siren ? { call: "siren" as const, every: [40, 90] as [number, number] } : {}),
    };
  }
  // Figures.
  const hop = item.movement === "hop" ? { step: { kind: "boing" as const, on: "hop" as const } } : {};
  for (const [re, talk] of FIGURES) if (re.test(name)) return { talk, ...hop };
  if (/astronaut/.test(name)) return { talk: { babble: 1, radio: true }, ...hop };
  // Everyone else talks in a voice of their own, a little higher or lower.
  return { talk: { babble: 0.85 + hash01(name) * 0.35 }, ...hop };
}
