// Knowledge base (DESIGN.md §12.3): short school texts per topic and language.

import { z } from "zod";

export const TopicSchema = z.object({
  id: z.string(),
  subject: z.string(),
  /** The upper-secondary course a text is written for (LK20), e.g. "fysikk-1"; none for the general texts. */
  course: z.string().optional(),
  title: z.string(),
  level: z.number().int().min(1).max(5),
  source: z.string(),
  licence: z.string(),
  reviewed: z.boolean(),
  paragraphs: z.array(z.object({ id: z.string(), text: z.string().min(40).max(320) })).min(1),
  keywords: z.array(
    z.object({
      word: z.string(),
      explanation: z.string(),
      paragraph: z.string(),
      daily: z.boolean().optional(),
    }),
  ),
});
export type Topic = z.infer<typeof TopicSchema>;

const files = import.meta.glob<{ default: unknown }>("../../content/*/knowledge/*.json");

/** All topics in a language, falling back to English if there are none (§12.2). */
export async function loadTopics(locale: string): Promise<{ topics: Topic[]; fallback: boolean }> {
  const inLang = (l: string) => Object.keys(files).filter((p) => p.includes(`/content/${l}/knowledge/`));
  const fallback = inLang(locale).length === 0;
  const paths = inLang(fallback ? "en" : locale);
  const topics = await Promise.all(paths.map(async (p) => TopicSchema.parse((await files[p]!()).default)));
  return { topics, fallback };
}

/** Letters with a key of their own on the keyboards we teach (Norwegian has æ ø å). */
const PLAIN = /^[a-zæøå]+$/;

/** Words for Easy/Medium typing: lowercase, no punctuation, no duplicates. */
export function wordPools(topics: Topic[]): { short: string[]; all: string[] } {
  const all = new Set<string>();
  for (const t of topics)
    for (const p of t.paragraphs)
      for (const w of p.text.toLocaleLowerCase().split(/\s+/)) {
        const clean = w.replace(/[^\p{L}]/gu, "");
        // Levels 1–2 use only letters with a key of their own (a–z, æ ø å);
        // words like "én" or "müsli" wait for the sentences of levels 3–4.
        if (clean.length >= 2 && PLAIN.test(clean)) all.add(clean);
      }
  const list = [...all].sort();
  return { short: list.filter((w) => w.length <= 5), all: list };
}
