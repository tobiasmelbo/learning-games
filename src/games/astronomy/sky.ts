/**
 * Star pictures for "which constellation is this?" (DECISIONS.md 132): the
 * bright stars of some well-known constellations (right ascension in hours,
 * declination in degrees, magnitude, rounded) and the lines drawn between
 * them, projected flat around their middle, north up and east left as in
 * the sky.
 */
export type Cons =
  "orion" | "umaj" | "umin" | "cas" | "crux" | "cygnus" | "leo" | "scorpius" | "lyra" | "taurus" | "cmaj";

interface Chart {
  stars: [ra: number, dec: number, mag: number][];
  lines: [number, number][];
}

export const CHARTS: Record<Cons, Chart> = {
  orion: {
    // Betelgeuse, Bellatrix, Meissa, Mintaka, Alnilam, Alnitak, Saiph, Rigel
    stars: [
      [5.92, 7.4, 0.5],
      [5.42, 6.35, 1.6],
      [5.59, 9.93, 3.4],
      [5.53, -0.3, 2.2],
      [5.6, -1.2, 1.7],
      [5.68, -1.94, 1.8],
      [5.8, -9.67, 2.1],
      [5.24, -8.2, 0.1],
    ],
    lines: [
      [2, 0],
      [2, 1],
      [0, 5],
      [1, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [3, 7],
    ],
  },
  // The Big Dipper: Dubhe, Merak, Phecda, Megrez, Alioth, Mizar, Alkaid
  umaj: {
    stars: [
      [11.06, 61.75, 1.8],
      [11.03, 56.38, 2.4],
      [11.9, 53.69, 2.4],
      [12.26, 57.03, 3.3],
      [12.9, 55.96, 1.8],
      [13.4, 54.93, 2.2],
      [13.79, 49.31, 1.9],
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
  },
  // The Little Dipper: Polaris, Yildun, ε, ζ, Kochab, Pherkad, η
  umin: {
    stars: [
      [2.53, 89.26, 2.0],
      [17.54, 86.59, 4.4],
      [16.77, 82.04, 4.2],
      [15.73, 77.79, 4.3],
      [14.85, 74.16, 2.1],
      [15.35, 71.83, 3.0],
      [16.29, 75.76, 5.0],
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 3],
    ],
  },
  // The W: Caph, Schedar, γ, Ruchbah, Segin
  cas: {
    stars: [
      [0.15, 59.15, 2.3],
      [0.68, 56.54, 2.2],
      [0.95, 60.72, 2.4],
      [1.43, 60.24, 2.7],
      [1.91, 63.67, 3.4],
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  // Acrux, Gacrux, Mimosa, δ, ε
  crux: {
    stars: [
      [12.44, -63.1, 0.8],
      [12.52, -57.11, 1.6],
      [12.8, -59.69, 1.3],
      [12.25, -58.75, 2.8],
      [12.36, -60.4, 3.6],
    ],
    lines: [
      [0, 1],
      [2, 3],
    ],
  },
  // Deneb, Sadr, Albireo, ε (Gienah), δ
  cygnus: {
    stars: [
      [20.69, 45.28, 1.3],
      [20.37, 40.26, 2.2],
      [19.51, 27.96, 3.1],
      [20.77, 33.97, 2.5],
      [19.75, 45.13, 2.9],
    ],
    lines: [
      [0, 1],
      [1, 2],
      [3, 1],
      [1, 4],
    ],
  },
  // Regulus, η, Algieba, Adhafera, Rasalas, ε, Zosma, Denebola, Chertan
  leo: {
    stars: [
      [10.14, 11.97, 1.4],
      [10.12, 16.76, 3.5],
      [10.33, 19.84, 2.0],
      [10.28, 23.42, 3.4],
      [9.88, 26.0, 3.9],
      [9.76, 23.77, 3.0],
      [11.24, 20.52, 2.6],
      [11.82, 14.57, 2.1],
      [11.24, 15.43, 3.3],
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [2, 6],
      [6, 7],
      [7, 8],
      [8, 0],
    ],
  },
  // β, δ, π, σ, Antares, τ, ε, μ, ζ, η, θ, ι, κ, Shaula
  scorpius: {
    stars: [
      [16.09, -19.81, 2.6],
      [16.01, -22.62, 2.3],
      [15.98, -26.11, 2.9],
      [16.35, -25.59, 2.9],
      [16.49, -26.43, 1.0],
      [16.6, -28.22, 2.8],
      [16.84, -34.29, 2.3],
      [16.86, -38.05, 3.0],
      [16.9, -42.36, 3.6],
      [17.2, -43.24, 3.3],
      [17.62, -43.0, 1.9],
      [17.79, -40.13, 3.0],
      [17.71, -39.03, 2.4],
      [17.56, -37.1, 1.6],
    ],
    lines: [
      [0, 1],
      [1, 2],
      [1, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 8],
      [8, 9],
      [9, 10],
      [10, 11],
      [11, 12],
      [12, 13],
    ],
  },
  // Vega, ε, ζ, δ, γ (Sulafat), β (Sheliak)
  lyra: {
    stars: [
      [18.62, 38.78, 0.0],
      [18.74, 39.67, 4.7],
      [18.75, 37.6, 4.3],
      [18.91, 36.9, 4.2],
      [18.98, 32.69, 3.2],
      [18.83, 33.36, 3.5],
    ],
    lines: [
      [0, 1],
      [0, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 2],
    ],
  },
  // Aldebaran, θ, γ, δ, ε, Elnath, ζ, λ, Alcyone (the Pleiades)
  taurus: {
    stars: [
      [4.6, 16.51, 0.9],
      [4.48, 15.87, 3.4],
      [4.33, 15.63, 3.6],
      [4.38, 17.54, 3.8],
      [4.48, 19.18, 3.5],
      [5.44, 28.61, 1.7],
      [5.63, 21.14, 3.0],
      [4.01, 12.49, 3.4],
      [3.79, 24.11, 2.9],
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [0, 6],
      [2, 7],
    ],
  },
  // Sirius, Mirzam, Wezen, Adhara, Aludra
  cmaj: {
    stars: [
      [6.75, -16.72, -1.5],
      [6.38, -17.96, 2.0],
      [7.14, -26.39, 1.8],
      [6.98, -28.97, 1.5],
      [7.4, -29.3, 2.5],
    ],
    lines: [
      [0, 1],
      [0, 2],
      [2, 3],
      [2, 4],
    ],
  },
};

export interface SkyPicture {
  /** x, y in 0…1 (y down), r: the dot's radius in the same units. */
  stars: { x: number; y: number; r: number }[];
  lines: [number, number][];
}

const RAD = Math.PI / 180;

/** The chart drawn flat (gnomonic, around its middle), fitted into a 4:3 box with a margin. */
export function picture(cons: Cons): SkyPicture {
  const chart = CHARTS[cons];
  const vec = chart.stars.map(([ra, dec]) => {
    const a = ra * 15 * RAD,
      d = dec * RAD;
    return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)] as const;
  });
  const c = vec.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
  const len = Math.hypot(c[0], c[1], c[2]);
  const a0 = Math.atan2(c[1], c[0]),
    d0 = Math.asin(c[2] / len);
  const flat = chart.stars.map(([ra, dec]) => {
    const a = ra * 15 * RAD,
      d = dec * RAD;
    const cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(a - a0);
    const x = (Math.cos(d) * Math.sin(a - a0)) / cosc;
    const y = (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(a - a0)) / cosc;
    // East is to the left looking up; screen y grows down.
    return [-x, -y];
  });
  const xs = flat.map((p) => p[0]!),
    ys = flat.map((p) => p[1]!);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const w = Math.max(...xs) - minX || 1,
    h = Math.max(...ys) - minY || 1;
  // Fit into 0.84 × 0.63 (a 4:3 box, margin 0.08), same scale both ways.
  const s = Math.min(0.84 / w, 0.63 / h);
  const ox = (1 - w * s) / 2,
    oy = (0.75 - h * s) / 2;
  return {
    stars: flat.map(([x, y], k) => ({
      x: ox + (x! - minX) * s,
      y: oy + (y! - minY) * s,
      r: Math.max(0.008, 0.026 - chart.stars[k]![2] * 0.004),
    })),
    lines: chart.lines,
  };
}
