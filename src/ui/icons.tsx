// Small stroke icons for the HUD and menus (drawn for this project, 24×24 grid).

const P = {
  menu: "M4 6h16M4 12h16M4 18h16",
  play: "M6 9h12a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3h-1.5l-2-2h-5l-2 2H6a3 3 0 0 1-3-3v-2a3 3 0 0 1 3-3zM7.5 11.5v3M6 13h3M15.5 12.5h.01M17.5 14.5h.01",
  box: "M3 8l9-4 9 4-9 4-9-4zM3 8v8l9 4 9-4V8M12 12v8",
  gift: "M4 10h16v4H4zM5 14h14v7H5zM12 10v11M12 10c-2-4-6-5-6-2.5S10 10 12 10zM12 10c2-4 6-5 6-2.5S14 10 12 10z",
  worlds:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.5 9h17M3.5 15h17M12 3c-2.5 2.5-3.5 5.5-3.5 9s1 6.5 3.5 9c2.5-2.5 3.5-5.5 3.5-9s-1-6.5-3.5-9z",
  stats: "M4 20h16M7 17v-5M12 17V7M17 17v-8",
  settings:
    "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1",
  about: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5h.01",
  rotate: "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6",
  remove: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  camera: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v4M12 18v4M2 12h4M18 12h4",
  bag: "M5 8h14l-1 12H6L5 8zM9 8V6a3 3 0 0 1 6 0v2",
  help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01",
  back: "M15 5l-7 7 7 7",
  road: "M8 3L4 21M16 3l4 18M12 4v2.5M12 10.5v3M12 17.5v3",
  water: "M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0",
  air: "M3 10h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3M3 18h6",
  land: "M7.5 17.5c0-2.5 2-4.5 4.5-4.5s4.5 2 4.5 4.5c0 1.5-1.2 2.5-2.5 2.5h-4c-1.3 0-2.5-1-2.5-2.5zM5 11a1.5 2 0 1 0 3 0a1.5 2 0 1 0-3 0zM9 7a1.5 2 0 1 0 3 0a1.5 2 0 1 0-3 0zM13 7a1.5 2 0 1 0 3 0a1.5 2 0 1 0-3 0zM16.5 11a1.5 2 0 1 0 3 0a1.5 2 0 1 0-3 0z",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z",
  ground: "M3 18l5-7 4 5 3-3 6 5H3zM15 6a2 2 0 1 0 0 .01",
  sound: "M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11",
  soundOff: "M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5zM16 9.5l5 5M21 9.5l-5 5",
} as const;

export type IconName = keyof typeof P;

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={P[name]} />
    </svg>
  );
}
