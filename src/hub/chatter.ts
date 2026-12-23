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
