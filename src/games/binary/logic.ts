import { t } from "../../i18n";
import { pick, randInt, shuffle, type Rng } from "../../loot/rng";
import { distinct, type QuizQuestion, type QuizSpec } from "../shared/quiz";

/**
 * Binary ↔ decimal (DECISIONS.md 131): convert both ways, from 4 bits up
 * to 10, then hexadecimal, adding in binary, and how much n bits hold.
 */
type Kind =
  "toBin" | "toDec" | "howMany" | "largest" | "add" | "hexToDec" | "decToHex" | "binToHex" | "hexToBin";

export interface Level {
  /** Numbers for the conversions, inclusive. */
  range: [number, number];
  kinds: Kind[];
  ms: number;
}

export const LEVELS: Record<number, Level> = {
  1: { range: [2, 15], kinds: ["toBin", "toDec"], ms: 150_000 },
  2: { range: [8, 63], kinds: ["toBin", "toDec", "toBin", "toDec", "howMany", "largest"], ms: 180_000 },
  3: { range: [16, 255], kinds: ["toBin", "toDec", "toBin", "toDec", "add"], ms: 210_000 },
  4: {
    range: [16, 255],
    kinds: ["hexToDec", "decToHex", "binToHex", "hexToBin", "toBin", "toDec"],
    ms: 210_000,
  },
  5: {
    range: [256, 1023],
    kinds: ["toBin", "toDec", "add", "hexToDec", "decToHex", "binToHex", "hexToBin", "howMany", "largest"],
    ms: 240_000,
  },
};

export const COUNT = 10;
export const CLEAR_AT = 8;

export const bin = (n: number): string => n.toString(2);
export const hex = (n: number): string => n.toString(16).toUpperCase();
/** The powers of two that make n, biggest first: 13 → [8, 4, 1]. */
export function powers(n: number): number[] {
  const out: number[] = [];
  for (let p = 1 << 30; p >= 1; p >>= 1) if (n & p) out.push(p);
  return out;
}
/** Binary in groups of four from the right: 101101 → "10 1101". */
export const grouped = (b: string): string => b.replace(/\B(?=(\d{4})+(?!\d))/g, " ");
const HEX_DIGIT = (d: number) => (d < 10 ? String(d) : `${hex(d)} (${d})`);

export function question(kind: Kind, level: Level, rng: Rng): QuizQuestion {
  const [lo, hi] = level.range;
  const n = randInt(rng, lo, hi);
  const sum = powers(n).join(" + ");
  switch (kind) {
    case "toBin":
      return {
        prompt: t("games.binary.toBin"),
        big: String(n),
        answers: [bin(n)],
        show: `${grouped(bin(n))}₂`,
        how: t("games.binary.howToBin", { n, sum, bin: bin(n) }),
        numeric: true,
        tag: kind,
      };
    case "toDec":
      return {
        prompt: t("games.binary.toDec"),
        big: `${grouped(bin(n))}₂`,
        answers: [String(n)],
        show: String(n),
        how: t("games.binary.howToDec", { bin: bin(n), sum, n }),
        numeric: true,
        tag: kind,
      };
    case "howMany":
    case "largest": {
      const k = randInt(rng, 2, hi > 255 ? 16 : 8);
      const all = 2 ** k;
      return kind === "howMany"
        ? {
            prompt: t("games.binary.howMany", { k }),
            answers: [String(all)],
            show: String(all),
            how: t("games.binary.howHowMany", { k, all }),
            numeric: true,
            tag: kind,
          }
        : {
            prompt: t("games.binary.largest", { k }),
            answers: [String(all - 1)],
            show: String(all - 1),
            how: t("games.binary.howLargest", { k, all, max: all - 1, ones: "1".repeat(k) }),
            numeric: true,
            tag: kind,
          };
    }
    case "add": {
      const top = hi > 255 ? 255 : 31;
      const a = randInt(rng, 3, top),
        b = randInt(rng, 3, top);
      return {
        prompt: t("games.binary.add"),
        big: `${bin(a)} + ${bin(b)}`,
        answers: [bin(a + b)],
        show: `${bin(a + b)}₂`,
        how: t("games.binary.howAdd", { a, b, s: a + b, bin: bin(a + b) }),
        numeric: true,
        tag: kind,
      };
    }
    case "hexToDec":
    case "decToHex": {
      const m = hi > 255 ? randInt(rng, 256, 4095) : n;
      const digits = hex(m).split("");
      const how = t("games.binary.howHex", {
        hex: hex(m),
        sum: digits
          .map((d, k) => `${HEX_DIGIT(parseInt(d, 16))} × ${16 ** (digits.length - 1 - k)}`)
          .join(" + "),
        n: m,
      });
      return kind === "hexToDec"
        ? {
            prompt: t("games.binary.hexToDec"),
            big: `${hex(m)}₁₆`,
            answers: [String(m)],
            show: String(m),
            how,
            numeric: true,
            tag: kind,
          }
        : {
            prompt: t("games.binary.decToHex"),
            big: String(m),
            answers: [hex(m), `0x${hex(m)}`],
            show: `${hex(m)}₁₆`,
            how,
            tag: kind,
          };
    }
    case "binToHex":
    case "hexToBin": {
      const m = randInt(rng, 16, 255);
      const b = bin(m).padStart(8, "0");
      const how = t("games.binary.howNibbles", {
        bin: `${b.slice(0, 4)} ${b.slice(4)}`,
        hex: hex(m),
        a: hex(parseInt(b.slice(0, 4), 2)),
        b: hex(parseInt(b.slice(4), 2)),
      });
      return kind === "binToHex"
        ? {
            prompt: t("games.binary.binToHex"),
            big: `${b.slice(0, 4)} ${b.slice(4)}₂`,
            answers: [hex(m), `0x${hex(m)}`],
            show: `${hex(m)}₁₆`,
            how,
            tag: kind,
          }
        : {
            prompt: t("games.binary.hexToBin"),
            big: `${hex(m)}₁₆`,
            answers: [bin(m)],
            show: `${grouped(bin(m))}₂`,
            how,
            numeric: true,
            tag: kind,
          };
    }
  }
}

export const BINARY: QuizSpec = {
  id: "binary",
  count: COUNT,
  clearAt: CLEAR_AT,
  timeMs: (d) => LEVELS[d]!.ms,
  make: (d, rng) => {
    const level = LEVELS[d]!;
    // Every kind of the level at least once where there's room, the rest at random.
    const qs = distinct(COUNT, (k) =>
      question(k < level.kinds.length ? level.kinds[k]! : pick(rng, level.kinds), level, rng),
    );
    return shuffle(rng, qs);
  },
};
