// Export/import (DESIGN.md §11.4): a JSON file and a copy-paste transfer code.

import { parseSave } from "./save";
import type { Save } from "./schema";

export const APP = "learning-games";
export const FORMAT = 1;

export interface ImportSummary {
  worlds: number;
  pieces: number;
  items: number;
  discovered: number;
  lastPlayed: string | null;
}

export function exportJson(save: Save, now = new Date()): string {
  return JSON.stringify({ app: APP, format: FORMAT, exportedAt: now.toISOString(), save }, null, 1);
}

export const exportFileName = (now = new Date()): string =>
  `learning-games-save-${now.toISOString().slice(0, 10)}.json`;

/** Reads an export (file text or decoded code). Throws with a readable message. */
export function readExport(text: string): { save: Save; summary: ImportSummary } {
  let wrapper: { app?: unknown; format?: unknown; save?: unknown };
  try {
    wrapper = JSON.parse(text);
  } catch {
    throw new Error("notJson");
  }
  if (!wrapper || typeof wrapper !== "object" || wrapper.app !== APP) throw new Error("notOurs");
  if (!wrapper.save || typeof wrapper.save !== "object") throw new Error("notOurs");
  if (wrapper.format !== FORMAT) throw new Error("newerFormat");
  const { save } = parseSave(JSON.stringify(wrapper.save));
  return { save, summary: summarize(save) };
}

export function summarize(save: Save): ImportSummary {
  return {
    worlds: save.worlds.length,
    pieces: save.worlds.reduce((n, w) => n + w.pieces.length, 0),
    items: Object.values(save.inventory).reduce((n, c) => n + c, 0),
    discovered: Object.keys(save.discovered).length,
    lastPlayed: save.history.at(-1)?.at ?? null,
  };
}

// Transfer code: deflate + base64url, using the browser's CompressionStream (no dependency).

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

const toB64 = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64 = (code: string): Uint8Array => {
  const s = atob(code.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, ""));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

export async function toTransferCode(save: Save): Promise<string> {
  const bytes = new TextEncoder().encode(exportJson(save));
  return "LG1." + toB64(await pipe(bytes, new CompressionStream("deflate-raw")));
}

export async function fromTransferCode(code: string): Promise<string> {
  const trimmed = code.trim();
  if (!trimmed.startsWith("LG1.")) throw new Error("badCode");
  try {
    return new TextDecoder().decode(
      await pipe(fromB64(trimmed.slice(4)), new DecompressionStream("deflate-raw")),
    );
  } catch {
    throw new Error("badCode");
  }
}
