import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { t } from "../i18n";
import "./window.css";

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
  useEffect(() => {
    if (!escape) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      (onBack ?? onClose)?.();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [escape, onBack, onClose]);

  return (
    <div class="win-back" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <section
        class={`win win-${props.size ?? "m"}`}
        role="dialog"
        aria-modal="true"
        style={props.accent ? ({ "--win-accent": props.accent } as Record<string, string>) : undefined}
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
        <div class="win-body">{props.children}</div>
      </section>
    </div>
  );
}
