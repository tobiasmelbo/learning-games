import { useEffect, useState } from "preact/hooks";
import type { Item } from "../catalog/schema";
import { onThumbnailsReset, thumbnail } from "../hub/thumbnails";

/** Runtime-rendered thumbnail; a silhouette when `locked`. */
export function Thumb({ item, size = 72, locked = false }: { item: Item; size?: number; locked?: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  const [epoch, setEpoch] = useState(0);
  useEffect(() => onThumbnailsReset(() => setEpoch((e) => e + 1)), []);
  useEffect(() => {
    let alive = true;
    thumbnail(item)
      .then((s) => alive && setSrc(s))
      .catch(() => undefined);
    return () => void (alive = false);
  }, [item.id, epoch]);
  return src ? (
    <img
      src={src}
      width={size}
      height={size}
      alt=""
      style={locked ? { filter: "brightness(0) opacity(0.35)" } : undefined}
    />
  ) : (
    <div style={{ width: size, height: size }} />
  );
}
