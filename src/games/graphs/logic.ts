import { formatNumber, t } from "../../i18n";
import { pick, randInt, shuffle, type Rng } from "../../loot/rng";
import { choice, distinct, type GraphPicture, type QuizQuestion, type QuizSpec } from "../shared/quiz";

/**
 * Graph detective (DECISIONS.md 143): read a function off its graph. Level 1
 * lines (slope, where they cross the axes, the rule), 2 parabolas (zeros,
 * vertex, symmetry line, where f is negative), 3 cubics (top and bottom
 * points, where f falls, the sign of f′, how many zeros), 4 exponential
 * functions and hyperbolas (start value, growth factor, asymptotes), 5 the
 * derivative (tangents, average rate of change, f′ of a parabola) mixed with
 * the rest. Every answer can be read exactly from grid points.
 */
type Kind =
  | "slope"
  | "intercept"
  | "zero"
  | "rule"
  | "lineValue"
  | "zeros"
  | "extreme"
  | "axis"
  | "ruleQ"
  | "negative"
  | "quadValue"
  | "maxPoint"
  | "minPoint"
  | "decreasing"
  | "slopeSign"
  | "zeroCount"
  | "cubicValue"
  | "start"
  | "factor"
  | "asymptote"
  | "ruleExp"
  | "vertical"
  | "horizontal"
  | "ruleRat"
  | "tangent"
  | "average"
  | "derivRule";

export const LEVELS: Record<number, { kinds: Kind[]; ms: number }> = {
  1: { kinds: ["slope", "slope", "intercept", "rule", "rule", "zero", "lineValue"], ms: 180_000 },
  2: { kinds: ["zeros", "extreme", "axis", "ruleQ", "negative", "quadValue"], ms: 210_000 },
  3: { kinds: ["maxPoint", "minPoint", "decreasing", "slopeSign", "zeroCount", "cubicValue"], ms: 240_000 },
  4: { kinds: ["start", "factor", "asymptote", "ruleExp", "vertical", "horizontal", "ruleRat"], ms: 240_000 },
  5: {
    kinds: ["tangent", "tangent", "average", "derivRule", "decreasing", "ruleQ", "vertical", "factor"],
    ms: 270_000,
  },
};

export const COUNT = 10;
export const CLEAR_AT = 8;

const tx = (k: string, p?: Record<string, string | number>) => t(`games.graphs.${k}`, p);
/** A number as shown (the language's decimal comma, a true minus sign). */
export const num = (x: number): string => formatNumber(x).replace(/^-/, "−");
const pt = (x: number, y: number) => `(${num(x)}, ${num(y)})`;
const ans = (x: number) => String(Math.round(x * 1e9) / 1e9);

/** `ax + b` written out: "2x − 3", "−x", "x + 1", "4". */
export function lin(a: number, b: number): string {
  const ax = a === 0 ? "" : a === 1 ? "x" : a === -1 ? "−x" : `${num(a)}x`;
  if (!ax) return num(b);
  return b === 0 ? ax : `${ax} ${b > 0 ? "+" : "−"} ${num(Math.abs(b))}`;
}
/** `(x − r)`, or plain `x` when r is 0. */
const fac = (r: number) => (r === 0 ? "x" : `(x ${r > 0 ? "−" : "+"} ${num(Math.abs(r))})`);
const plus = (c: number) => (c === 0 ? "" : ` ${c > 0 ? "+" : "−"} ${num(Math.abs(c))}`);
const lead = (a: number) => (a < 0 ? "−" : "");
/** a(x − r1)(x − r2), with x first if a root is 0. */
const factored = (a: number, r1: number, r2: number) => {
  const [p, q] = r1 === 0 ? [r1, r2] : r2 === 0 ? [r2, r1] : [r1, r2];
  return `${lead(a)}${fac(p)}${fac(q)}`;
};
/** a(x − h)² + k */
const vertexForm = (a: number, h: number, k: number) => `${lead(a)}${h === 0 ? "x" : fac(h)}²${plus(k)}`;
const fx = (rule: string) => `f(x) = ${rule}`;
const between = (a: number, b: number) => `${num(a)} < x < ${num(b)}`;
const outside = (a: number, b: number) => tx("outside", { a: num(a), b: num(b) });

/** The curve of f in the window, as polylines broken where it leaves the window or jumps. */
export function sample(
  f: (x: number) => number,
  w: Pick<GraphPicture, "x" | "y">,
  n = 240,
): [number, number][][] {
  const [x0, x1] = w.x,
    [y0, y1] = w.y;
  const band = y1 - y0;
  const pieces: [number, number][][] = [];
  let cur: [number, number][] = [];
  let prev: number | null = null;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const y = f(x);
    const inBand = Number.isFinite(y) && y > y0 - band && y < y1 + band;
    if (!inBand || (prev !== null && Math.abs(y - prev) > band)) {
      if (cur.length > 1) pieces.push(cur);
      cur = [];
      prev = null;
      if (!inBand) continue;
    }
    cur.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    prev = y;
  }
  if (cur.length > 1) pieces.push(cur);
  return pieces;
}

const STD = {
  x: [-6, 6] as [number, number],
  y: [-6, 6] as [number, number],
  step: [1, 1] as [number, number],
};
const picture = (
  f: (x: number) => number,
  w = STD,
  extra: Partial<Pick<GraphPicture, "points">> & { second?: (x: number) => number } = {},
): GraphPicture => ({
  ...w,
  curves: [
    { pieces: sample(f, w), tone: "main" },
    ...(extra.second ? [{ pieces: sample(extra.second, w), tone: "second" as const }] : []),
  ],
  points: extra.points,
});
const inWin = (y: number, lim = 6) => Math.abs(y) <= lim - 0.5;

/** Integer x in the window where f is a whole number on screen, but not `not`. */
function readable(rng: Rng, f: (x: number) => number, not: number[] = []): number | null {
  const xs = shuffle(
    rng,
    Array.from({ length: 11 }, (_, i) => i - 5).filter((x) => !not.includes(x)),
  );
  return xs.find((x) => Number.isInteger(Math.round(f(x) * 1e9) / 1e9) && inWin(f(x), 5.5)) ?? null;
}

type Make = (rng: Rng) => QuizQuestion | null;

// ——— Level 1: lines ———
const SLOPES = [-3, -2, -1, -0.5, 0.5, 1, 2, 3];
const line = (rng: Rng) => {
  const a = pick(rng, SLOPES);
  const b = randInt(rng, -4, 4);
  const f = (x: number) => a * x + b;
  return { a, b, f, g: picture(f), key: `${a},${b}` };
};

const slope: Make = (rng) => {
  const { a, b, f, g, key } = line(rng);
  const x2 = inWin(f(2)) ? 2 : -2;
  return {
    prompt: tx("slope"),
    graph: g,
    recap: `${fx(lin(a, b))}: ${tx("slope")}`,
    answers: [ans(a)],
    show: num(a),
    how: tx("howSlope", { p: pt(0, b), q: pt(x2, f(x2)), dy: num(f(x2) - b), dx: num(x2), a: num(a) }),
    numeric: true,
    tag: "slope",
    key,
  };
};

const intercept: Make = (rng) => {
  const { a, b, g, key } = line(rng);
  return {
    prompt: tx("intercept"),
    graph: g,
    recap: `${fx(lin(a, b))}: ${tx("intercept")}`,
    answers: [ans(b)],
    show: num(b),
    how: tx("howIntercept", { p: pt(0, b), b: num(b) }),
    numeric: true,
    tag: "intercept",
    key,
  };
};

const zero: Make = (rng) => {
  const { a, b, g, key } = line(rng);
  const z = -b / a;
  if (!Number.isInteger(z) || !inWin(z)) return null;
  return {
    prompt: tx("zero"),
    graph: g,
    recap: `${fx(lin(a, b))}: ${tx("zero")}`,
    answers: [ans(z)],
    show: num(z),
    how: tx("howZero", { p: pt(z, 0), z: num(z), rule: lin(a, b) }),
    numeric: true,
    tag: "zero",
    key,
  };
};

const rule: Make = (rng) => {
  const { a, b, g, key } = line(rng);
  if (b === 0) return null;
  const right = fx(lin(a, b));
  const wrong = [lin(-a, b), lin(a, -b), lin(b, a), lin(a, b + 1), lin(a, b - 1), lin(-a, -b)].map(fx);
  return choice(
    rng,
    {
      prompt: tx("rule"),
      graph: g,
      how: tx("howRule", { b: num(b), a: num(a), rule: lin(a, b) }),
      tag: "rule",
      key,
    },
    right,
    wrong,
  );
};

const value = (
  tag: string,
  f: (x: number) => number,
  g: GraphPicture,
  rule: string,
  key: string,
  rng: Rng,
) => {
  const x = readable(rng, f, [0]);
  if (x === null) return null;
  return {
    prompt: tx("value", { x: num(x) }),
    graph: g,
    recap: `${fx(rule)}: ${tx("value", { x: num(x) })}`,
    answers: [ans(f(x))],
    show: num(f(x)),
    how: tx("howValue", { x: num(x), y: num(f(x)), p: pt(x, f(x)) }),
    numeric: true,
    tag,
    key: `${key}@${x}`,
  } satisfies QuizQuestion;
};

const lineValue: Make = (rng) => {
  const { a, b, f, g, key } = line(rng);
  return value("lineValue", f, g, lin(a, b), key, rng);
};

// ——— Level 2: parabolas ———
/** a(x − r1)(x − r2) with whole zeros 2 or 4 apart (so the vertex is on the grid), or a(x − h)² + k. */
const parabola = (rng: Rng, withZeros: boolean) => {
  const a = pick(rng, [1, -1]);
  if (withZeros) {
    const gap = pick(rng, [2, 4]);
    const r1 = randInt(rng, -4, 4 - gap);
    const r2 = r1 + gap;
    const h = (r1 + r2) / 2,
      k = -a * (gap / 2) ** 2;
    const f = (x: number) => a * (x - r1) * (x - r2);
    return { a, h, k, r1, r2, f, rule: factored(a, r1, r2), g: picture(f), key: `z${a},${r1},${r2}` };
  }
  const h = randInt(rng, -3, 3),
    k = randInt(rng, -4, 4);
  const f = (x: number) => a * (x - h) ** 2 + k;
  return { a, h, k, r1: NaN, r2: NaN, f, rule: vertexForm(a, h, k), g: picture(f), key: `v${a},${h},${k}` };
};

const zeros: Make = (rng) => {
  const { r1, r2, h, g, rule, key } = parabola(rng, true);
  const say = (p: number, q: number) => tx("zerosOf", { a: num(p), b: num(q) });
  const wrong = [say(-r2, -r1), say(r1 - 1, r2 + 1), say(r1 + 1, r2 - 1), tx("zeroOne", { a: num(h) })];
  return choice(
    rng,
    {
      prompt: tx("zeros"),
      graph: g,
      recap: `${fx(rule)}: ${tx("zeros")}`,
      how: tx("howZeros", { a: num(r1), b: num(r2) }),
      tag: "zeros",
      key,
    },
    say(r1, r2),
    wrong.filter((w) => w !== say(r1, r2)),
  );
};

const extreme: Make = (rng) => {
  const { a, h, k, g, rule, key } = parabola(rng, rng.next() < 0.5);
  const q = a > 0 ? tx("minValue") : tx("maxValue");
  return {
    prompt: q,
    graph: g,
    recap: `${fx(rule)}: ${q}`,
    answers: [ans(k)],
    show: num(k),
    how: tx(a > 0 ? "howMin" : "howMax", { p: pt(h, k), k: num(k) }),
    numeric: true,
    tag: "extreme",
    key,
  };
};

const axis: Make = (rng) => {
  const { h, k, g, rule, key } = parabola(rng, rng.next() < 0.5);
  return {
    prompt: tx("axis"),
    graph: g,
    recap: `${fx(rule)}: ${tx("axis")}`,
    answers: [ans(h)],
    show: num(h),
    how: tx("howAxis", { p: pt(h, k), h: num(h) }),
    numeric: true,
    tag: "axis",
    key,
  };
};

const ruleQ: Make = (rng) => {
  const zeroed = rng.next() < 0.5;
  const { a, h, k, r1, r2, g, rule, key } = parabola(rng, zeroed);
  let wrong: string[];
  if (zeroed) {
    if (r1 === 0 || r2 === 0 || r1 === -r2) return null;
    wrong = [factored(a, -r1, -r2), factored(-a, r1, r2), factored(a, r1, -r2), factored(a, -r1, r2)];
  } else {
    if (h === 0 || k === 0) return null;
    wrong = [vertexForm(a, -h, k), vertexForm(a, h, -k), vertexForm(-a, h, k), vertexForm(a, -h, -k)];
  }
  return choice(
    rng,
    {
      prompt: tx("rule"),
      graph: g,
      how: zeroed
        ? tx("howRuleZeros", {
            a: num(r1),
            b: num(r2),
            fa: fac(r1),
            fb: fac(r2),
            rule: fx(rule),
            sign: tx(a > 0 ? "opensUp" : "opensDown"),
          })
        : tx("howRuleVertex", { p: pt(h, k), rule: fx(rule), sign: tx(a > 0 ? "opensUp" : "opensDown") }),
      tag: "ruleQ",
      key,
    },
    fx(rule),
    wrong.map(fx),
  );
};

const negative: Make = (rng) => {
  const { a, r1, r2, g, rule, key } = parabola(rng, true);
  const inside = between(r1, r2),
    out = outside(r1, r2);
  const right = a > 0 ? inside : out;
  const wrong = [a > 0 ? out : inside, `x < ${num(r1)}`, `x > ${num(r2)}`, between(r1 - 1, r2 + 1)];
  return choice(
    rng,
    {
      prompt: tx("negative"),
      graph: g,
      recap: `${fx(rule)}: ${tx("negative")}`,
      how: tx(a > 0 ? "howNegInside" : "howNegOutside", { a: num(r1), b: num(r2) }),
      tag: "negative",
      key,
    },
    right,
    wrong,
    4,
    1,
  );
};

const quadValue: Make = (rng) => {
  const { f, g, rule, key } = parabola(rng, rng.next() < 0.5);
  return value("quadValue", f, g, rule, key, rng);
};

// ——— Level 3: cubics ———
/**
 * f(x) = s·g(x − h) + v with g(u) = u³ − 3u (top and bottom at u = ∓1, 2 up
 * and down) or g(u) = u³/4 − 3u (at u = ∓2, 4 up and down).
 */
const cubic = (rng: Rng, wide = rng.next() < 0.4) => {
  const s = pick(rng, [1, -1]);
  const m = wide ? 2 : 1,
    e = wide ? 4 : 2;
  const h = randInt(rng, -2, 2);
  const v = wide ? randInt(rng, -1, 1) : randInt(rng, -3, 3);
  const gu = (u: number) => (wide ? u ** 3 / 4 - 3 * u : u ** 3 - 3 * u);
  const f = (x: number) => s * gu(x - h) + v;
  const top = { x: s > 0 ? h - m : h + m, y: v + e };
  const bottom = { x: s > 0 ? h + m : h - m, y: v - e };
  return { s, m, e, h, v, f, top, bottom, wide, g: picture(f), key: `c${s},${m},${h},${v}` };
};

const pointQ =
  (which: "top" | "bottom"): Make =>
  (rng) => {
    const c = cubic(rng);
    const p = c[which],
      o = which === "top" ? c.bottom : c.top;
    const right = pt(p.x, p.y);
    const wrong = [pt(o.x, o.y), pt(p.y, p.x), pt(c.h, c.v), pt(p.x, o.y), pt(o.x, p.y)];
    return choice(
      rng,
      {
        prompt: tx(which === "top" ? "maxPoint" : "minPoint"),
        graph: c.g,
        how: tx(which === "top" ? "howTop" : "howBottom", { p: right }),
        tag: "extremes",
        key: c.key,
      },
      right,
      wrong,
    );
  };

const decreasing: Make = (rng) => {
  const c = cubic(rng);
  const a = c.h - c.m,
    b = c.h + c.m;
  const inside = between(a, b),
    out = outside(a, b);
  const right = c.s > 0 ? inside : out;
  const wrong = [
    c.s > 0 ? out : inside,
    `x < ${num(c.h)}`,
    `x > ${num(c.h)}`,
    `x > ${num(b)}`,
    `x < ${num(a)}`,
  ];
  return choice(
    rng,
    {
      prompt: tx("decreasing"),
      graph: c.g,
      how: tx("howDecreasing", { top: pt(c.top.x, c.top.y), bottom: pt(c.bottom.x, c.bottom.y), ans: right }),
      tag: "decreasing",
      key: c.key,
    },
    right,
    wrong,
    4,
    1,
  );
};

const slopeSign: Make = (rng) => {
  const c = cubic(rng);
  // Between the turning points f′ < 0 when s > 0, f′ > 0 when s < 0: one x there, three outside.
  const sign = c.s > 0 ? "<" : ">";
  const inside = c.h + (c.m === 2 ? pick(rng, [-1, 0, 1]) : 0);
  const outs = shuffle(
    rng,
    [c.h - c.m - 1, c.h - c.m - 2, c.h + c.m + 1, c.h + c.m + 2].filter((x) => Math.abs(x) <= 6),
  );
  const say = (x: number) => `x = ${num(x)}`;
  return choice(
    rng,
    {
      prompt: tx("slopeSign", { sign }),
      graph: c.g,
      how: tx(sign === "<" ? "howFalls" : "howRises", {
        a: num(c.h - c.m),
        b: num(c.h + c.m),
        x: num(inside),
      }),
      tag: "slopeSign",
      key: `${c.key}${sign}`,
    },
    say(inside),
    outs.slice(0, 3).map(say),
  );
};

const zeroCount: Make = (rng) => {
  const c = cubic(rng, false);
  if (Math.abs(c.v) === 2) return null; // touching the axis: two zeros, hard to see
  const n = Math.abs(c.v) < 2 ? 3 : 1;
  return {
    prompt: tx("zeroCount"),
    graph: c.g,
    answers: [String(n)],
    show: String(n),
    how: tx("howZeroCount", { n }),
    numeric: true,
    tag: "zeroCount",
    key: c.key,
  };
};

const cubicValue: Make = (rng) => {
  const c = cubic(rng, false);
  const rule = `${lead(c.s)}(${c.h === 0 ? "x" : fac(c.h)}³ − 3${c.h === 0 ? "x" : fac(c.h)})${plus(c.v)}`;
  return value("cubicValue", c.f, c.g, rule, c.key, rng);
};

// ——— Level 4: exponential functions and hyperbolas ———
const EXPW = {
  x: [-4, 4] as [number, number],
  y: [-2, 10] as [number, number],
  step: [1, 1] as [number, number],
};
const expo = (rng: Rng, plain = false) => {
  const b = pick(rng, [2, 3, 0.5]);
  const a = b < 1 ? pick(rng, [2, 4, 8]) : pick(rng, [1, 2, 3]);
  const c = plain ? 0 : pick(rng, [0, 0, 1, 2, -1]);
  if (a * Math.max(b, 1) + c > 9 || a + c > 9) return null;
  const f = (x: number) => a * b ** x + c;
  const rule = `${a === 1 ? "" : `${num(a)} · `}${num(b)}ˣ${plus(c)}`;
  return { a, b, c, f, rule, g: picture(f, EXPW), key: `e${a},${b},${c}` };
};

const start: Make = (rng) => {
  const e = expo(rng);
  if (!e) return null;
  return {
    prompt: tx("value", { x: num(0) }),
    graph: e.g,
    recap: `${fx(e.rule)}: ${tx("value", { x: num(0) })}`,
    answers: [ans(e.a + e.c)],
    show: num(e.a + e.c),
    how: tx("howStart", { y: num(e.a + e.c), p: pt(0, e.a + e.c) }),
    numeric: true,
    tag: "start",
    key: e.key,
  };
};

const factor: Make = (rng) => {
  const e = expo(rng, true);
  if (!e) return null;
  return {
    prompt: tx("factor"),
    graph: e.g,
    recap: `${fx(e.rule)}: ${tx("factor")}`,
    answers: [ans(e.b)],
    show: num(e.b),
    how: tx("howFactor", { y0: num(e.a), y1: num(e.a * e.b), b: num(e.b) }),
    numeric: true,
    tag: "factor",
    key: e.key,
  };
};

const asymptote: Make = (rng) => {
  const e = expo(rng);
  if (!e) return null;
  const dir = e.b > 1 ? tx("toLeft") : tx("toRight");
  return {
    prompt: tx("asymptote", { dir }),
    graph: e.g,
    recap: `${fx(e.rule)}: ${tx("asymptote", { dir })}`,
    answers: [ans(e.c)],
    show: num(e.c),
    how: tx("howAsymptote", { c: num(e.c), dir }),
    numeric: true,
    tag: "asymptote",
    key: e.key,
  };
};

const ruleExp: Make = (rng) => {
  const e = expo(rng);
  if (!e || e.a === 1 || e.a === e.b) return null;
  const r = (a: number, b: number, c: number) => fx(`${a === 1 ? "" : `${num(a)} · `}${num(b)}ˣ${plus(c)}`);
  const wrong = [
    r(e.b, e.a, e.c),
    r(e.a, e.b === 2 ? 3 : 2, e.c),
    r(e.a, e.b, e.c + 1),
    r(e.a + 1, e.b, e.c),
  ];
  if (e.c !== 0) wrong.push(r(e.a, e.b, -e.c));
  return choice(
    rng,
    {
      prompt: tx("rule"),
      graph: e.g,
      how: tx("howRuleExp", { y0: num(e.a + e.c), c: num(e.c), a: num(e.a), b: num(e.b), rule: fx(e.rule) }),
      tag: "ruleExp",
      key: e.key,
    },
    fx(e.rule),
    wrong,
  );
};

/** f(x) = k/(x − p) + q */
const hyperbola = (rng: Rng) => {
  const k = pick(rng, [1, 2, 3, -1, -2, -3]);
  const p = randInt(rng, -3, 3),
    q = randInt(rng, -3, 3);
  const f = (x: number) => k / (x - p) + q;
  const rule = (k: number, p: number, q: number) => `${num(k)}/${p === 0 ? "x" : fac(p)}${plus(q)}`;
  return { k, p, q, f, rule, g: picture(f), key: `h${k},${p},${q}` };
};

const vertical: Make = (rng) => {
  const h = hyperbola(rng);
  return {
    prompt: tx("vertical"),
    graph: h.g,
    recap: `${fx(h.rule(h.k, h.p, h.q))}: ${tx("vertical")}`,
    answers: [ans(h.p)],
    show: num(h.p),
    how: tx("howVertical", { p: num(h.p) }),
    numeric: true,
    tag: "vertical",
    key: h.key,
  };
};

const horizontal: Make = (rng) => {
  const h = hyperbola(rng);
  return {
    prompt: tx("horizontal"),
    graph: h.g,
    recap: `${fx(h.rule(h.k, h.p, h.q))}: ${tx("horizontal")}`,
    answers: [ans(h.q)],
    show: num(h.q),
    how: tx("howHorizontal", { q: num(h.q) }),
    numeric: true,
    tag: "horizontal",
    key: h.key,
  };
};

const ruleRat: Make = (rng) => {
  const h = hyperbola(rng);
  if (h.p === 0 || h.q === 0) return null;
  const wrong = [
    h.rule(h.k, -h.p, h.q),
    h.rule(h.k, h.p, -h.q),
    h.rule(-h.k, h.p, h.q),
    h.rule(h.k, h.q, h.p),
  ];
  return choice(
    rng,
    {
      prompt: tx("rule"),
      graph: h.g,
      how: tx("howRuleRat", {
        p: num(h.p),
        q: num(h.q),
        up: tx(h.k > 0 ? "rightUp" : "rightDown"),
        rule: fx(h.rule(h.k, h.p, h.q)),
      }),
      tag: "ruleRat",
      key: h.key,
    },
    fx(h.rule(h.k, h.p, h.q)),
    wrong.filter((w) => w !== h.rule(h.k, h.p, h.q)).map(fx),
  );
};

// ——— Level 5: the derivative ———
const tangent: Make = (rng) => {
  const a = pick(rng, [1, -1, 0.5, -0.5]);
  const h = randInt(rng, -2, 2),
    k = randInt(rng, -3, 3);
  const d = Math.abs(a) === 0.5 ? pick(rng, [2, -2]) : pick(rng, [1, -1, 2, -2]);
  const x0 = h + d;
  const f = (x: number) => a * (x - h) ** 2 + k;
  const y0 = f(x0),
    m = 2 * a * d;
  if (!inWin(y0, 5) || !inWin(x0, 5)) return null;
  const g = picture(f, STD, { second: (x) => y0 + m * (x - x0), points: [{ x: x0, y: y0 }] });
  return {
    prompt: tx("tangent", { x: num(x0) }),
    graph: g,
    recap: `${fx(vertexForm(a, h, k))}: ${tx("tangent", { x: num(x0) })}`,
    answers: [ans(m)],
    show: num(m),
    how: tx("howTangent", { p: pt(x0, y0), q: pt(x0 + 1, y0 + m), m: num(m), x: num(x0) }),
    numeric: true,
    tag: "tangent",
    key: `t${a},${h},${k},${x0}`,
  };
};

const average: Make = (rng) => {
  const useCubic = rng.next() < 0.5;
  const c = useCubic ? cubic(rng, false) : null;
  const q = useCubic ? null : parabola(rng, false);
  const f = c ? c.f : q!.f;
  const x1 = randInt(rng, -4, 3);
  const x2 = x1 + pick(rng, [1, 2, 4]);
  if (x2 > 5 || !inWin(f(x1), 6) || !inWin(f(x2), 6)) return null;
  const y1 = f(x1),
    y2 = f(x2);
  const r = (y2 - y1) / (x2 - x1);
  const g = picture(f, STD, {
    points: [
      { x: x1, y: y1, label: "A" },
      { x: x2, y: y2, label: "B" },
    ],
    second: (x) => y1 + r * (x - x1),
  });
  return {
    prompt: tx("average", { a: num(x1), b: num(x2) }),
    graph: g,
    recap: tx("average", { a: num(x1), b: num(x2) }),
    answers: [ans(r)],
    show: num(r),
    how: tx("howAverage", { p: pt(x1, y1), q: pt(x2, y2), dy: num(y2 - y1), dx: num(x2 - x1), r: num(r) }),
    numeric: true,
    tag: "average",
    key: `${c?.key ?? q!.key}:${x1},${x2}`,
  };
};

const derivRule: Make = (rng) => {
  const { a, h, k, g, rule, key } = parabola(rng, false);
  if (h === 0) return null;
  const right = `f′(x) = ${lin(2 * a, -2 * a * h)}`;
  const wrong = [
    lin(2 * a, 2 * a * h),
    lin(a, -a * h),
    lin(2 * a, -2 * a * h + (k || 1)),
    lin(-2 * a, -2 * a * h),
    lin(2 * a, -a * h),
  ].map((w) => `f′(x) = ${w}`);
  return choice(
    rng,
    {
      prompt: tx("derivRule"),
      graph: g,
      recap: `${fx(rule)}: ${tx("derivRule")}`,
      how: tx("howDeriv", { p: pt(h, k), rule: fx(rule), d: right }),
      tag: "derivRule",
      key,
    },
    right,
    wrong.filter((w) => w !== right),
  );
};

const MAKERS: Record<Kind, Make> = {
  slope,
  intercept,
  zero,
  rule,
  lineValue,
  zeros,
  extreme,
  axis,
  ruleQ,
  negative,
  quadValue,
  maxPoint: pointQ("top"),
  minPoint: pointQ("bottom"),
  decreasing,
  slopeSign,
  zeroCount,
  cubicValue,
  start,
  factor,
  asymptote,
  ruleExp,
  vertical,
  horizontal,
  ruleRat,
  tangent,
  average,
  derivRule,
};

/** A question of a kind; tries until the numbers fit the grid. */
export function make(kind: Kind, rng: Rng): QuizQuestion {
  for (let i = 0; i < 200; i++) {
    const q = MAKERS[kind](rng);
    // Keyed by the answer: no question twice with the same answer in a round.
    if (q && (!q.choices || q.choices.length === 4)) return { ...q, key: q.show };
  }
  throw new Error(`graphs: no ${kind} question`);
}

export const GRAPHS: QuizSpec = {
  id: "graphs",
  count: COUNT,
  clearAt: CLEAR_AT,
  timeMs: (d) => LEVELS[d]!.ms,
  make: (d, rng) => {
    const kinds = LEVELS[d]!.kinds;
    const order = shuffle(
      rng,
      Array.from({ length: COUNT }, (_, k) => kinds[k % kinds.length]!),
    );
    return distinct(COUNT, (k) => make(order[k]!, rng));
  },
};
