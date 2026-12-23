import { useEffect, useRef, useState } from "preact/hooks";
import type { Item } from "../catalog/schema";
import ready from "../../data/thumbs.json";

/**
 * Ready-made pictures (npm run thumbs, DESIGN.md §9.2): id -> the hash of what
 * it was drawn from, which also names the version, so a browser or the
 * service worker can keep a picture until it changes.
 */
const READY: Readonly<Record<string, string>> = ready.items;
const readyUrl = (id: string) => `${import.meta.env.BASE_URL}thumbs/${id}.webp?v=${READY[id]}`;

/** An item's picture; a silhouette when `locked`. */
export function Thumb({ item, size = 72, locked = false }: { item: Item; size?: number; locked?: boolean }) {
  const [broken, setBroken] = useState(false);
  const style = locked ? { filter: "brightness(0) opacity(0.35)" } : undefined;
  if (READY[item.id] && !broken)
    return (
      <img
        src={readyUrl(item.id)}
        width={size}
        height={size}
        alt=""
        loading="lazy"
        decoding="async"
        style={style}
        onError={() => setBroken(true)}
      />
    );
  return <Drawn item={item} size={size} style={style} />;
}

/**
 * A picture drawn here from the model: an item newer than the ready-made
 * pictures, or one whose file didn't load. The drawing code (three.js) loads
 * only then.
 */
function Drawn({ item, size, style }: { item: Item; size: number; style?: Record<string, string> }) {
  const [src, setSrc] = useState<string | null>(null);
  const [epoch, setEpoch] = useState(0);
  // Asks for its picture only once on screen, so a long bag draws what you see first.
  const [seen, setSeen] = useState(typeof IntersectionObserver === "undefined");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let off = () => {};
    let alive = true;
    void import("../hub/thumbnails").then(
      (m) => alive && (off = m.onThumbnailsReset(() => setEpoch((e) => e + 1))),
    );
    return () => {
      alive = false;
      off();
    };
  }, []);
  useEffect(() => {
    const el = box.current;
    if (seen || !el) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setSeen(true), {
      rootMargin: "80px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  useEffect(() => {
    if (!seen) return;
    let alive = true;
    import("../hub/thumbnails")
      .then((m) => m.thumbnail(item))
      .then((s) => alive && setSrc(s))
      .catch(() => undefined);
    return () => void (alive = false);
  }, [item.id, epoch, seen]);
  return src ? (
    <img src={src} width={size} height={size} alt="" style={style} />
  ) : (
    <div ref={box} style={{ width: size, height: size }} />
  );
}
