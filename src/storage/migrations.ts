// Ordered save migrations (DESIGN.md §11.3). Each step gets a unit test with a fixture.

import { newSave } from "./schema";

export interface Migration {
  from: number;
  to: number;
  migrate(old: Record<string, unknown>): Record<string, unknown>;
}

export const migrations: Migration[] = [
  {
    // v2 adds paintable ground and an 8×8 start. The user chose a fresh start
    // over converting old worlds: keep only the settings.
    from: 1,
    to: 2,
    migrate(old) {
      const fresh = newSave(
        typeof (old.settings as { locale?: unknown })?.locale === "string"
          ? (old.settings as { locale: string }).locale
          : "en",
      );
      const settings = { ...fresh.settings, ...(old.settings as object), timeOfDay: "auto" };
      return { ...fresh, settings } as unknown as Record<string, unknown>;
    },
  },
];

/** Runs every migration needed to reach `target`. Throws if a step is missing. */
export function migrate(
  raw: Record<string, unknown>,
  target: number,
  list = migrations,
): Record<string, unknown> {
  let data = raw;
  let v = typeof data.schema === "number" ? data.schema : 0;
  while (v < target) {
    const step = list.find((m) => m.from === v);
    if (!step) throw new Error(`No migration from schema ${v}`);
    data = step.migrate(data);
    v = step.to;
  }
  if (v > target) throw new Error(`Save is from a newer version (schema ${v})`);
  return data;
}
