import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import type { Item } from "../catalog/schema";
import { t } from "../i18n";

export function Modal({ children, onClose, label }: { children: ComponentChildren; onClose?: () => void; label: string }) {
  useEffect(() => {
    if (!onClose) return;
    // Capture phase, so the window under this dialog doesn't also close on Esc.
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, [onClose]);
  return (
    <div class="modal-back" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div class="panel modal" role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

export const RarityTag = ({ rarity }: { rarity: Item["rarity"] }) => (
  <span class={`tag rarity ${rarity}`}>{t(`rarity.${rarity}`)}</span>
);

/** Display name of an item (i18n: items.<id>.name). */
export const itemName = (id: string): string => t(`items.${id}.name`);
