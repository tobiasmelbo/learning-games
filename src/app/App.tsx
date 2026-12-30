import { lazy, Suspense } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { gameById } from "../games/registry";
import { t } from "../i18n";
import { loadNotice } from "../storage/save";
import { useExit, useReduceMotion } from "../ui/motion";
import { setWorldMix } from "../audio/context";
import { WINDOW_EXIT_MS, Window, WindowPage } from "../ui/Window";
import { go, useRoute, type Route } from "./router";
import { useLocale, useSave } from "./state";
import { Welcome } from "./screens/Welcome";
import { Menu } from "./screens/Menu";
import { Play } from "./screens/Play";
import { GameHome } from "./screens/GameHome";
import { Stats } from "./screens/Stats";
import { Settings } from "./screens/Settings";
import { About } from "./screens/About";
import { Worlds } from "./screens/Worlds";
import { RunScreen } from "./screens/RunScreen";
import { CorruptNotice } from "./screens/CorruptNotice";
import "./app.css";

const DailyScreen = lazy(() =>
  import("../games/daily/DailyScreen").then((m) => ({ default: m.DailyScreen })),
);
const BoxPile = lazy(() => import("./screens/BoxPile").then((m) => ({ default: m.BoxPile })));
const Collection = lazy(() => import("./screens/Collection").then((m) => ({ default: m.Collection })));
// The builder pulls in Three.js; load it only when needed (§10.7 first-load budget).
const Hub = lazy(() => import("../hub/Hub").then((m) => ({ default: m.Hub })));

const home = () => go("#/");

/** How deep a window is: going deeper slides the next page in from the right, back from the left. */
const DEPTH: Partial<Record<Route["name"], number>> = {
  worlds: 2,
  game: 2,
  daily: 2,
  collection: 2,
  stats: 2,
  settings: 2,
  about: 2,
  run: 3,
};
const pageOf = (r: Route) => ({
  key: r.name + ("id" in r ? r.id : "") + ("game" in r ? r.game : ""),
  depth: DEPTH[r.name] ?? 1,
});

/**
 * The 3D world is always the game screen. Every other route opens as a window
 * over it, so the site feels like one game rather than a set of pages.
 */
export function App() {
  useLocale();
  const route = useRoute();
  const save = useSave();
  const [welcome, setWelcome] = useState(() => loadNotice() === "new");
  const [corrupt, setCorrupt] = useState(() => loadNotice() === "corrupt");
  // The setting, or the device's "reduce motion" when it follows that (WCAG 2.3.3).
  const reduce = useReduceMotion(save.settings.reducedMotion);
  const overlay = route.name !== "home" && route.name !== "world";
  // A closing window stays a moment to shrink away: the route it showed.
  const last = useRef<Route | null>(null);
  if (overlay) last.current = route;
  const exit = useExit(overlay, WINDOW_EXIT_MS);
  const shown = overlay ? route : exit.leaving ? last.current : null;

  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reduce);
  }, [reduce]);
  // The world keeps going behind windows: heard muffled behind a menu, not at all during a round.
  const playing = route.name === "run" || route.name === "daily";
  useEffect(
    () => setWorldMix(!overlay && !welcome ? "open" : playing ? "off" : "muffled"),
    [overlay, playing, welcome],
  );

  return (
    <div class="game">
      <Suspense fallback={<div class="splash">{t("common.loading")}</div>}>
        <Hub
          worldId={route.name === "world" ? route.id : save.activeWorldId}
          paused={overlay || welcome || corrupt}
          still={playing}
        />
      </Suspense>
      {welcome ? (
        <Welcome onDone={() => setWelcome(false)} />
      ) : (
        <WindowPage.Provider value={{ ...pageOf(shown ?? route), leaving: exit.leaving }}>
          {shown && <Screen route={shown} />}
        </WindowPage.Provider>
      )}
      {corrupt && <CorruptNotice onClose={() => setCorrupt(false)} />}
    </div>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case "menu":
      return (
        <Window title={t("menu.title")} onClose={home} size="s">
          <Menu />
        </Window>
      );
    case "play":
      return (
        <Window title={t("nav.play")} onClose={home}>
          <Play />
        </Window>
      );
    case "game": {
      const def = gameById(route.game);
      return (
        <Window
          title={def ? t(`games.${def.id}.title`) : "?"}
          accent={def?.accent}
          onBack={() => go("#/play")}
          onClose={home}
        >
          <GameHome game={route.game} />
        </Window>
      );
    }
    case "run": {
      const def = gameById(route.game);
      return (
        <Window
          title={
            def ? `${t(`games.${def.id}.title`)} · ${t("game.difficulty", { d: route.difficulty })}` : "?"
          }
          accent={def?.accent}
          onBack={() => go(`#/play/${route.game}`)}
          onClose={home}
          escape={false}
        >
          <RunScreen
            key={`${route.game}-${route.difficulty}`}
            game={route.game}
            difficulty={route.difficulty}
          />
        </Window>
      );
    }
    case "daily":
      return (
        <Window title={t("daily.title")} accent="#e0a21a" onBack={() => go("#/play")} onClose={home}>
          <Suspense fallback={<p class="muted">{t("common.loading")}</p>}>
            <DailyScreen />
          </Suspense>
        </Window>
      );
    case "boxes":
      return (
        <Window title={t("boxes.title")} accent="#e0a21a" onClose={home}>
          <Suspense fallback={<p class="muted">{t("common.loading")}</p>}>
            <BoxPile />
          </Suspense>
        </Window>
      );
    case "worlds":
      return (
        <Window title={t("worlds.title")} onBack={() => go("#/menu")} onClose={home}>
          <Worlds />
        </Window>
      );
    case "collection":
      return (
        <Window title={t("collection.title")} onBack={() => go("#/menu")} onClose={home} size="l">
          <Suspense fallback={<p class="muted">{t("common.loading")}</p>}>
            <Collection />
          </Suspense>
        </Window>
      );
    case "stats":
      return (
        <Window title={t("stats.title")} onBack={() => go("#/menu")} onClose={home} size="l">
          <Stats />
        </Window>
      );
    case "settings":
      return (
        <Window title={t("settings.title")} onBack={() => go("#/menu")} onClose={home}>
          <Settings />
        </Window>
      );
    case "about":
      return (
        <Window title={t("about.title")} onBack={() => go("#/menu")} onClose={home}>
          <About />
        </Window>
      );
    default:
      return (
        <Window title="?" onClose={home} size="s">
          <p>{t("common.notFound")}</p>
        </Window>
      );
  }
}
