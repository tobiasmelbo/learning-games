import { t } from "../../i18n";
import { ELEMENTS } from "./logic";

/** Row and column (1-based) in the standard 18-column periodic table; f-block in rows 9–10. */
export function position(n: number): [number, number] {
  if (n === 1) return [1, 1];
  if (n === 2) return [1, 18];
  const periods: [number, number][] = [
    [3, 2],
    [11, 3],
    [19, 4],
    [37, 5],
    [55, 6],
    [87, 7],
  ];
  if (n >= 57 && n <= 71) return [9, n - 57 + 3];
  if (n >= 89 && n <= 103) return [10, n - 89 + 3];
  const [start, row] = [...periods].reverse().find(([s]) => n >= s)!;
  let i = n - start;
  if (row <= 3) return [row, i < 2 ? i + 1 : i + 11];
  if (row >= 6 && i >= 2) i -= 14; // the f-block lives below
  return [row, i + 1];
}

const COLOURS = ["#e5e7eb", "#fca5a5", "#fcd34d", "#bef264", "#4ade80", "#16a34a"];

/** A small periodic table coloured by Leitner box (§8.3). */
export function MasteryTable({
  leitner,
  difficulty,
}: {
  leitner: Record<string, number>;
  difficulty: number;
}) {
  return (
    <div class="stack">
      <div class="ptable" role="img" aria-label={t("games.elements.tableLabel")}>
        {ELEMENTS.map((e) => {
          const [r, c] = position(e.number);
          const box = leitner[e.symbol] ?? 0;
          return (
            <span
              key={e.symbol}
              title={`${e.symbol} · ${t("games.elements.box", { n: box })}`}
              style={{
                gridRow: r,
                gridColumn: c,
                background: COLOURS[box],
                opacity: e.level <= difficulty ? 1 : 0.35,
              }}
            >
              {e.symbol}
            </span>
          );
        })}
      </div>
      <div class="row muted" style={{ fontSize: "var(--fs-s)" }}>
        {COLOURS.map((c, i) => (
          <span key={i} class="row" style={{ gap: 4 }}>
            <span
              style={{ width: 12, height: 12, background: c, borderRadius: 3, display: "inline-block" }}
            />
            {i === 0 ? t("games.elements.unseen") : t("games.elements.box", { n: i })}
          </span>
        ))}
      </div>
    </div>
  );
}
