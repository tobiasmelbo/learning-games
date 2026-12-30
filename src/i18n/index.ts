// i18n (DESIGN.md §12.1): t(), locale switching, Intl helpers. English is the
// base and is bundled; other locales load on demand and fall back to English.

import en from "./locales/en.json";
import { isTouch } from "../ui/touch";

type Tree = { [k: string]: string | Tree };

export const LOCALES = [
  { code: "en", name: "English" },
  { code: "nb", name: "Norsk bokmål" },
] as const;
export type Locale = (typeof LOCALES)[number]["code"];

const loaders: Record<string, () => Promise<{ default: Tree }>> = {
  nb: () => import("./locales/nb.json"),
};

let locale: Locale = "en";
let messages: Tree = en;
const listeners = new Set<() => void>();

export const getLocale = (): Locale => locale;

export async function setLocale(code: string): Promise<void> {
  const next = (LOCALES.find((l) => l.code === code)?.code ?? "en") as Locale;
  messages = next === "en" ? en : (await loaders[next]!()).default;
  locale = next;
  document.documentElement.lang = next;
  for (const l of listeners) l();
}

export function onLocaleChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function lookup(tree: Tree, key: string): string | Tree | undefined {
  let node: string | Tree | undefined = tree;
  for (const part of key.split(".")) {
    if (typeof node !== "object") return undefined;
    node = node[part];
  }
  return node;
}

const plural = (count: number) => new Intl.PluralRules(locale).select(count);

/** Is there a message for this key (in the locale or English)? */
export const has = (key: string): boolean =>
  typeof (lookup(messages, key) ?? lookup(en, key)) !== "undefined";

/**
 * Translates `key`. `{name}` placeholders come from params; if params.count is
 * set and the message is a plural object ({ one, other, ... }) the right form
 * is picked. Missing keys fall back to English, then to the key itself.
 */
export function t(key: string, params: Record<string, string | number> = {}): string {
  // On a touch screen a message may have its own wording (taps, not keys).
  let msg = isTouch() ? (lookup(messages, `touch.${key}`) ?? lookup(messages, key)) : lookup(messages, key);
  if (msg === undefined) {
    msg = lookup(en, key);
    if (import.meta.env.DEV && locale !== "en") console.warn(`i18n: missing ${locale} key ${key}`);
  }
  if (msg === undefined) {
    if (import.meta.env.DEV) console.warn(`i18n: missing key ${key}`);
    return key;
  }
  if (typeof msg === "object") {
    const count = typeof params.count === "number" ? params.count : 0;
    const form = msg[plural(count)] ?? msg.other;
    msg = typeof form === "string" ? form : key;
  }
  // A finger has no Enter or Esc key to press: "Start (Enter)" is just "Start".
  if (isTouch()) msg = msg.replace(/ \((Enter|Esc)\)/g, "");
  return msg.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = params[k];
    return v === undefined ? `{${k}}` : typeof v === "number" ? formatNumber(v) : v;
  });
}

export const formatNumber = (n: number, opts?: Intl.NumberFormatOptions): string =>
  new Intl.NumberFormat(locale, opts).format(n);

export const formatPercent = (p: number): string =>
  new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: p < 0.01 ? 2 : 1 }).format(p);

export const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso));

export const formatSeconds = (ms: number): string => formatNumber(ms / 1000, { maximumFractionDigits: 1 });
