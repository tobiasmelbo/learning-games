import { formatNumber, t } from "../../i18n";
import { pick, randInt, shuffle, type Rng } from "../../loot/rng";
import { choice, distinct, type QuizQuestion, type QuizSpec } from "../shared/quiz";

/**
 * Advanced maths (DECISIONS.md 133): logarithms (lg, ln, log₂ and other
 * bases, the rules, solving for x) and exact trigonometric values (degrees,
 * then radians, all four quadrants, inverse functions, the unit-circle
 * identity). Logs are typed (fractions and decimals both count); exact
 * values are picked.
 */
type Kind =
  | "power"
  | "logInt"
  | "trigQ1"
  | "logFrac"
  | "ln"
  | "trigDeg"
  | "logRules"
  | "changeBase"
  | "trigRadQ1"
  | "solve"
  | "trigRad"
  | "inverse"
  | "degRad"
  | "pythag"
  | "lgApprox";

export const LEVELS: Record<number, { kinds: Kind[]; ms: number }> = {
  1: { kinds: ["logInt", "logInt", "trigQ1", "trigQ1", "power"], ms: 180_000 },
  2: { kinds: ["logFrac", "ln", "trigDeg", "trigDeg", "logInt"], ms: 180_000 },
  3: { kinds: ["logRules", "changeBase", "trigRadQ1", "trigRadQ1", "ln"], ms: 210_000 },
  4: { kinds: ["solve", "solve", "trigRad", "trigRad", "inverse"], ms: 210_000 },
  5: {
    kinds: ["degRad", "pythag", "lgApprox", "trigRad", "inverse", "solve", "logRules", "changeBase"],
    ms: 240_000,
  },
};

export const COUNT = 10;
export const CLEAR_AT = 8;

const tx = (k: string, p?: Record<string, string | number>) => t(`games.advmath.${k}`, p);
const SUB: Record<string, string> = {
  "0": "₀",
  "1": "₁",
  "2": "₂",
  "3": "₃",
  "4": "₄",
  "5": "₅",
  "6": "₆",
  "7": "₇",
  "8": "₈",
  "9": "₉",
};
const SUP: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "-": "⁻",
  x: "ˣ",
  "+": "⁺",
  "−": "⁻",
};
export const sub = (s: string | number) => [...String(s)].map((c) => SUB[c] ?? c).join("");
export const sup = (s: string | number) => [...String(s)].map((c) => SUP[c] ?? c).join("");
/** "log₂", or "lg" for base 10. */
const logName = (b: number) => (b === 10 ? "lg" : `log${sub(b)}`);
/** A number as shown: locale decimal sign, minus as "−". */
export const num = (n: number) => formatNumber(n, { maximumFractionDigits: 3 }).replace("-", "−");
/** p/q in lowest terms, "−" for negatives; whole numbers plain. */
export function frac(p: number, q: number): string {
  const g = gcd(Math.abs(p), Math.abs(q));
  const [a, b] = [p / g, q / g];
  const sign = a * b < 0 ? "−" : "";
  return Math.abs(b) === 1 ? `${sign}${Math.abs(a)}` : `${sign}${Math.abs(a)}/${Math.abs(b)}`;
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a || 1);
/** What may be typed for p/q: the fraction and, if it ends, the decimal. */
function fracAnswers(p: number, q: number): string[] {
  const f = frac(p, q).replace("−", "-");
  const d = p / q;
  const dec = Math.abs(d * 1000 - Math.round(d * 1000)) < 1e-9 ? [String(Math.round(d * 1000) / 1000)] : [];
  return [...new Set([f, ...dec])];
}
const typed = (prompt: string, big: string, p: number, q: number, how: string, tag: Kind): QuizQuestion => ({
  prompt,
  big,
  answers: fracAnswers(p, q),
  show: frac(p, q),
  how,
  numeric: true,
  tag,
});

// ---- Exact trigonometric values ----

type Fn = "sin" | "cos" | "tan";
/** sin at reference angles 0, 30, 45, 60, 90 (cos is the same backwards). */
const SIN_REF: Record<number, string> = { 0: "0", 30: "1/2", 45: "√2/2", 60: "√3/2", 90: "1" };
const TAN_REF: Record<number, string> = { 0: "0", 30: "√3/3", 45: "1", 60: "√3", 90: "undefined" };
export const TRIG_VALUES = ["0", "1/2", "√2/2", "√3/2", "1", "√3/3", "√3"];

/** The quadrant (1–4) of an angle in [0, 360), and its reference angle; on an axis: quadrant 0. */
function quadrant(deg: number): { q: number; ref: number } {
  if (deg % 90 === 0) return { q: 0, ref: deg % 180 === 0 ? 0 : 90 };
  const q = Math.floor(deg / 90) + 1;
  const ref = q === 1 ? deg : q === 2 ? 180 - deg : q === 3 ? deg - 180 : 360 - deg;
  return { q, ref };
}

/** The exact value of fn at deg (a multiple of 30 or 45 in [0, 360)): "√3/2", "−1", "undefined". */
export function exact(fn: Fn, deg: number): string {
  const r = (deg * Math.PI) / 180;
  const v = fn === "sin" ? Math.sin(r) : fn === "cos" ? Math.cos(r) : Math.tan(r);
  if (fn === "tan" && Math.abs(Math.cos(r)) < 1e-9) return "undefined";
  const { ref } = quadrant(deg);
  const mag = fn === "sin" ? SIN_REF[ref]! : fn === "cos" ? SIN_REF[90 - ref]! : TAN_REF[ref]!;
  if (mag === "0") return "0";
  return v < 0 ? `−${mag}` : mag;
}

/** deg as a multiple of π: 0, π/6, 2π/3, π, 3π/2. */
export function rad(deg: number): string {
  if (deg === 0) return "0";
  const g = gcd(Math.abs(deg), 180);
  const [p, q] = [deg / g, 180 / g];
  const sign = p < 0 ? "−" : "";
  const top = Math.abs(p) === 1 ? "π" : `${Math.abs(p)}π`;
  return q === 1 ? `${sign}${top}` : `${sign}${top}/${q}`;
}

const show = (v: string) => (v === "undefined" ? tx("undefined") : v);

/** Choices for an exact value: the right one, its sign flipped, the sin/cos swap, then others. */
function trigChoice(
  rng: Rng,
  prompt: string,
  big: string,
  right: string,
  swap: string,
  how: string,
  tag: Kind,
) {
  const flip = right.startsWith("−")
    ? right.slice(1)
    : right === "0" || right === "undefined"
      ? "1"
      : `−${right}`;
  const pool = shuffle(rng, [
    ...TRIG_VALUES,
    ...TRIG_VALUES.filter((v) => v !== "0").map((v) => `−${v}`),
  ]).filter((v) => v !== right && v !== flip && v !== swap);
  const wrong = [...new Set([flip, swap, ...pool])].filter((v) => v !== right).slice(0, 3);
  // The sign flip and the sin/cos swap always: the usual slips.
  return choice(rng, { prompt, big, how, tag }, show(right), wrong.map(show), 4, 2);
}

function trigQuestion(rng: Rng, degs: number[], useRad: boolean, tag: Kind): QuizQuestion {
  const fn = pick(rng, ["sin", "cos", "tan"] as const);
  // tan where it exists, mostly.
  let deg = pick(rng, degs);
  if (fn === "tan" && exact("tan", deg) === "undefined" && rng.next() < 0.7)
    deg = pick(
      rng,
      degs.filter((d) => d % 90 !== 0),
    );
  const v = exact(fn, deg);
  const other = fn === "sin" ? "cos" : fn === "cos" ? "sin" : "sin";
  const swap = exact(other, deg);
  const angle = useRad ? rad(deg) : `${deg}°`;
  const { q, ref } = quadrant(deg);
  const how =
    q <= 1
      ? tx("howQ1", { f: fn, a: angle, v: show(v) })
      : tx("howQuadrant", {
          f: fn,
          a: angle,
          q,
          r: useRad ? rad(ref) : `${ref}°`,
          sign: tx(v.startsWith("−") ? "negative" : "positive"),
          v: show(v),
        });
  return trigChoice(rng, tx("exact"), `${fn} ${angle}`, v, swap, how, tag);
}

const Q1 = [0, 30, 45, 60, 90];
const ALL = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];

// ---- Logarithms ----

const BASES = [2, 3, 5, 10];
const maxPow = (b: number) => (b === 2 ? 10 : b === 3 ? 5 : b === 5 ? 4 : 6);

export function question(kind: Kind, rng: Rng): QuizQuestion {
  const calc = tx("calc");
  switch (kind) {
    case "power": {
      const b = pick(rng, [2, 3, 10]);
      const k = randInt(rng, 2, b === 2 ? 10 : b === 3 ? 5 : 6);
      return typed(calc, `${b}${sup(k)}`, b ** k, 1, tx("howPower", { b, k, n: b ** k }), kind);
    }
    case "logInt": {
      const b = pick(rng, BASES);
      const k = randInt(rng, 0, maxPow(b));
      return typed(
        calc,
        `${logName(b)} ${b ** k}`,
        k,
        1,
        tx("howLog", { log: logName(b), b, x: b ** k, k }),
        kind,
      );
    }
    case "logFrac": {
      const b = pick(rng, [2, 10, 3]);
      if (rng.next() < 0.6) {
        // log of 1/b^k or 0.01: negative
        const k = randInt(rng, 1, b === 2 ? 5 : 3);
        const x = b === 10 ? num(10 ** -k) : `1/${b ** k}`;
        return typed(
          calc,
          `${logName(b)} ${x}`,
          -k,
          1,
          tx("howLog", { log: logName(b), b, x, k: `−${k}` }),
          kind,
        );
      }
      // a root: √b = b^(1/2), ∛b = b^(1/3)
      const [r, n] = pick(rng, [
        ["√", 2],
        ["∛", 3],
      ] as const);
      return typed(
        calc,
        `${logName(b)} ${r}${b}`,
        1,
        n,
        tx("howRoot", { log: logName(b), r, b, k: `1/${n}` }),
        kind,
      );
    }
    case "ln": {
      const k = randInt(rng, -3, 5);
      const form = pick(rng, ["ln", "ln", "root", "back"] as const);
      if (form === "root") return typed(calc, "ln √e", 1, 2, tx("howLn", { x: "√e", k: "1/2" }), kind);
      if (form === "back") {
        const n = randInt(rng, 2, 9);
        const big = rng.next() < 0.5 ? `e^(ln ${n})` : `10^(lg ${n})`;
        return typed(calc, big, n, 1, tx("howBack", { n }), kind);
      }
      const x = k === 0 ? "1" : k === 1 ? "e" : k < 0 ? `1/e${sup(-k)}` : `e${sup(k)}`;
      return typed(calc, `ln ${x}`, k, 1, tx("howLn", { x, k: num(k) }), kind);
    }
    case "logRules": {
      const b = pick(rng, [2, 10]);
      const form = pick(rng, ["add", "sub", "mul"] as const);
      if (form === "add") {
        // lg 4 + lg 25 = lg 100 = 2; log₂ 4 + log₂ 8 = 5
        const pairs: [number, number][] =
          b === 10
            ? [
                [2, 5],
                [4, 25],
                [20, 5],
                [50, 2],
                [8, 125],
                [25, 40],
              ]
            : [
                [4, 8],
                [2, 16],
                [32, 2],
                [8, 8],
                [16, 4],
              ];
        const [x, y] = pick(rng, pairs);
        const k = Math.round(Math.log(x * y) / Math.log(b));
        return typed(
          calc,
          `${logName(b)} ${x} + ${logName(b)} ${y}`,
          k,
          1,
          tx("howAdd", { log: logName(b), x, y, xy: x * y, k }),
          kind,
        );
      }
      if (form === "sub") {
        const k = randInt(rng, 1, 3);
        const y = pick(rng, b === 10 ? [2, 3, 5, 7] : [3, 5, 7]);
        const x = y * b ** k;
        return typed(
          calc,
          `${logName(b)} ${x} − ${logName(b)} ${y}`,
          k,
          1,
          tx("howSub", { log: logName(b), x, y, q: x / y, k }),
          kind,
        );
      }
      const n = randInt(rng, 2, 4);
      const k = randInt(rng, 1, 3);
      return typed(
        calc,
        `${n} · ${logName(b)} ${b ** k}`,
        n * k,
        1,
        tx("howMul", { n, log: logName(b), x: b ** k, k, nk: n * k }),
        kind,
      );
    }
    case "changeBase": {
      // log_{b^m} b^n = n/m: log₄ 8 = 3/2, log₈ 2 = 1/3, log₉ 27 = 3/2
      const root = pick(rng, [2, 3]);
      const m = randInt(rng, 2, root === 2 ? 4 : 2);
      let n = randInt(rng, 1, root === 2 ? 5 : 4);
      if (n % m === 0) n += 1;
      const base = root ** m,
        x = root ** n;
      return typed(
        calc,
        `log${sub(base)} ${x}`,
        n,
        m,
        tx("howBase", {
          base,
          x,
          root,
          m,
          n,
          nm: frac(n, m) === `${n}/${m}` ? `${n}/${m}` : `${n}/${m} = ${frac(n, m)}`,
        }),
        kind,
      );
    }
    case "trigQ1":
      return trigQuestion(rng, Q1, false, kind);
    case "trigDeg":
      return trigQuestion(rng, ALL, false, kind);
    case "trigRadQ1":
      return trigQuestion(rng, [...Q1, 180, 270], true, kind);
    case "trigRad":
      return trigQuestion(rng, ALL, true, kind);
    case "solve": {
      const form = pick(rng, ["exp", "exp", "log", "shift"] as const);
      const b = pick(rng, [2, 3, 10]);
      if (form === "exp") {
        const k = randInt(rng, b === 10 ? -3 : -2, maxPow(b) - 1);
        const rhs = k < 0 ? (b === 10 ? num(10 ** k) : `1/${b ** -k}`) : String(b ** k);
        return typed(
          tx("findX"),
          `${b}${sup("x")} = ${rhs}`,
          k,
          1,
          tx("howSolveExp", { b, rhs, log: logName(b), k: num(k) }),
          kind,
        );
      }
      if (form === "log") {
        const k = randInt(rng, b === 10 ? -2 : 0, b === 2 ? 6 : 3);
        const x = b ** k;
        return {
          prompt: tx("findX"),
          big: `${logName(b)} x = ${num(k)}`,
          answers: [String(Math.round(x * 1000) / 1000), ...(k < 0 ? [`1/${b ** -k}`] : [])],
          show: num(x),
          how: tx("howSolveLog", { log: logName(b), b, k: num(k), x: num(x) }),
          numeric: true,
          tag: kind,
        };
      }
      const k = randInt(rng, 2, b === 2 ? 6 : 3);
      const s = randInt(rng, 1, k - 1);
      return typed(
        tx("findX"),
        `${b}${sup(`x+${s}`)} = ${b ** k}`,
        k - s,
        1,
        tx("howSolveShift", { b, s, k, x: k - s, n: b ** k }),
        kind,
      );
    }
    case "inverse": {
      const fn = pick(rng, ["arcsin", "arccos", "arctan"] as const);
      // Principal values: arcsin and arctan −90…90, arccos 0…180.
      const degs =
        fn === "arccos"
          ? [0, 30, 45, 60, 90, 120, 135, 150, 180]
          : fn === "arcsin"
            ? [-90, -60, -45, -30, 0, 30, 45, 60, 90]
            : [-60, -45, -30, 0, 30, 45, 60];
      const d = pick(rng, degs);
      const base = fn === "arcsin" ? "sin" : fn === "arccos" ? "cos" : "tan";
      const v = exact(base, (d + 360) % 360);
      const right = rad(d);
      const wrong = shuffle(rng, degs.filter((x) => x !== d).map(rad));
      // The usual slip: the matching angle of the other function.
      const slip = rad(fn === "arcsin" ? 90 - d : fn === "arccos" ? 90 - d : -d);
      return choice(
        rng,
        {
          prompt: tx("calc"),
          big: `${fn}(${v})`,
          how: tx("howInverse", { fn, base, v, a: right, range: tx(`range.${fn}`) }),
          tag: kind,
        },
        right,
        [slip, ...wrong].filter((w) => w !== right),
        4,
        slip === right ? 0 : 1,
      );
    }
    case "degRad": {
      const deg = pick(rng, ALL.filter((d) => d > 0).concat([360]));
      if (rng.next() < 0.5)
        return choice(
          rng,
          { prompt: tx("toRad"), big: `${deg}°`, how: tx("howToRad", { d: deg, r: rad(deg) }), tag: kind },
          rad(deg),
          shuffle(
            rng,
            ALL.filter((d) => d > 0 && d !== deg),
          ).map(rad),
        );
      return {
        prompt: tx("toDeg"),
        big: rad(deg),
        answers: [String(deg)],
        show: `${deg}°`,
        how: tx("howToDeg", { r: rad(deg), d: deg }),
        numeric: true,
        tag: kind,
      };
    }
    case "pythag": {
      const [a, b, c] = pick(rng, [
        [3, 4, 5],
        [5, 12, 13],
        [8, 15, 17],
        [7, 24, 25],
      ] as const);
      const ask = pick(rng, ["cos", "tan"] as const);
      const right = ask === "cos" ? `${b}/${c}` : `${a}/${b}`;
      return choice(
        rng,
        {
          prompt: tx("pythag", { f: ask }),
          big: `sin x = ${a}/${c}`,
          how: tx("howPythag", { a, b, c, v: right }),
          tag: kind,
        },
        right,
        [`${a}/${b}`, `${b}/${c}`, `${c}/${b}`, `${b}/${a}`, `${c}/${a}`].filter((w) => w !== right),
      );
    }
    case "lgApprox": {
      // lg 2 ≈ 0.301, lg 3 ≈ 0.477: lg 20, lg 6, lg 5, lg 0.2 …
      const L2 = 0.301,
        L3 = 0.477;
      const forms: [string, number, string][] = [
        ["20", L2 + 1, "lg 2 + lg 10"],
        ["200", L2 + 2, "lg 2 + lg 100"],
        ["4", 2 * L2, "2 · lg 2"],
        ["8", 3 * L2, "3 · lg 2"],
        ["5", 1 - L2, "lg 10 − lg 2"],
        ["6", L2 + L3, "lg 2 + lg 3"],
        ["9", 2 * L3, "2 · lg 3"],
        ["12", 2 * L2 + L3, "2 · lg 2 + lg 3"],
        ["0.2", L2 - 1, "lg 2 − lg 10"],
        ["30", L3 + 1, "lg 3 + lg 10"],
      ];
      const [x, v, rule] = pick(rng, forms);
      const r = Math.round(v * 1000) / 1000;
      return {
        prompt: tx("approx"),
        big: `lg ${num(Number(x))}`,
        answers: [String(r)],
        show: num(r),
        how: tx("howApprox", { x: num(Number(x)), rule, v: num(r) }),
        numeric: true,
        tag: kind,
      };
    }
  }
}

export const ADVMATH: QuizSpec = {
  id: "advmath",
  count: COUNT,
  clearAt: CLEAR_AT,
  timeMs: (d) => LEVELS[d]!.ms,
  make: (d, rng) => {
    const kinds = LEVELS[d]!.kinds;
    const qs = distinct(COUNT, (k) => question(k < kinds.length ? kinds[k]! : pick(rng, kinds), rng));
    return shuffle(rng, qs);
  },
};
