import { useEffect, useRef, useState } from "preact/hooks";

/** Counts down from `limitMs` once started. Calls onTimeout once at zero. */
export function useTimer(limitMs: number, onTimeout: () => void) {
  const start = useRef(performance.now());
  const [now, setNow] = useState(start.current);
  const done = useRef(false);
  const cb = useRef(onTimeout);
  cb.current = onTimeout;
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const n = performance.now();
      setNow(n);
      if (n - start.current >= limitMs && !done.current) {
        done.current = true;
        cb.current();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [limitMs]);
  const elapsed = Math.min(limitMs, now - start.current);
  return {
    elapsed,
    remaining: limitMs - elapsed,
    stop: () => {
      done.current = true;
      return performance.now() - start.current;
    },
  };
}
