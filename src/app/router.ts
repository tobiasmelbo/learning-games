import { useEffect, useState } from "preact/hooks";

// Hash routes (DESIGN.md §5): #/, #/menu, #/worlds, #/world/:id, #/play, #/play/:game,
// #/play/:game/run, #/daily, #/boxes, #/collection, #/stats, #/settings, #/about

export type Route =
  | { name: "home" }
  | { name: "menu" }
  | { name: "worlds" }
  | { name: "world"; id: string }
  | { name: "play" }
  | { name: "game"; game: string }
  | { name: "run"; game: string; difficulty: number }
  | { name: "daily" }
  | { name: "boxes" }
  | { name: "collection" }
  | { name: "stats" }
  | { name: "settings" }
  | { name: "about" }
  | { name: "notFound" };

export function parse(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#/, "").split("?");
  const parts = path.split("/").filter(Boolean);
  const q = new URLSearchParams(query);
  const [a, b, c] = parts;
  if (!a) return { name: "home" };
  if (a === "menu" && !b) return { name: "menu" };
  if (a === "worlds" && !b) return { name: "worlds" };
  if (a === "world" && b) return { name: "world", id: b };
  if (a === "play" && !b) return { name: "play" };
  if (a === "play" && b && !c) return { name: "game", game: b };
  if (a === "play" && b && c === "run")
    return { name: "run", game: b, difficulty: Number(q.get("d") ?? 1) || 1 };
  if (a === "daily" && !b) return { name: "daily" };
  if (a === "boxes" && !b) return { name: "boxes" };
  if (a === "collection" || a === "stats" || a === "settings" || a === "about") return { name: a };
  return { name: "notFound" };
}

export const go = (hash: string) => {
  location.hash = hash;
};

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(location.hash));
  useEffect(() => {
    const f = () => setRoute(parse(location.hash));
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  return route;
}
