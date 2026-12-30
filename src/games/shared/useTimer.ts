import { useEffect, useRef, useState } from "preact/hooks";

/**
 * How often the round redraws for the clock: the seconds and the bar (which
 * glides between steps by itself, TimerBar). Not every frame: on a weak PC
 * that would take time from the typing (DESIGN.md §10.7).
 */
export const TIMER_STEP_MS = 250;

/** Counts down from `limitMs` once started. Calls onTimeout once at zero. */
export function useTimer(limitMs: number, onTimeout: () => void) {
  const start = useRef(performance.now());
  const [now, setNow] = useState(start.current);
  const done = useRef(false);
  const cb = useRef(onTimeout);
  cb.current = onTimeout;
  useEffect(() => {
    const step = setInterval(() => setNow(performance.now()), TIMER_STEP_MS);
    const end = setTimeout(
      () => {
        clearInterval(step);
        setNow(performance.now());
        if (done.current) return;
        done.current = true;
        cb.current();
      },
      Math.max(0, start.current + limitMs - performance.now()),
    );
    return () => {
      clearInterval(step);
      clearTimeout(end);
    };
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
