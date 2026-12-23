// Daily puzzle and goals (DESIGN.md §8.6). Pure, tested.
//
// The word of the day comes from the knowledge base keywords marked
// `daily: true`: single words of 4–8 letters. The same for everyone: the
// local date picks it from a per-year shuffle of the list, so every word comes
// up once before any repeats.

import type { Topic } from "../../content/knowledge";
import { mulberry32, shuffle } from "../../loot/rng";
import type { GameId } from "../../storage/schema";

export const GUESSES = 6;
export const MIN_LEN = 4;
export const MAX_LEN = 8;

export interface DailyWord {
  /** Lowercase answer. */
  word: string;
  /** As written in the knowledge base (e.g. "Oslo"). */
  display: string;
  topicId: string;
  subject: string;
  explanation: string;
  paragraph: string;
}

/** Usable daily words, in a stable order. */
export function dailyWords(topics: Topic[]): DailyWord[] {
  const out: DailyWord[] = [];
  for (const t of [...topics].sort((a, b) => a.id.localeCompare(b.id)))
    for (const k of t.keywords) {
      if (!k.daily) continue;
      const word = k.word.toLocaleLowerCase();
      if (!/^\p{L}+$/u.test(word) || word.length < MIN_LEN || word.length > MAX_LEN) continue;
      const paragraph = t.paragraphs.find((p) => p.id === k.paragraph)?.text ?? "";
      out.push({
        word,
        display: k.word,
        topicId: t.id,
        subject: t.subject,
        explanation: k.explanation,
        paragraph,
      });
    }
  return out;
}

/** Local calendar date as YYYY-MM-DD. */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 0-based day of the year for a YYYY-MM-DD date. */
function dayOfYear(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5);
}

/** The word for a date. Every word comes up once before any repeats within a year. */
export function wordForDate<T>(words: readonly T[], date: string): T | null {
  if (!words.length) return null;
  const year = Number(date.slice(0, 4));
  const day = dayOfYear(date);
  const round = Math.floor(day / words.length);
  // A new shuffle per round through the list, so the order differs each time.
  return shuffle(mulberry32(year * 1000 + round), words)[day % words.length]!;
}

export type Mark = "hit" | "near" | "miss";

/** Marks each letter of a guess: right place, wrong place, or not in the word (repeats counted). */
export function scoreGuess(guess: string, answer: string): Mark[] {
  const g = [...guess],
    a = [...answer];
  const marks: Mark[] = g.map(() => "miss");
  const left = new Map<string, number>();
  g.forEach((c, i) => {
    if (c === a[i]) marks[i] = "hit";
    else left.set(a[i]!, (left.get(a[i]!) ?? 0) + 1);
  });
  g.forEach((c, i) => {
    if (marks[i] === "hit") return;
    const n = left.get(c) ?? 0;
    if (n > 0) {
      marks[i] = "near";
      left.set(c, n - 1);
    }
  });
  return marks;
}

const RANK: Record<Mark, number> = { miss: 0, near: 1, hit: 2 };

/** Best known state of each letter over all guesses (for the keyboard). */
export function letterStates(guesses: string[], answer: string): Map<string, Mark> {
  const out = new Map<string, Mark>();
  for (const g of guesses)
    scoreGuess(g, answer).forEach((m, i) => {
      const c = [...g][i]!;
      const prev = out.get(c);
      if (!prev || RANK[m] > RANK[prev]) out.set(c, m);
    });
  return out;
}

/** Shareable result grid (emoji squares), no letters. */
export function shareGrid(guesses: string[], answer: string, title: string): string {
  const sq: Record<Mark, string> = { hit: "🟩", near: "🟨", miss: "⬜" };
  const solved = guesses.at(-1) === answer;
  const rows = guesses.map((g) =>
    scoreGuess(g, answer)
      .map((m) => sq[m])
      .join(""),
  );
  return `${title} ${solved ? guesses.length : "X"}/${GUESSES}\n${rows.join("\n")}`;
}

// --- daily goals ---

export type Goal =
  | { id: string; kind: "clear"; game: GameId; target: number }
  | { id: string; kind: "wpm"; target: number }
  | { id: string; kind: "perfect"; game: "elements" }
  | { id: string; kind: "any"; target: number };

/** 3 goals for a date, from the date alone (the same for everyone). */
export function goalsForDate(date: string): Goal[] {
  const rng = mulberry32(Number(date.replaceAll("-", "")));
  const games: GameId[] = ["maths", "elements", "typing", "target"];
  const pool: Goal[] = [
    ...games.map((game) => ({ id: `clear:${game}:2`, kind: "clear" as const, game, target: 2 })),
    ...games.map((game) => ({ id: `clear:${game}:3`, kind: "clear" as const, game, target: 3 })),
    { id: "wpm:25", kind: "wpm", target: 25 },
    { id: "wpm:40", kind: "wpm", target: 40 },
    { id: "perfect:elements", kind: "perfect", game: "elements" },
    { id: "any:5", kind: "any", target: 5 },
  ];
  const out: Goal[] = [];
  const usedGames = new Set<string>();
  while (out.length < 3) {
    const g = pool[Math.floor(rng.next() * pool.length)]!;
    if (out.some((o) => o.id === g.id)) continue;
    // Spread goals across games: at most one "clear" goal per game.
    const game = g.kind === "clear" ? g.game : null;
    if (game && usedGames.has(game)) continue;
    if (game) usedGames.add(game);
    out.push(g);
  }
  return out;
}

export function goalById(date: string, id: string): Goal | undefined {
  return goalsForDate(date).find((g) => g.id === id);
}

/** How far a finished round moves a goal (0 if it doesn't count). */
export function goalStep(
  goal: Goal,
  round: { game: GameId; cleared: boolean; accuracy: number; wpm?: number },
): { add: number } | { set: number } {
  if (!round.cleared) return { add: 0 };
  switch (goal.kind) {
    case "clear":
      return { add: round.game === goal.game ? 1 : 0 };
    case "any":
      return { add: 1 };
    case "wpm":
      // Progress is the best speed reached today.
      return round.game === "typing" && round.wpm !== undefined ? { set: Math.floor(round.wpm) } : { add: 0 };
    case "perfect":
      return { add: round.game === "elements" && round.accuracy >= 1 ? 1 : 0 };
  }
}

export const goalTarget = (g: Goal): number => (g.kind === "perfect" ? 1 : g.target);
