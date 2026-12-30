import { formatNumber, t } from "../../i18n";
import type { GraphPicture } from "./quiz";

/** Pixels per grid unit are chosen to fit this box. */
const W = 420,
  H = 330,
  PAD = 22;

/**
 * A coordinate system to read off (Graph detective, DECISIONS.md 143): grid
 * lines every step, labelled axes, the curves and the marked points. The
 * window is the graph's own; y points up.
 */
export function GraphView({ graph }: { graph: GraphPicture }) {
  const [x0, x1] = graph.x,
    [y0, y1] = graph.y;
  const s = Math.min((W - 2 * PAD) / (x1 - x0), (H - 2 * PAD) / (y1 - y0));
  const w = (x1 - x0) * s + 2 * PAD,
    h = (y1 - y0) * s + 2 * PAD;
  const X = (x: number) => PAD + (x - x0) * s;
  const Y = (y: number) => PAD + (y1 - y) * s;
  const ticks = (a: number, b: number, step: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  };
  const xs = ticks(x0, x1, graph.step[0]),
    ys = ticks(y0, y1, graph.step[1]);
  // Label every grid line when there's room, else every other one.
  const every = (n: number) => (n > 14 ? 2 : 1);
  const ax = Math.min(Math.max(0, y0), y1),
    ay = Math.min(Math.max(0, x0), x1);
  return (
    <svg class="quiz-graph" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t("quiz.graph")}>
      <defs>
        <clipPath id="graph-clip">
          <rect x={PAD} y={PAD} width={w - 2 * PAD} height={h - 2 * PAD} />
        </clipPath>
      </defs>
      {xs.map((v) => (
        <line key={`gx${v}`} x1={X(v)} x2={X(v)} y1={PAD} y2={h - PAD} class="grid" />
      ))}
      {ys.map((v) => (
        <line key={`gy${v}`} y1={Y(v)} y2={Y(v)} x1={PAD} x2={w - PAD} class="grid" />
      ))}
      <line x1={PAD} x2={w - PAD + 8} y1={Y(ax)} y2={Y(ax)} class="axis" />
      <line y1={h - PAD} y2={PAD - 8} x1={X(ay)} x2={X(ay)} class="axis" />
      <text x={w - PAD + 6} y={Y(ax) - 6} class="axis-name">
        x
      </text>
      <text x={X(ay) + 6} y={PAD - 6} class="axis-name">
        y
      </text>
      {xs
        .filter((v, k) => v !== ay && k % every(xs.length) === 0)
        .map((v) => (
          <text key={`tx${v}`} x={X(v)} y={Y(ax) + 14} class="tick" text-anchor="middle">
            {formatNumber(v)}
          </text>
        ))}
      {ys
        .filter((v, k) => v !== ax && k % every(ys.length) === 0)
        .map((v) => (
          <text key={`ty${v}`} x={X(ay) - 5} y={Y(v) + 4} class="tick" text-anchor="end">
            {formatNumber(v)}
          </text>
        ))}
      <g clip-path="url(#graph-clip)">
        {graph.curves.map((c, k) =>
          c.pieces.map((p, j) => (
            <polyline
              key={`${k}-${j}`}
              class={`curve ${c.tone ?? "main"}`}
              points={p.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}
            />
          )),
        )}
      </g>
      {(graph.points ?? []).map((p, k) => (
        <g key={`p${k}`}>
          <circle cx={X(p.x)} cy={Y(p.y)} r={5} class="point" />
          {p.label && (
            <text x={X(p.x) + 8} y={Y(p.y) - 8} class="point-label">
              {p.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
