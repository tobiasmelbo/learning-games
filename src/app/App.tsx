import { lazy, Suspense } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import { t } from "../i18n";
import { loadNotice } from "../storage/save";
import { go, useRoute, type Route } from "./router";
import { useLocale, useSave } from "./state";
import { Welcome } from "./screens/Welcome";
import { Play } from "./screens/Play";
import { GameHome } from "./screens/GameHome";
const Collection = lazy(() => import("./screens/Collection").then((m) => ({ default: m.Collection })));
import { Stats } from "./screens/Stats";
import { Settings } from "./screens/Settings";
import { About } from "./screens/About";
import { Worlds } from "./screens/Worlds";
import { RunScreen } from "./screens/RunScreen";
import { CorruptNotice } from "./screens/CorruptNotice";
import "./app.css";

// The builder pulls in Three.js; load it only when needed (§10.7 first-load budget).
const Hub = lazy(() => import("../hub/Hub").then((m) => ({ default: m.Hub })));

const NAV = [
  { hash: "#/", key: "nav.build", match: ["home", "world"] },
  { hash: "#/play", key: "nav.play", match: ["play", "game", "run"] },
  { hash: "#/worlds", key: "nav.worlds", match: ["worlds"] },
  { hash: "#/collection", key: "nav.collection", match: ["collection"] },
  { hash: "#/stats", key: "nav.stats", match: ["stats"] },
  { hash: "#/settings", key: "nav.settings", match: ["settings"] },
  { hash: "#/about", key: "nav.about", match: ["about"] },
];

export function App() {
  useLocale();
  const route = useRoute();
  const save = useSave();
  const [welcome, setWelcome] = useState(() => loadNotice() === "new");
  const [corrupt, setCorrupt] = useState(() => loadNotice() === "corrupt");
  const reduce = save.settings.reducedMotion;

  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reduce === "on");
  }, [reduce]);

  if (welcome) return <Welcome onDone={() => setWelcome(false)} />;

  return (
    <div class="shell">
      <header class="topbar">
        <a class="brand" href="#/">
          {t("app.name")}
        </a>
        <nav class="nav" aria-label={t("nav.label")}>
          {NAV.map((n) => (
            <a key={n.hash} href={n.hash} class={n.match.includes(route.name) ? "on" : ""}>
              {t(n.key)}
            </a>
          ))}
        </nav>
      </header>
      <main class="main">
        <Screen route={route} worldId={route.name === "world" ? route.id : save.activeWorldId} />
      </main>
      {corrupt && <CorruptNotice onClose={() => setCorrupt(false)} />}
    </div>
  );
}

function Screen({ route, worldId }: { route: Route; worldId: string }) {
  switch (route.name) {
    case "home":
    case "world":
      return (
        <Suspense fallback={<div class="center muted">{t("common.loading")}</div>}>
          <Hub worldId={worldId} />
        </Suspense>
      );
    case "worlds":
      return <Worlds />;
    case "play":
      return <Play />;
    case "game":
      return <GameHome game={route.game} />;
    case "run":
      return <RunScreen key={`${route.game}-${route.difficulty}`} game={route.game} difficulty={route.difficulty} />;
    case "collection":
      return <Collection />;
    case "stats":
      return <Stats />;
    case "settings":
      return <Settings />;
    case "about":
      return <About />;
    default:
      return (
        <div class="page">
          <p>{t("common.notFound")}</p>
          <button class="btn" onClick={() => go("#/")}>
            {t("common.back")}
          </button>
        </div>
      );
  }
}
