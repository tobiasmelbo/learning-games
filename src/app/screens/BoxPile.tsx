// The box pile (§7.6): boxes earned and not opened yet, opened one by one.
// Closing the window keeps the rest for later.

import { useState } from "preact/hooks";
import { t } from "../../i18n";
import { go } from "../router";
import { useSave } from "../state";
import { BoxOpening } from "./BoxOpening";

export function BoxPile() {
  const save = useSave();
  // The boxes waiting when the window opened; opening takes them off the pile.
  const [boxes] = useState(() => [...save.boxes]);
  if (!boxes.length)
    return (
      <div class="panel run-card stack">
        <p>{t("boxes.none")}</p>
        <div class="row" style={{ justifyContent: "center" }}>
          <button class="btn primary big" onClick={() => go("#/play")} autoFocus>
            {t("hub.play")}
          </button>
        </div>
      </div>
    );
  return <BoxOpening drops={boxes} single onDone={() => go("#/")} onAgain={() => go("#/")} />;
}
