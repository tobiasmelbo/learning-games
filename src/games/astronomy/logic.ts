import { formatNumber, has, t } from "../../i18n";
import { pick, randInt, shuffle, type Rng } from "../../loot/rng";
import { choice, distinct, type QuizQuestion, type QuizSpec } from "../shared/quiz";
import { CHARTS, picture, type Cons } from "./sky";

/**
 * Astronomy (DECISIONS.md 132): the planets (order, years, days, moons),
 * the Moon and the Sun, stars and constellations (drawn), and on to light,
 * galaxies, eclipses and seasons. Mostly picked answers; a few typed numbers.
 */
export const PLANETS = [
  "mercury",
  "venus",
  "earth",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
] as const;
export type Planet = (typeof PLANETS)[number];
/** Length of a year, Earth days. */
const YEAR_DAYS: Record<Planet, number> = {
  mercury: 88,
  venus: 225,
  earth: 365,
  mars: 687,
  jupiter: 4333,
  saturn: 10759,
  uranus: 30687,
  neptune: 60190,
};
const GIANTS: readonly Planet[] = ["jupiter", "saturn", "uranus", "neptune"];

/** A fact question: its texts are games.astronomy.facts.<id>.{q, a, w, how}. */
interface Fact {
  lv: number;
  /** The answer is this planet (choices: other planets). */
  planet?: Planet;
  /** The answer is this constellation (choices: other constellations). */
  cons?: Cons;
  /** A typed number. */
  num?: number;
}

export const FACTS: Record<string, Fact> = {
  closest: { lv: 1, planet: "mercury" },
  furthest: { lv: 1, planet: "neptune" },
  red: { lv: 1, planet: "mars" },
  rings: { lv: 1, planet: "saturn" },
  biggest: { lv: 1, planet: "jupiter" },
  smallest: { lv: 1, planet: "mercury" },
  hottest: { lv: 1, planet: "venus" },
  home: { lv: 1, planet: "earth" },
  sunIs: { lv: 1 },
  earthYear: { lv: 1 },
  earthDay: { lv: 1 },
  moonGoes: { lv: 1 },
  count: { lv: 1, num: 8 },
  shortestYear: { lv: 2, planet: "mercury" },
  longestYear: { lv: 2, planet: "neptune" },
  spot: { lv: 2, planet: "jupiter" },
  moonMonth: { lv: 2 },
  belt: { lv: 2 },
  pluto: { lv: 2 },
  rocky: { lv: 2, num: 4 },
  titan: { lv: 3, planet: "saturn" },
  ganymede: { lv: 3, planet: "jupiter" },
  triton: { lv: 3, planet: "neptune" },
  phobos: { lv: 3, planet: "mars" },
  noMoons: { lv: 3 },
  tilted: { lv: 3, planet: "uranus" },
  backwards: { lv: 3, planet: "venus" },
  olympus: { lv: 3, planet: "mars" },
  float: { lv: 3, planet: "saturn" },
  shortDay: { lv: 3, planet: "jupiter" },
  longDay: { lv: 3, planet: "venus" },
  au: { lv: 3 },
  jupiterAu: { lv: 3 },
  polaris: { lv: 4 },
  sirius: { lv: 4 },
  nearestStar: { lv: 4 },
  proxima: { lv: 4 },
  lightYear: { lv: 4 },
  sunLight: { lv: 4 },
  dipper: { lv: 4, cons: "umaj" },
  southern: { lv: 4, cons: "crux" },
  galaxy: { lv: 5 },
  andromeda: { lv: 5 },
  lightSpeed: { lv: 5 },
  seasons: { lv: 5 },
  solarEclipse: { lv: 5 },
  lunarEclipse: { lv: 5 },
  fullMoon: { lv: 5 },
  sunAge: { lv: 5 },
  sunMade: { lv: 5 },
  sunSize: { lv: 5 },
  moonLight: { lv: 5 },
};

/** Bright stars and the constellation each is in. */
export const STARS: Record<string, Cons> = {
  Betelgeuse: "orion",
  Rigel: "orion",
  Polaris: "umin",
  Vega: "lyra",
  Deneb: "cygnus",
  Antares: "scorpius",
  Regulus: "leo",
  Aldebaran: "taurus",
  Sirius: "cmaj",
};
const ZODIAC: readonly Cons[] = ["leo", "scorpius", "taurus"];
const CONS = Object.keys(CHARTS) as Cons[];

type Gen =
  "nth" | "nearest" | "furthest" | "after" | "place" | "giant" | "year" | "picture" | "starIn" | "zodiac";

export interface Level {
  ms: number;
  /** Generated kinds at this level. */
  gens: Gen[];
  /** Share of questions that are generated, not facts. */
  genShare: number;
}

export const LEVELS: Record<number, Level> = {
  1: { ms: 150_000, gens: ["nth"], genShare: 0.25 },
  2: { ms: 150_000, gens: ["nearest", "furthest", "after", "place", "giant"], genShare: 0.4 },
  3: { ms: 150_000, gens: ["year", "nearest", "furthest"], genShare: 0.25 },
  4: { ms: 150_000, gens: ["picture", "picture", "starIn", "zodiac"], genShare: 0.45 },
  5: { ms: 150_000, gens: ["picture", "starIn", "year", "zodiac"], genShare: 0.35 },
};

export const COUNT = 10;
export const CLEAR_AT = 8;

const tx = (k: string, p?: Record<string, string | number>) => t(`games.astronomy.${k}`, p);
const planet = (p: Planet) => tx(`planets.${p}`);
const cons = (c: Cons) => tx(`cons.${c}.name`);
const ORDER = () => PLANETS.map(planet).join(", ");
/** A year's length in words: days under 400, else years. */
export function yearText(p: Planet): string {
  const d = YEAR_DAYS[p];
  if (d < 400) return tx("days", { n: d });
  const y = d / 365.25;
  return tx("years", { n: formatNumber(y, { maximumFractionDigits: y < 20 ? 1 : 0 }) });
}

function fact(id: string, rng: Rng): QuizQuestion {
  const f = FACTS[id]!;
  const base = `facts.${id}`;
  const how = has(`games.astronomy.${base}.how`) ? tx(`${base}.how`) : undefined;
  const q = { prompt: tx(`${base}.q`), how, tag: id };
  if (f.num !== undefined) return { ...q, answers: [String(f.num)], show: String(f.num), numeric: true };
  if (f.planet) return choice(rng, q, planet(f.planet), PLANETS.filter((p) => p !== f.planet).map(planet));
  if (f.cons) return choice(rng, q, cons(f.cons), CONS.filter((c) => c !== f.cons).map(cons));
  return choice(rng, q, tx(`${base}.a`), tx(`${base}.w`).split("|"));
}

function generated(kind: Gen, rng: Rng): QuizQuestion {
  switch (kind) {
    case "nth": {
      const n = randInt(rng, 1, 8);
      return choice(
        rng,
        { prompt: tx("nth", { n }), how: tx("howOrder", { order: ORDER() }), tag: kind },
        planet(PLANETS[n - 1]!),
        PLANETS.filter((_, k) => k !== n - 1).map(planet),
      );
    }
    case "nearest":
    case "furthest": {
      const four = shuffle(rng, [...PLANETS]).slice(0, 4);
      const order = (p: Planet) => PLANETS.indexOf(p);
      const right = [...four].sort((a, b) =>
        kind === "nearest" ? order(a) - order(b) : order(b) - order(a),
      )[0]!;
      return choice(
        rng,
        { prompt: tx(kind), how: tx("howOrder", { order: ORDER() }), tag: kind },
        planet(right),
        four.filter((p) => p !== right).map(planet),
      );
    }
    case "after": {
      const k = randInt(rng, 0, 6);
      return choice(
        rng,
        {
          prompt: tx("after", { p: planet(PLANETS[k]!) }),
          how: tx("howOrder", { order: ORDER() }),
          tag: kind,
        },
        planet(PLANETS[k + 1]!),
        PLANETS.filter((_, j) => j !== k + 1 && j !== k).map(planet),
      );
    }
    case "place": {
      const k = randInt(rng, 0, 7);
      return {
        prompt: tx("place", { p: planet(PLANETS[k]!) }),
        answers: [String(k + 1)],
        show: String(k + 1),
        how: tx("howOrder", { order: ORDER() }),
        numeric: true,
        tag: kind,
      };
    }
    case "giant": {
      const right = pick(rng, GIANTS);
      return choice(
        rng,
        { prompt: tx("giant"), how: tx("howGiant"), tag: kind },
        planet(right),
        PLANETS.filter((p) => !GIANTS.includes(p)).map(planet),
      );
    }
    case "year": {
      const p = pick(rng, PLANETS);
      return choice(
        rng,
        { prompt: tx("year", { p: planet(p) }), how: tx("howYear"), tag: kind },
        yearText(p),
        PLANETS.filter((o) => o !== p).map(yearText),
      );
    }
    case "picture": {
      const c = pick(rng, CONS);
      return {
        ...choice(
          rng,
          { prompt: tx("picture"), how: tx(`cons.${c}.how`), tag: kind },
          cons(c),
          CONS.filter((o) => o !== c).map(cons),
        ),
        sky: picture(c),
        key: c,
      };
    }
    case "starIn": {
      const star = pick(rng, Object.keys(STARS));
      const c = STARS[star]!;
      return choice(
        rng,
        { prompt: tx("starIn", { star }), how: tx(`cons.${c}.how`), tag: kind },
        cons(c),
        CONS.filter((o) => o !== c).map(cons),
      );
    }
    case "zodiac": {
      const right = pick(rng, ZODIAC);
      return choice(
        rng,
        { prompt: tx("zodiac"), how: tx("howZodiac"), tag: kind },
        cons(right),
        CONS.filter((c) => !ZODIAC.includes(c)).map(cons),
      );
    }
  }
}

export const ASTRONOMY: QuizSpec = {
  id: "astronomy",
  count: COUNT,
  clearAt: CLEAR_AT,
  timeMs: (d) => LEVELS[d]!.ms,
  make: (d, rng) => {
    const level = LEVELS[d]!;
    const here = shuffle(
      rng,
      Object.keys(FACTS).filter((id) => FACTS[id]!.lv === d),
    );
    const before = shuffle(
      rng,
      Object.keys(FACTS).filter((id) => FACTS[id]!.lv < d && FACTS[id]!.lv >= d - 2),
    );
    const qs = distinct(COUNT, () => {
      const r = rng.next();
      if (r < level.genShare) return generated(pick(rng, level.gens), rng);
      // Mostly this level's facts, a few from the two before.
      const fromBefore = before.length && (r > 0.85 || !here.length);
      const id = (fromBefore ? before.pop() : here.pop()) ?? pick(rng, Object.keys(FACTS));
      return fact(id, rng);
    });
    return shuffle(rng, qs);
  },
};
