// How loud and where (DESIGN.md §10.10): a sound fades with its distance to
// the camera, sits left or right by where it is on screen, and only the
// loudest few loops play at once. Pure, so tests can check the numbers.

/** Within this distance of the listener (world units, a cell is 1) a sound is at full loudness. */
export const NEAR = 4;
/** Beyond this it isn't heard at all. */
export const HEAR = 28;
/**
 * How fast it fades: 1 would halve the loudness at each doubling of the
 * distance, as in the open air. Three times that: from the view a world
 * opens at it's all but silent, and a mover is only heard well when you zoom
 * in on it.
 */
export const ROLLOFF = 3;
/**
 * Where the listener sits: this far from the point the camera looks at,
 * toward the camera (0 at that point, 1 at the camera). Measuring from the
 * camera itself would put everything on screen at about the same distance;
 * from here, what's in the middle is louder than what's at the edges, and
 * zooming out still makes the whole world quieter.
 */
export const LISTENER = 0.4;
/** Loops (engines, hums) playing at once: the loudest win. */
export const MAX_LOOPS = 3;
/** Quieter than this isn't worth playing. */
export const MIN_GAIN = 0.02;

/**
 * Loudness at distance `d` from the camera: full up close, then falling a
 * faster than 1/d (each doubling of the distance takes 0.125 of it), and
 * easing to nothing over the last stretch before `far`.
 */
export function falloff(d: number, near = NEAR, far = HEAR): number {
  if (d >= far) return 0;
  const g = (near / Math.max(near, d)) ** ROLLOFF;
  const edge = Math.min(1, (far - d) / (far * 0.3));
  return g * edge * edge * (3 - 2 * edge);
}

/**
 * Left–right, -1..1, from a point in camera space (x right, z toward the
 * viewer). Never fully to one side: both ears hear everything a little.
 */
export function panOf(x: number, z: number): number {
  const d = Math.hypot(x, z);
  if (d < 1e-6) return 0;
  return Math.max(-0.8, Math.min(0.8, x / Math.max(d, 2)));
}

/**
 * Which loops play: the loudest `cap` that can be heard. One already playing
 * counts as a quarter louder, so two at about the same distance don't swap
 * back and forth every frame.
 */
export function chooseLoops(
  cands: { id: string; gain: number }[],
  playing: ReadonlySet<string>,
  cap = MAX_LOOPS,
): Set<string> {
  return new Set(
    cands
      .filter((c) => c.gain >= MIN_GAIN)
      .map((c) => ({ id: c.id, score: c.gain * (playing.has(c.id) ? 1.25 : 1) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, cap)
      .map((c) => c.id),
  );
}
