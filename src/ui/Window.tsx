import { createContext, type ComponentChildren } from "preact";
import { useContext, useEffect, useRef, useState } from "preact/hooks";
import { t } from "../i18n";
import { takeOrigin } from "./motion";
import "./window.css";

/** How long a closing window takes to shrink away (window.css `win-out`). */
export const WINDOW_EXIT_MS = 200;

/**
 * Which page the window shows (its route), how deep it is, and whether it is
 * closing. App provides it: a window keeps its frame between pages and only
 * its inside slides.
 */
export const WindowPage = createContext({ key: "", depth: 1, leaving: false });

/**
 * A game window over the 3D world: dimmed backdrop, coloured title ribbon,
 * back and close buttons. Every screen except the builder opens in one.
 */
export function Window(props: {
  title: ComponentChildren;
  children: ComponentChildren;
  onClose?: () => void;
  onBack?: () => void;
  /** Colour of the title ribbon (a CSS colour or variable). */
  accent?: string;
  size?: "s" | "m" | "l";
  /** Let the window handle Esc (back, else close). Off when the screen handles Esc itself. */
  escape?: boolean;
}) {
  const { onClose, onBack, escape = true } = props;
  const page = useContext(WindowPage);
  // Opened from a button (Play, the boxes): it grows out of it, and shrinks back into it.
  const [from] = useState(() => {
    const o = takeOrigin();
    return o
      ? ({
          "--from-x": `${Math.round(o.x - innerWidth / 2)}px`,
          "--from-y": `${Math.round(o.y - innerHeight / 2)}px`,
          "--from-s": "0.1",
        } as Record<string, string>)
      : {};
  });
  // A new page slides in: from the right going deeper, from the left going back.
  const seen = useRef({ key: page.key, depth: page.depth, dir: "" });
  if (page.key !== seen.current.key)
    seen.current = {
      key: page.key,
      depth: page.depth,
      dir: page.depth >= seen.current.depth ? "fwd" : "back",
    };
  useEffect(() => {
    if (!escape || page.leaving) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      (onBack ?? onClose)?.();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [escape, onBack, onClose, page.leaving]);

  return (
    <div
      class={`win-back ${page.leaving ? "leaving" : ""}`}
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <section
        class={`win win-${props.size ?? "m"} ${page.leaving ? "leaving" : ""}`}
        role="dialog"
        aria-modal="true"
        inert={page.leaving}
        style={{ ...from, ...(props.accent ? { "--win-accent": props.accent } : {}) }}
      >
        <header class="win-bar">
          {onBack ? (
            <button
              class="win-icon"
              onClick={onBack}
              aria-label={t("common.back")}
              title={`${t("common.back")} (Esc)`}
            >
              ‹
            </button>
          ) : (
            <span class="win-icon-space" />
          )}
          <h1 class="win-title">{props.title}</h1>
          {onClose ? (
            <button
              class="win-icon close"
              onClick={onClose}
              aria-label={t("common.close")}
              title={t("common.close")}
            >
              ×
            </button>
          ) : (
            <span class="win-icon-space" />
          )}
        </header>
        <div key={page.key} class={`win-body ${seen.current.dir && `swap-${seen.current.dir}`}`}>
          {props.children}
        </div>
      </section>
    </div>
  );
}
