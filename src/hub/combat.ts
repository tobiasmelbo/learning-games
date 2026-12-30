/**
 * Fighting between figures (DECISIONS.md 135), the rules without the
 * world: who is on which side, how much health each has, what each attack
 * does and how far it reaches, and whom a fighter goes for.
 *
 * Two sides: the dark (purple wizard, skeleton, vampire, zombie, orc,
 * pirate) and the light (knight, blue wizard, hero, guard, archer).
 * Everyone else keeps out of it, but a cannonball or a ballista bolt knocks
 * out any figure. A knocked-out figure comes back where it was placed.
 */

export type Side = "dark" | "light";
export type Style = "melee" | "archer" | "mage";
export type Attack = "fist" | "sword" | "spear" | "arrow" | "magic" | "siege";

export const SIDES: Readonly<Record<string, Side>> = {
  "characters.wizard_purple": "dark",
  "spooky.skeleton": "dark",
  "spooky.vampire": "dark",
  "spooky.zombie": "dark",
  "characters.orc": "dark",
  "characters.pirate": "dark",
  "characters.knight": "light",
  "characters.wizard_blue": "light",
  "characters.hero": "light",
  "characters.guard": "light",
  "characters.archer": "light",
};

const STYLES: Readonly<Record<string, Style>> = {
  "characters.archer": "archer",
  "characters.wizard_purple": "mage",
  "characters.wizard_blue": "mage",
};

export const sideOf = (itemId: string): Side | null => SIDES[itemId] ?? null;
export const styleOf = (itemId: string): Style => STYLES[itemId] ?? "melee";

/** Health at full: fighters up close are tough, archers and wizards are not. */
export const MAX_HP: Record<Style, number> = { melee: 100, archer: 45, mage: 55 };
/** Health anyone else has (only a siege shot hurts them, and it knocks them out). */
export const BYSTANDER_HP = 50;

/** What an attack takes off. Bare hands are weak: a weapon from a rack matters. */
export const DAMAGE: Record<Attack, number> = {
  fist: 7,
  sword: 22,
  spear: 18,
  arrow: 12,
  magic: 16,
  siege: 1000,
};
/** Seconds between attacks. */
export const COOLDOWN: Record<Exclude<Attack, "siege">, number> = {
  fist: 0.9,
  sword: 1.1,
  spear: 1.2,
  arrow: 1.8,
  magic: 2.2,
};

/** How near (cells, middle to middle) a fighter must be to strike; shooters keep further off. */
export function reach(style: Style, attack: Attack): { min: number; max: number } {
  if (style === "archer") return { min: 2.5, max: 6.5 };
  if (style === "mage") return { min: 1.8, max: 4.5 };
  return { min: 0, max: attack === "spear" ? 1.15 : 0.85 };
}

/** The attack a fighter makes: its style's, or a melee fighter's weapon (fists without one). */
export function attackOf(style: Style, weapon: "sword" | "spear" | null): Exclude<Attack, "siege"> {
  if (style === "archer") return "arrow";
  if (style === "mage") return "magic";
  return weapon ?? "fist";
}

/** How far a fighter sees a foe, and how far from its home it will chase one. */
export const SIGHT = 6;
export const LEASH = 10;

/**
 * A knocked-out figure (DECISIONS.md 138): seconds it reels, dizzy, on its
 * feet; seconds it then fades away where it stands; seconds it's gone
 * before it's back home. Nobody falls over: gentle for young players.
 */
export const DOWN = { reel: 0.7, fade: 0.9, lie: 1.6, gone: 3.6 };
/** Health back per second, after this many seconds without a hit. */
export const REGEN = { after: 6, perSecond: 4 };

export interface Fighter {
  id: string;
  side: Side | null;
  x: number;
  z: number;
  /** Knocked out, in a boat, held up by an arm…: not to be fought. */
  out: boolean;
}

export const foes = (a: Side | null, b: Side | null): boolean => !!a && !!b && a !== b;

/**
 * Whom `me` goes for: the nearest foe in sight that isn't out, and not
 * further than LEASH from `home`. Keeps its current target while it's in
 * sight (no dithering between two at the same distance).
 */
export function pickTarget(
  me: Fighter,
  home: { x: number; z: number },
  others: readonly Fighter[],
  current: string | null,
  /** Can `me` see it (no wall between)? Asked only of the nearest few, nearest first. */
  sees: (o: Fighter) => boolean = () => true,
): Fighter | null {
  const near: { o: Fighter; score: number }[] = [];
  for (const o of others) {
    if (o.id === me.id || o.out || !foes(me.side, o.side)) continue;
    const d = Math.hypot(o.x - me.x, o.z - me.z);
    if (d > SIGHT || Math.hypot(o.x - home.x, o.z - home.z) > LEASH) continue;
    near.push({ o, score: o.id === current ? d - 1 : d });
  }
  near.sort((a, b) => a.score - b.score);
  return near.find((n) => sees(n.o))?.o ?? null;
}

/** Health after a hit, and whether that knocked it out. */
export function hurt(hp: number, attack: Attack): { hp: number; down: boolean } {
  const left = Math.max(0, hp - DAMAGE[attack]);
  return { hp: left, down: left <= 0 };
}
