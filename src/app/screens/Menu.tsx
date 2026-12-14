import { t } from "../../i18n";
import { Icon, type IconName } from "../../ui/icons";
import { go } from "../router";

const ITEMS: { hash: string; key: string; icon: IconName; hotkey?: string }[] = [
  { hash: "#/play", key: "nav.play", icon: "play", hotkey: "P" },
  { hash: "#/collection", key: "nav.collection", icon: "box", hotkey: "C" },
  { hash: "#/worlds", key: "nav.worlds", icon: "worlds" },
  { hash: "#/stats", key: "nav.stats", icon: "stats" },
  { hash: "#/settings", key: "nav.settings", icon: "settings" },
  { hash: "#/about", key: "nav.about", icon: "about" },
];

/** The pause menu (Esc in the world). */
export function Menu() {
  return (
    <nav class="menu-list" aria-label={t("nav.label")}>
      <button class="menu-btn primary" onClick={() => go("#/")} autoFocus>
        <Icon name="back" /> {t("menu.resume")}
        <span class="key">Esc</span>
      </button>
      {ITEMS.map((m) => (
        <button key={m.hash} class="menu-btn" onClick={() => go(m.hash)}>
          <Icon name={m.icon} /> {t(m.key)}
          {m.hotkey && <span class="key">{m.hotkey}</span>}
        </button>
      ))}
    </nav>
  );
}
