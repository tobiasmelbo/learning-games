import { render } from "preact";
import { App } from "./app/App";
import { readDevFlag } from "./app/dev";
import { setLocale } from "./i18n";
import { flush, loadSave } from "./storage/save";
import "./ui/base.css";
import "./ui/touch";

readDevFlag();
const browserLocale = navigator.language.toLowerCase().startsWith("n") ? "nb" : "en";
const save = loadSave(window.localStorage, browserLocale);
// Ask the browser not to evict the save (school PCs may clear data).
void navigator.storage?.persist?.();
addEventListener("pagehide", flush);
// Offline and fast on a slow network (src/sw/worker.js). Not in the dev
// server, where a stored copy would hide every change: remove any there.
if ("serviceWorker" in navigator) {
  if (import.meta.env.PROD)
    addEventListener("load", () => void navigator.serviceWorker.register("./sw.js").catch(() => undefined));
  else void navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()));
}
addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());

setLocale(save.settings.locale).finally(() => render(<App />, document.getElementById("app")!));
