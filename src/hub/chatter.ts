// What movers say when they bump into each other (DESIGN.md §10.5): animals
// an emoji, figures a short line that fits who they are (a knight and an
// astronaut say different things), vehicles a beep or a horn. Pure: the
// caller passes the random source.

import type { Item } from "../catalog/schema";

const ANIMALS: Record<string, string> = {
  beaver: "🦫",
  bee: "🐝",
  bunny: "🐰",
  cat: "😺",
  caterpillar: "🐛",
  chick: "🐣",
  cow: "🐮",
  crab: "🦀",
  deer: "🦌",
  dog: "🐶",
  elephant: "🐘",
  fish: "🐟",
  fox: "🦊",
  giraffe: "🦒",
  hog: "🐗",
  koala: "🐨",
  lion: "🦁",
  monkey: "🐵",
  panda: "🐼",
  parrot: "🦜",
  penguin: "🐧",
  pig: "🐷",
  polar_bear: "🐻‍❄️",
  tiger: "🐯",
  reindeer: "🦌",
};
/** Added after the animal: a feeling. */
const MOODS = ["❤️", "❓", "❗", "🎵", "😄", "💤", "✨"];

/** Figures by role: the key under `hub.chatter` in the locale files. */
const ROLES: [RegExp, string][] = [
  [/knight|archer|nutcracker|hero/, "knight"],
  [/astronaut/, "astronaut"],
  [/alien/, "alien"],
  [/pirate/, "pirate"],
  [/robot/, "robot"],
  [/doctor/, "doctor"],
  [/police/, "police"],
  [/scientist/, "scientist"],
  [/soldier|guard/, "soldier"],
  [/adventurer/, "adventurer"],
  [/worker/, "worker"],
  [/ghost|skeleton|zombie|vampire|^keeper/, "spooky"], // not the shopkeeper
  [/gingerbread/, "gingerbread"],
];

export type Voice =
  { kind: "emoji"; emoji: string } | { kind: "line"; role: string } | { kind: "vehicle"; options: string[] };

export function voiceOf(item: Item): Voice {
  const name = item.id.slice(item.id.indexOf(".") + 1);
  if (item.category === "creature" || ANIMALS[name]) return { kind: "emoji", emoji: ANIMALS[name] ?? "🐾" };
  if (item.category === "vehicle") {
    if (item.movement === "sail") return { kind: "vehicle", options: ["⚓", "🌊", "📯"] };
    if (item.movement === "fly") return { kind: "vehicle", options: ["🚀", "✨", "🛸"] };
    if (/police|ambulance|firetruck/.test(name)) return { kind: "vehicle", options: ["🚨", "🚨🚨"] };
    return { kind: "vehicle", options: ["📯", "🚗💨"] };
  }
  for (const [re, role] of ROLES) if (re.test(name)) return { kind: "line", role };
  return { kind: "line", role: "villager" };
}

/**
 * One thing to say. `lines(role)` gives the role's phrases in the current
 * language (from `hub.chatter.<role>`, "|"-separated); `rnd` is in [0, 1).
 * `reply`: the second speaker answers rather than greets, when the role has
 * answers (the lines after "//").
 */
export function pickLine(
  voice: Voice,
  lines: (role: string) => string,
  rnd: () => number,
  reply = false,
): string {
  const pick = <T>(list: T[]): T => list[Math.floor(rnd() * list.length)]!;
  if (voice.kind === "emoji") return rnd() < 0.3 ? voice.emoji : `${voice.emoji} ${pick(MOODS)}`;
  if (voice.kind === "vehicle") return pick(voice.options);
  const [greet, answer] = lines(voice.role).split("//");
  const list = (reply && answer ? answer : greet!)
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? pick(list) : "👋";
}

/** Morning, day, evening or night, from the clock (hours 0–24). */
export type DayPart = "morning" | "day" | "evening" | "night";
export function dayPart(hour: number): DayPart {
  const h = ((hour % 24) + 24) % 24;
  return h >= 5 && h < 10 ? "morning" : h < 17 && h >= 10 ? "day" : h >= 17 && h < 21 ? "evening" : "night";
}

/** One side of a conversation: how it talks, its animal name (animals), what it carries. */
export interface Speaker {
  voice: Voice;
  animal?: string;
  carry?: string | null;
}
/** A line of a conversation: who says it (0: the first mover given, 1: the other). */
export interface Turn {
  who: 0 | 1;
  text: string;
}

/**
 * Figures that have something special to say to each other (both role keys
 * under `hub.chatter`): the first role speaks first, with the greetings of
 * `hub.chatter.pairs.<key>`, and the second answers.
 */
const PAIRS: [string, string, string][] = [
  ["astronaut", "alien", "astronautAlien"],
  ["knight", "spooky", "knightSpooky"],
  ["police", "pirate", "policePirate"],
  ["pirate", "pirate", "pirates"],
  ["robot", "robot", "robots"],
  ["knight", "knight", "knights"],
  ["scientist", "robot", "scientistRobot"],
];

/** Animals that react to each other: the first one's feeling, then the second's. */
const ANIMAL_PAIRS: [string, string, string, string][] = [
  ["cat", "dog", "😾", "❗"],
  ["fox", "chick", "😋", "😱"],
  ["fox", "bunny", "😋", "😱"],
  ["cat", "fish", "😋", "😱"],
  ["lion", "pig", "😋", "😱"],
  ["polar_bear", "penguin", "👋", "❓"],
  ["monkey", "giraffe", "🍌", "❓"],
];

/** An animal's feeling at each part of the day. */
const MOODS_AT: Record<DayPart, string[]> = {
  morning: ["☀️", "🎵", "😄", "❤️"],
  day: MOODS,
  evening: ["❤️", "🎵", "😄", "✨"],
  night: ["💤", "🌙", "🥱"],
};

/**
 * A conversation when two movers meet (DECISIONS.md 104): two lines, now and
 * then a third, the first speaker's goodbye. `lines(key)` gives the phrases
 * under `hub.chatter.<key>` ("|" between choices, "//" before the answers).
 *
 * - Certain figures have their own exchange (an astronaut and an alien, a
 *   knight and a ghost, two pirates, ...), and so do certain animals (a cat
 *   and a dog, a fox and a chick, ...); two animals of a kind say ❤️.
 * - A figure meeting an animal talks to it, and the animal answers.
 * - A figure carrying a weapon is asked about it.
 * - Mornings, evenings and nights, figures often greet by the time of day,
 *   ghosts like the night, and animals are sleepy at night.
 */
export function converse(
  a: Speaker,
  b: Speaker,
  part: DayPart,
  lines: (key: string) => string,
  rnd: () => number,
): Turn[] {
  const pick = <T>(list: T[]): T => list[Math.floor(rnd() * list.length)]!;
  /** A choice from the greetings (or the answers) of a phrase list. */
  const from = (key: string, answer: boolean) => {
    const [greet, reply] = lines(key).split("//");
    const list = ((answer ? reply : greet) ?? greet!)
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    return list.length ? pick(list) : "👋";
  };
  const mood = () => pick(MOODS_AT[part]);
  const emojiOf = (s: Speaker) => (s.voice.kind === "emoji" ? s.voice.emoji : "🐾");
  const role = (s: Speaker) => (s.voice.kind === "line" ? s.voice.role : null);
  const two = (first: 0 | 1, x: string, y: string): Turn[] => [
    { who: first, text: x },
    { who: first === 0 ? 1 : 0, text: y },
  ];
  /** Two figures: now and then the first says goodbye too. */
  const bye = (turns: Turn[]): Turn[] =>
    rnd() < 0.3 ? [...turns, { who: turns[0]!.who, text: from("bye", false) }] : turns;
  const speakers = [a, b] as const;

  // Two animals.
  if (a.voice.kind === "emoji" && b.voice.kind === "emoji") {
    for (const [x, y, fx, fy] of ANIMAL_PAIRS)
      for (const first of [0, 1] as const) {
        const p = speakers[first],
          q = speakers[first === 0 ? 1 : 0];
        if (p.animal === x && q.animal === y) return two(first, `${emojiOf(p)} ${fx}`, `${emojiOf(q)} ${fy}`);
      }
    if (a.animal && a.animal === b.animal) return two(0, `${emojiOf(a)} ❤️`, `${emojiOf(b)} ❤️`);
    return two(0, rnd() < 0.3 ? emojiOf(a) : `${emojiOf(a)} ${mood()}`, `${emojiOf(b)} ${mood()}`);
  }

  // A figure and an animal: it talks to the animal, which answers.
  for (const first of [0, 1] as const) {
    const p = speakers[first],
      q = speakers[first === 0 ? 1 : 0];
    if (p.voice.kind === "line" && q.voice.kind === "emoji") {
      const feeling =
        role(p) === "spooky" ? "😱" : part === "night" ? pick(MOODS_AT.night) : pick(["❤️", "😄", "🎵"]);
      return two(first, from("pet", false).replace("{animal}", emojiOf(q)), `${emojiOf(q)} ${feeling}`);
    }
  }

  // Vehicles: their sounds, as before.
  if (a.voice.kind !== "line" || b.voice.kind !== "line")
    return two(0, pickLine(a.voice, lines, rnd), pickLine(b.voice, lines, rnd, true));

  // Two figures. A special pair?
  for (const [x, y, key] of PAIRS)
    for (const first of [0, 1] as const) {
      const p = speakers[first],
        q = speakers[first === 0 ? 1 : 0];
      if (role(p) === x && role(q) === y && rnd() < 0.7)
        return bye(two(first, from(`pairs.${key}`, false), from(`pairs.${key}`, true)));
    }
  // A ghost at night.
  if (part === "night")
    for (const first of [0, 1] as const)
      if (role(speakers[first]) === "spooky" && rnd() < 0.6)
        return two(first, from("pairs.spookyNight", false), from("pairs.spookyNight", true));
  // Carrying a weapon: the other asks about it.
  for (const first of [0, 1] as const) {
    const q = speakers[first === 0 ? 1 : 0];
    if (q.carry && rnd() < 0.5)
      return two(first, from(`carry.${q.carry}`, false), from("carry.reply", false));
  }
  // Mornings, evenings and nights: often a greeting for the time of day
  // (always at night for villagers: their lines are about nice days).
  const villagers = role(a) === "villager" || role(b) === "villager";
  if (part !== "day" && ((part === "night" && villagers) || rnd() < 0.5))
    return bye(two(0, from(`time.${part}`, false), from(`time.${part}`, true)));
  return bye(two(0, pickLine(a.voice, lines, rnd), pickLine(b.voice, lines, rnd, true)));
}
