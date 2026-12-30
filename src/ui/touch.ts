// Touch screens (DECISIONS.md 145): phones and tablets, where the main
// pointer is a finger and nothing hovers. A laptop with a touch screen still
// has a mouse as its main pointer, so it keeps the desktop hints.
//
// `touch` on <html> lets CSS hide keyboard-only hints (`.kbd-only`), and t()
// prefers a message's touch wording (`touch.<key>` in the locale files).

const query = typeof matchMedia === "function" ? matchMedia("(hover: none) and (pointer: coarse)") : null;
let touch = query?.matches ?? false;
// The test harness forces it either way: ?touch=1 / ?touch=0.
const forced = typeof location !== "undefined" ? new URLSearchParams(location.search).get("touch") : null;
if (forced === "1" || forced === "0") touch = forced === "1";

const apply = () => document.documentElement.classList.toggle("touch", touch);
if (typeof document !== "undefined") apply();
if (forced === null)
  query?.addEventListener?.("change", (e) => {
    touch = e.matches;
    apply();
  });

/** Is the main pointer a finger (a phone or a tablet)? */
export const isTouch = (): boolean => touch;
