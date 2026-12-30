// A small Python for Griblo's Greed, level 5 (DECISIONS.md 113). Enough to
// write the same programs as the blocks, in real Python syntax:
//
//   def zap():                 # a spell (function), no parameters
//       move("up")
//   for i in range(3):         # repeat
//       zap()
//   while free("right"):       # free(dir) / not free(dir)
//       move("right")
//   if not free("up"):         # if / elif / else
//       move("left")
//
// `griblo.move(...)` and `griblo.free(...)` work too, as in Griblo's Greed.
// Errors name the line and say what was expected, in the player's language
// (keys under games.griblo.py.*).

import type { Block, Cond, Dir, Program } from "./logic";

export interface PyError {
  line: number;
  key: string;
  params?: Record<string, string | number>;
}

const DIR_RE = /^["'](up|down|left|right)["']$/;
const NAME = "[A-Za-z_][A-Za-z0-9_]*";

interface Line {
  n: number;
  indent: number;
  text: string;
}

class Fail {
  constructor(public err: PyError) {}
}

const fail = (line: number, key: string, params?: Record<string, string | number>): never => {
  throw new Fail({ line, key, params });
};

function parseDir(arg: string, line: number): Dir {
  const m = DIR_RE.exec(arg.trim());
  if (!m) fail(line, "badDir", { got: arg.trim() || "()" });
  return m![1] as Dir;
}

function parseCond(src: string, line: number): Cond {
  let s = src.trim();
  let not = false;
  if (s.startsWith("not ")) {
    not = true;
    s = s.slice(4).trim();
  }
  const m = new RegExp(`^(?:griblo\\.)?(free|wall)\\s*\\((.*)\\)$`).exec(s);
  if (!m) return fail(line, "badCond", { got: src.trim() });
  const dir = parseDir(m[2]!, line);
  // wall(dir) is "not free(dir)".
  return { dir, not: m[1] === "wall" ? !not : not };
}

export function parsePython(text: string): { program: Program } | { error: PyError } {
  const lines: Line[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const noComment = raw.replace(/#.*$/, "");
    if (!noComment.trim()) return;
    // Tabs count as 4 spaces.
    const expanded = noComment.replace(/\t/g, "    ");
    const indent = expanded.length - expanded.trimStart().length;
    lines.push({ n: i + 1, indent, text: expanded.trim() });
  });
  const spells: Record<string, Block[]> = {};
  const calls: { name: string; line: number }[] = [];
  let pos = 0;

  /** Statements at exactly `indent`, until a line with less. */
  const block = (indent: number, inDef: boolean): Block[] => {
    const out: Block[] = [];
    while (pos < lines.length) {
      const l = lines[pos]!;
      if (l.indent < indent) break;
      if (l.indent > indent) fail(l.n, "indent");
      out.push(...statement(l, inDef));
    }
    return out;
  };

  /** The indented body after a line ending in ":". */
  const body = (head: Line, inDef: boolean): Block[] => {
    pos++;
    const next = lines[pos];
    if (!next || next.indent <= head.indent) return fail(head.n, "noBody");
    return block(next.indent, inDef);
  };

  const statement = (l: Line, inDef: boolean): Block[] => {
    const t = l.text;
    let m: RegExpExecArray | null;
    if (t === "pass") {
      pos++;
      return [];
    }
    if ((m = new RegExp(`^def\\s+(${NAME})\\s*\\(\\s*\\)\\s*:$`).exec(t))) {
      if (inDef || l.indent > 0) fail(l.n, "defTop");
      const name = m[1]!;
      if (["move", "free", "wall", "range", "print"].includes(name)) fail(l.n, "reserved", { name });
      spells[name] = body(l, true);
      return [];
    }
    if ((m = new RegExp(`^for\\s+${NAME}\\s+in\\s+range\\s*\\(\\s*(\\d+)\\s*\\)\\s*:$`).exec(t))) {
      const n = Number(m[1]);
      if (n > 100) fail(l.n, "tooMany");
      return [{ k: "repeat", n, body: body(l, inDef), line: l.n }];
    }
    if ((m = /^while\s+(.+):$/.exec(t))) {
      const cond = parseCond(m[1]!, l.n);
      return [{ k: "while", cond, body: body(l, inDef), line: l.n }];
    }
    if ((m = /^if\s+(.+):$/.exec(t))) return [ifChain(l, m[1]!, inDef)];
    if (/^(elif|else)\b/.test(t)) fail(l.n, "elseAlone");
    if ((m = /^(?:griblo\.)?move\s*\((.*)\)$/.exec(t))) {
      pos++;
      return [{ k: "move", dir: parseDir(m[1]!, l.n), line: l.n }];
    }
    if ((m = new RegExp(`^(${NAME})\\s*\\(\\s*\\)$`).exec(t))) {
      pos++;
      calls.push({ name: m[1]!, line: l.n });
      return [{ k: "call", name: m[1]!, line: l.n }];
    }
    if (/^(for|while|if|def)\b/.test(t) && !t.endsWith(":")) fail(l.n, "colon");
    return fail(l.n, "unknown", { got: t.length > 30 ? t.slice(0, 30) + "…" : t });
  };

  const ifChain = (l: Line, condSrc: string, inDef: boolean): Block => {
    const cond = parseCond(condSrc, l.n);
    const yes = body(l, inDef);
    let no: Block[] = [];
    const next = lines[pos];
    if (next && next.indent === l.indent) {
      let m: RegExpExecArray | null;
      if ((m = /^elif\s+(.+):$/.exec(next.text))) no = [ifChain(next, m[1]!, inDef)];
      else if (/^else\s*:$/.test(next.text)) no = body(next, inDef);
    }
    return { k: "if", cond, body: yes, orElse: no, line: l.n };
  };

  try {
    const main = block(0, false);
    for (const c of calls) if (!spells[c.name]) fail(c.line, "noSpell", { name: c.name });
    return { program: { main, spells } };
  } catch (e) {
    if (e instanceof Fail) return { error: e.err };
    throw e;
  }
}
