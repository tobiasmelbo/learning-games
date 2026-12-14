// Typing test (DESIGN.md §8.4). Pure: building texts and scoring.

import type { DropTable } from "../../catalog/schema";
import { shuffle, type Rng } from "../../loot/rng";
import type { SkillStat } from "../../storage/schema";
import { wordPools, type Topic } from "../../content/knowledge";

export const ROUND_MS = 30_000;
export const MULTIPLIER: Record<number, number> = { 1: 0.8, 2: 1.0, 3: 1.2, 4: 1.4 };
export const CLEAR_ACCURACY = 0.9;

const weakLetters = (stats: Record<string, SkillStat>): Set<string> =>
  new Set(
    Object.entries(stats)
      .filter(([k, s]) => k.length === 1 && s.seen >= 10 && s.wrong / s.seen > 0.08)
      .sort((a, b) => b[1].wrong / b[1].seen - a[1].wrong / a[1].seen)
      .slice(0, 4)
      .map(([k]) => k),
  );

/** The text to type. Easy/Medium lean slightly toward words with weak letters. */
export function buildText(d: number, rng: Rng, topics: Topic[], stats: Record<string, SkillStat> = {}): string {
  if (d <= 2) {
    const pools = wordPools(topics);
    const pool = d === 1 ? pools.short : pools.all;
    const weak = weakLetters(stats);
    const weighted = pool.flatMap((w) => ([...w].some((c) => weak.has(c)) ? [w, w] : [w]));
    const out: string[] = [];
    while (out.length < 70) {
      const w = weighted[Math.floor(rng.next() * weighted.length)]!;
      if (w !== out.at(-1)) out.push(w);
    }
    return out.join(" ");
  }
  const paragraphs = shuffle(rng, topics.flatMap((t) => t.paragraphs.map((p) => p.text)));
  if (d === 4) return paragraphs[0]!; // race: one passage, as written
  return paragraphs.slice(0, 4).join(" ");
}

export interface TypingStats {
  wpm: number;
  rawWpm: number;
  accuracy: number;
  correctChars: number;
}

/**
 * WPM counts characters of fully correct words, with their following space,
 * divided by 5, per minute (§8.4). Accuracy is right keystrokes / all keystrokes.
 */
export function score(text: string, typed: string, keystrokes: number, wrongKeystrokes: number, elapsedMs: number): TypingStats {
  let correct = 0;
  let start = 0;
  while (start < typed.length) {
    let end = text.indexOf(" ", start);
    if (end < 0) end = text.length;
    const word = text.slice(start, end);
    const done = typed.length >= end; // typed the whole word
    if (done && typed.slice(start, end) === word) correct += word.length + (end < text.length && typed[end] === " " ? 1 : 0);
    start = end + 1;
  }
  const minutes = Math.max(elapsedMs, 1000) / 60_000;
  return {
    wpm: correct / 5 / minutes,
    rawWpm: typed.length / 5 / minutes,
    accuracy: keystrokes ? (keystrokes - wrongKeystrokes) / keystrokes : 0,
    correctChars: correct,
  };
}

export const points = (wpm: number, d: number): number => Math.round(wpm * (MULTIPLIER[d] ?? 1));

/** The highest tier whose minScore the score reaches (§7.2). */
export function tierFor(table: DropTable, pts: number): string {
  let best = table.tiers[0]!.id;
  for (const t of table.tiers) if ((t.minScore ?? 0) <= pts) best = t.id;
  return best;
}
