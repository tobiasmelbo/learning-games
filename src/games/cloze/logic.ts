import type { Topic } from "../../content/knowledge";
import { t } from "../../i18n";
import { pick, shuffle, type Rng } from "../../loot/rng";
import { choice, distinct, type QuizQuestion, type QuizSpec } from "../shared/quiz";

/**
 * Fact gaps (DECISIONS.md 142): a paragraph from the knowledge texts with
 * one of its keywords taken out. Level 1 picks the word among words from
 * other subjects, 2 among words from the same subject, 3 types it with its
 * first letter and length shown, 4 with only its length, and 5 types the
 * word from its explanation alone (first letter shown). The texts are the
 * player's chosen course, or by level: the general texts (1), up to Vg1
 * (2), everything (3–5).
 */

/** The text choices, as the game page lists them. */
export const COURSES = [
  "all",
  "general",
  "naturfag-sf",
  "matematikk-1t",
  "matematikk-r1",
  "fysikk-1",
  "kjemi-1",
  "biologi-1",
] as const;

export const COUNT = 10;
export const CLEAR_AT = 8;
const MS: Record<number, number> = { 1: 240_000, 2: 240_000, 3: 300_000, 4: 300_000, 5: 240_000 };

/** The topics a course choice takes ("all" and unknown ids: every one). */
export function inCourse(topics: Topic[], course: string): Topic[] {
  if (course === "general") return topics.filter((x) => !x.course);
  if (course !== "all") {
    const some = topics.filter((x) => x.course === course);
    if (some.length) return some;
  }
  return topics;
}

/** The topics a level draws from, with no course chosen. */
export function forLevel(topics: Topic[], d: number): Topic[] {
  const max = d === 1 ? 2 : d === 2 ? 3 : 5;
  const some = topics.filter((x) => x.level <= max);
  return some.length >= 4 ? some : topics;
}

/** A keyword in its paragraph, ready to be taken out. */
export interface Gap {
  topic: Topic;
  word: string;
  explanation: string;
  /** The paragraph in pieces around every place the word stands. */
  parts: string[];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Splits `text` around every place `word` stands (any case, also inside a
 * longer word, so it can't be read off), or null if it never starts a word
 * there: then the gap would sit in the middle of a word.
 */
export function cut(text: string, word: string): string[] | null {
  const w = escape(word);
  if (!new RegExp(`(?<!\\p{L})${w}`, "iu").test(text)) return null;
  return text.split(new RegExp(w, "iu"));
}

/** Every keyword of the topics that can be made a gap. */
export function gaps(topics: Topic[]): Gap[] {
  const out: Gap[] = [];
  for (const topic of topics)
    for (const k of topic.keywords) {
      const p = topic.paragraphs.find((x) => x.id === k.paragraph);
      if (!p || k.word.length < 3) continue;
      const parts = cut(p.text, k.word);
      if (parts) out.push({ topic, word: k.word, explanation: k.explanation, parts });
    }
  return out;
}

/** The gap as it's drawn: first letter and a stroke per letter, only strokes, or a plain line. */
export function blankFor(word: string, d: number): string {
  if (d <= 2) return "______";
  return [...word]
    .map((c, i) => (c === " " ? "  " : c === "-" ? "-" : i === 0 && d !== 4 ? c.toLocaleUpperCase() : "_"))
    .join(" ")
    .replace(/ {3,}/g, "   ");
}

/** Where a text is from, for the prompt: the course, or the subject of a general text. */
const whereOf = (topic: Topic): string => {
  const s = topic.course ? t(`courses.${topic.course}`) : t(`daily.subjects.${topic.subject}`);
  return s.charAt(0).toLocaleUpperCase() + s.slice(1);
};

/**
 * Wrong choices for a gap: other keywords (from other subjects at level 1,
 * the same subject first at 2), written like the answer (one word or
 * several), none from the same topic or already in the text.
 */
export function decoys(gap: Gap, all: Gap[], d: number, rng: Rng): string[] {
  const text = gap.parts.join(" ").toLocaleLowerCase();
  const words = (w: string) => w.split(/\s+/).length;
  const ok = (g: Gap) =>
    g.topic.id !== gap.topic.id &&
    g.word.toLocaleLowerCase() !== gap.word.toLocaleLowerCase() &&
    !text.includes(g.word.toLocaleLowerCase()) &&
    words(g.word) > 1 === words(gap.word) > 1;
  const same = all.filter((g) => ok(g) && g.topic.subject === gap.topic.subject);
  const other = all.filter((g) => ok(g) && g.topic.subject !== gap.topic.subject);
  const first = d === 1 ? other : same;
  const rest = d === 1 ? same : other;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of [...shuffle(rng, first), ...shuffle(rng, rest)]) {
    const key = g.word.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(g.word);
    if (out.length === 3) break;
  }
  return out;
}

/** One question from a gap at a level. */
export function question(gap: Gap, all: Gap[], d: number, rng: Rng): QuizQuestion {
  const where = whereOf(gap.topic);
  const key = `${gap.topic.id}|${gap.word}`;
  const how = t("games.cloze.how", { word: gap.word, explanation: gap.explanation });
  const short = (s: string) => (s.length > 70 ? s.slice(0, 67).trimEnd() + "…" : s);
  if (d <= 2) {
    const recap = short(`${gap.parts[0]!.slice(-40).trimStart()}___${gap.parts[1]!.slice(0, 30)}`);
    return choice(
      rng,
      {
        prompt: t("games.cloze.pick", { where }),
        passage: gap.parts,
        blank: blankFor(gap.word, d),
        recap: `…${recap.trim()}…`,
        how,
        tag: `d${d}.${gap.topic.subject}`,
        key,
      },
      gap.word,
      decoys(gap, all, d, rng),
    );
  }
  const answers = [...new Set([gap.word, gap.word.replace(/-/g, ""), gap.word.replace(/-/g, " ")])];
  if (d === 5) {
    const parts = cut(gap.explanation, gap.word) ?? [gap.explanation];
    return {
      prompt: t("games.cloze.which", { where }),
      passage: parts,
      blank: "___",
      big: blankFor(gap.word, 3),
      recap: short(gap.explanation),
      answers,
      show: gap.word,
      how: t("games.cloze.howText", { text: gap.parts.join(gap.word) }),
      tag: `d5.${gap.topic.subject}`,
      key,
    };
  }
  const recap = `…${gap.parts[0]!.slice(-40).trimStart()}___${gap.parts[1]!.slice(0, 30)}…`;
  return {
    prompt: t("games.cloze.type", { where }),
    passage: gap.parts,
    blank: blankFor(gap.word, d),
    recap,
    answers,
    show: gap.word,
    how,
    tag: `d${d}.${gap.topic.subject}`,
    key,
  };
}

/** The spec for a round over these topics and this course choice. */
export function clozeSpec(topics: Topic[], course: string): QuizSpec {
  return {
    id: "cloze",
    count: COUNT,
    clearAt: CLEAR_AT,
    timeMs: (d) => MS[d] ?? 240_000,
    make: (d, rng) => {
      const chosen = inCourse(topics, course);
      const pool = gaps(course === "all" ? forLevel(chosen, d) : chosen);
      const all = gaps(topics);
      // One gap per topic while there are topics enough, so a round goes round the texts.
      const used = new Set<string>();
      return distinct(COUNT, () => {
        const fresh = pool.filter((g) => !used.has(g.topic.id));
        const g = pick(rng, fresh.length ? fresh : pool);
        used.add(g.topic.id);
        return question(g, all, d, rng);
      });
    },
  };
}
