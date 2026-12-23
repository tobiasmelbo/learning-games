import { formatSeconds } from "../../i18n";

export function TimerBar({ remaining, limit }: { remaining: number; limit: number }) {
  const f = Math.max(0, remaining / limit);
  return (
    <div class="timerbar" role="timer" aria-live="off">
      <div
        class="timerbar-fill"
        style={{
          width: `${f * 100}%`,
          background: f < 0.2 ? "var(--bad)" : "var(--accent-game, var(--accent))",
        }}
      />
      <span class="timerbar-text">{formatSeconds(Math.max(0, remaining))}</span>
    </div>
  );
}
