// The ONLY module that touches localStorage (DESIGN.md §11.1).

import { migrate } from "./migrations";
import { replaceRemoved } from "./replaced";
import { HISTORY_CAP, SCHEMA_VERSION, SaveSchema, newSave, type Save } from "./schema";

export const KEY = "lg.save";
const BACKUP_KEY = "lg.save.backup";
const CORRUPT_KEY = "lg.save.corrupt";
const DEBOUNCE_MS = 300;

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type LoadNotice = "new" | "loaded" | "migrated" | "corrupt";

let store: KeyValueStore | null = null;
let current: Save | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(s: Save) => void>();
let lastNotice: LoadNotice = "new";

/** Validates and migrates raw JSON text into a Save. Throws on bad data. */
export function parseSave(text: string): { save: Save; migrated: boolean } {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const from = raw.schema;
  const data = migrate(raw, SCHEMA_VERSION);
  const save = SaveSchema.parse(data);
  // Items taken out of the catalog become their replacements (replaced.ts).
  const replaced = replaceRemoved(save);
  return { save, migrated: from !== SCHEMA_VERSION || replaced };
}

export function loadSave(backend: KeyValueStore = window.localStorage, locale = "en"): Save {
  store = backend;
  const text = store.getItem(KEY);
  if (!text) {
    current = newSave(locale);
    lastNotice = "new";
    persist();
    return current;
  }
  try {
    const { save, migrated } = parseSave(text);
    if (migrated) store.setItem(BACKUP_KEY, text);
    current = save;
    lastNotice = migrated ? "migrated" : "loaded";
    if (migrated) persist();
  } catch (err) {
    console.error("Save could not be read; starting fresh", err);
    store.setItem(CORRUPT_KEY, text);
    current = newSave(locale);
    lastNotice = "corrupt";
    persist();
  }
  return current;
}

export const loadNotice = (): LoadNotice => lastNotice;
export const corruptData = (): string | null => store?.getItem(CORRUPT_KEY) ?? null;
export const clearCorrupt = (): void => store?.removeItem(CORRUPT_KEY);

export function getSave(): Readonly<Save> {
  if (!current) throw new Error("loadSave() first");
  return current;
}

/** Mutates the save, notifies listeners and persists after a short delay. */
export function updateSave(fn: (draft: Save) => void): void {
  if (!current) throw new Error("loadSave() first");
  const draft = structuredClone(current);
  fn(draft);
  if (draft.history.length > HISTORY_CAP) draft.history = draft.history.slice(-HISTORY_CAP);
  draft.updatedAt = new Date().toISOString();
  current = draft;
  for (const l of listeners) l(current);
  if (timer) clearTimeout(timer);
  timer = setTimeout(persist, DEBOUNCE_MS);
}

export function subscribe(fn: (s: Save) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function persist(): void {
  timer = null;
  if (store && current) store.setItem(KEY, JSON.stringify(current));
}

/** Writes now (call on pagehide). */
export function flush(): void {
  if (timer) clearTimeout(timer);
  persist();
}

/** Replaces the whole save (after an import) and writes it at once. */
export function replaceSave(save: Save): void {
  current = SaveSchema.parse(save);
  persist();
  for (const l of listeners) l(current);
}

export function resetSave(): void {
  current = newSave(current?.settings.locale ?? "en");
  persist();
  for (const l of listeners) l(current);
}

// World thumbnails live beside the save, not in it, to keep the save small.
const THUMB = (id: string) => `lg.thumb.${id}`;
export const saveThumb = (worldId: string, dataUrl: string): void => {
  try {
    store?.setItem(THUMB(worldId), dataUrl);
  } catch {
    /* storage full: thumbnails are optional */
  }
};
export const getThumb = (worldId: string): string | null => store?.getItem(THUMB(worldId)) ?? null;
export const removeThumb = (worldId: string): void => store?.removeItem(THUMB(worldId));
