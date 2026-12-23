import { formatSeconds } from "../../i18n";
import { TIMER_STEP_MS } from "./useTimer";

/** The time left: a bar that glides between the timer's steps, and the seconds. */
export function TimerBar({ remaining, limit }: { remaining: number; limit: number }) {
  const f = Math.max(0, remaining / limit);
  return (
    <div class="timerbar" role="timer" aria-live="off">
      <div
        class={`timerbar-fill ${f < 0.2 ? "low" : ""}`}
        style={{ transform: `scaleX(${f})`, transitionDuration: `${TIMER_STEP_MS}ms` }}
      />
      <span class="timerbar-text">{formatSeconds(Math.max(0, remaining))}</span>
    </div>
  );
}
