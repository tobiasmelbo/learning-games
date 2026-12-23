// Developer mode: cheats for testing. Always on in the dev server; on the
// deployed site, open it with ?dev in the URL (remembered in this browser)
// and turn it off with ?dev=0.

import { items } from "../catalog";
import { updateSave } from "../storage/save";

const FLAG = "lg.dev";

/** Reads ?dev / ?dev=0 from the URL once at startup. */
export function readDevFlag(): void {
  const v = new URLSearchParams(location.search).get("dev");
  if (v === null) return;
  if (v === "0") localStorage.removeItem(FLAG);
  else localStorage.setItem(FLAG, "1");
}

export const devEnabled = (): boolean => import.meta.env.DEV || localStorage.getItem(FLAG) === "1";

/** Puts values on `window` for test scripts (scripts/shots.mjs), in dev mode only. */
export function devExpose(values: Record<string, unknown>): void {
  if (devEnabled()) Object.assign(window, values);
}

export function disableDev(): void {
  localStorage.removeItem(FLAG);
}

/** Tops up every item in the catalog to at least `n` and marks it discovered. */
export function giveAllItems(n = 20): void {
  const now = new Date().toISOString();
  updateSave((s) => {
    for (const item of items) {
      s.inventory[item.id] = Math.max(s.inventory[item.id] ?? 0, n);
      s.discovered[item.id] ??= now;
    }
  });
}
