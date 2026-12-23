import { render } from "preact";
import { App } from "./app/App";
import { readDevFlag } from "./app/dev";
import { setLocale } from "./i18n";
import { flush, loadSave } from "./storage/save";
import "./ui/base.css";

readDevFlag();
const browserLocale = navigator.language.toLowerCase().startsWith("n") ? "nb" : "en";
const save = loadSave(window.localStorage, browserLocale);
// Ask the browser not to evict the save (school PCs may clear data).
void navigator.storage?.persist?.();
addEventListener("pagehide", flush);
addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());

setLocale(save.settings.locale).finally(() => render(<App />, document.getElementById("app")!));
