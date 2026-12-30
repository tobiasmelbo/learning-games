import { useEffect, useState } from "preact/hooks";
import { onLocaleChange } from "../i18n";
import { getSave, subscribe } from "../storage/save";
import type { Save } from "../storage/schema";

/** The current save; re-renders on every change. */
export function useSave(): Readonly<Save> {
  const [save, setSave] = useState(getSave);
  useEffect(() => subscribe(setSave), []);
  return save;
}

/** Re-renders when the language changes. */
export function useLocale(): void {
  const [, set] = useState(0);
  useEffect(() => onLocaleChange(() => set((n) => n + 1)), []);
}
