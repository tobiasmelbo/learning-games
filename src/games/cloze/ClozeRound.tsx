import { useEffect, useMemo, useState } from "preact/hooks";
import { loadTopics, type Topic } from "../../content/knowledge";
import { getLocale, t } from "../../i18n";
import { getSave } from "../../storage/save";
import type { RoundProps } from "../registry";
import { makeQuizRound } from "../shared/QuizRound";
import { clozeSpec } from "./logic";

/** Fact gaps (DECISIONS.md 142): loads the texts, then plays a quiz round over the chosen course. */
export function ClozeRound(props: RoundProps) {
  const [topics, setTopics] = useState<Topic[] | null>(null);
  useEffect(() => void loadTopics(getLocale()).then((r) => setTopics(r.topics)), []);
  const Round = useMemo(
    () => (topics ? makeQuizRound(clozeSpec(topics, getSave().games.cloze.course)) : null),
    [topics],
  );
  if (!Round) return <div class="muted">{t("common.loading")}</div>;
  return <Round {...props} />;
}
