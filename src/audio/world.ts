// The world's sounds (DESIGN.md §10.10): engines, hums, animal calls, hops,
// paddles and voices, each from where its mover is. The listener sits between
// the camera and the point it looks at (mix.ts LISTENER): zoom in on a cow to
// hear it moo; what's at the edge of the screen, or far off, stays quiet.

import * as THREE from "three";
import type { Item } from "../catalog/schema";
import { audio } from "./context";
import { HEAR, LISTENER, MIN_GAIN, chooseLoops, falloff, panOf } from "./mix";
import { CALLS, LOOPS, MACHINES, STEPS, TALK, babble, radio, type MachineKind, type Recipe } from "./recipes";
import { play, startLoop, type Voice } from "./synth";
import { hash01, soundOf, type EntitySound } from "./voices";

/** A mover as the sound system sees it. */
export interface Emitter {
  /** Stays the same while the mover lives (its piece key). */
  id: string;
  item: Item;
  /** Where its middle is, in world units. */
  x: number;
  y: number;
  z: number;
  /** 0 standing still … 1 at full speed. */
  speed: number;
}

/** At most one animal call this often, anywhere: a farm mustn't be a din. */
const CALL_GAP = 2.5;
/** A call is only made if it would be heard at least this loud (far-off animals keep quiet). */
const CALL_MIN = 0.04;
/** All engines and hums (driving, hovering, buzzing), on top of each one's own level: a quarter (halved twice, DECISIONS 82, 84). */
const LOOP_VOL = 0.25;
/** What the news reader says (babbled: only the rhythm comes through). */
const NEWS = [
  "Good evening, and here is the news.",
  "A cat was seen on the roof of the castle today.",
  "The weather will be sunny with a few clouds.",
  "Is the giant cake still growing?",
  "The rocket is ready for launch on Tuesday.",
];
/** Hop landings (thump, boing): quiet, since many hop at once. */
const HOP_VOL = 0.35;
/** Seconds between paddle strokes. */
const STROKE = 1.1;
/** One-shots (calls, steps, talk) sounding at once, at most. */
const MAX_SHOTS = 3;

interface Live {
  voice: Voice;
  kind: string;
}

export class WorldSound {
  private loops = new Map<string, Live>();
  /** Seconds until each emitter's next call (animals, sirens). */
  private calls = new Map<string, number>();
  /** Seconds until each rowing boat's next stroke. */
  private strokes = new Map<string, number>();
  private profiles = new Map<string, EntitySound>();
  private gap = 0;
  /** Set when the sounds failed (a browser that refuses something): quiet from then on. */
  private broken = false;
  /** When the one-shots playing now will have ended (context time). */
  private shots: number[] = [];
  private v = new THREE.Vector3();
  private ear = new THREE.Vector3();
  /** The last sounds played, newest last (for the harness). */
  readonly recent: { id: string; what: string; gain: number }[] = [];

  /**
   * `target` is the point the camera looks at (the orbit controls' target);
   * without one, the camera itself is the listener.
   */
  constructor(
    private camera: THREE.Camera,
    private target?: THREE.Vector3,
  ) {}

  private profile(item: Item): EntitySound {
    let p = this.profiles.get(item.id);
    if (!p) this.profiles.set(item.id, (p = soundOf(item)));
    return p;
  }

  /** Loudness (from the listener) and pan (from the camera) of a point. */
  hear(x: number, y: number, z: number): { gain: number; pan: number; d: number } {
    const cam = this.camera.position;
    const ear = this.target ? this.ear.copy(this.target).lerp(cam, LISTENER) : cam;
    const d = Math.hypot(x - ear.x, y - ear.y, z - ear.z);
    const v = this.v.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    return { gain: falloff(d), pan: panOf(v.x, v.z), d };
  }

  /**
   * Every frame: the movers there are now, and the seconds since the last
   * frame. Never throws: a sound that fails mustn't stop the world (it runs
   * in the frame loop), and a loop half-made mustn't be tried again each
   * frame, piling up sounds that never stop. The world goes quiet instead.
   */
  update(emitters: readonly Emitter[], dt: number): void {
    this.guard(() => this.tick(emitters, dt));
  }

  /** Runs a piece of sound work; if it fails, the world's sounds go off (see update). */
  private guard(work: () => void) {
    if (this.broken) return;
    try {
      work();
    } catch (e) {
      this.broken = true;
      console.error("World sounds failed, and are off until the page is reloaded:", e);
      try {
        this.silence();
      } catch {
        /* nothing more to do */
      }
    }
  }

  private tick(emitters: readonly Emitter[], dt: number): void {
    const out = audio();
    if (!out) return this.silence();
    const { ctx, world } = out;
    this.camera.updateMatrixWorld();
    this.gap -= dt;

    const heard = emitters.map((e) => ({ e, p: this.profile(e.item), ...this.hear(e.x, e.y, e.z) }));

    // Loops: the loudest few, by distance and how hard they're going.
    const cands = heard
      .filter((h) => h.p.loop)
      .map((h) => {
        const spec = LOOPS[h.p.loop!];
        return { id: h.e.id, gain: h.gain * spec.level * (spec.idle + (1 - spec.idle) * h.e.speed) };
      });
    const keep = chooseLoops(cands, new Set(this.loops.keys()));
    for (const [id, live] of this.loops)
      if (!keep.has(id)) {
        live.voice.stop();
        this.loops.delete(id);
      }
    for (const h of heard) {
      if (!h.p.loop || !keep.has(h.e.id)) continue;
      let live = this.loops.get(h.e.id);
      if (!live) {
        const tune = 0.94 + hash01(h.e.id) * 0.12;
        live = { voice: startLoop(ctx, world, LOOPS[h.p.loop], tune), kind: h.p.loop };
        this.loops.set(h.e.id, live);
      }
      live.voice.set(h.e.speed, h.gain * LOOP_VOL, h.pan);
    }

    // Calls now and then (animals; sirens on the move), one at a time.
    const ids = new Set<string>();
    for (const h of heard) {
      const id = h.e.id;
      ids.add(id);
      const { call, every, step } = h.p;
      if (call && every) {
        const left = (this.calls.get(id) ?? every[0] * Math.random() + 2) - dt;
        if (left > 0) this.calls.set(id, left);
        else {
          this.calls.set(id, every[0] + Math.random() * (every[1] - every[0]));
          const moving = call !== "siren" || h.e.speed > 0.3;
          if (moving && this.gap <= 0 && h.gain >= CALL_MIN) {
            this.gap = CALL_GAP;
            this.shot(id, call, CALLS[call], h);
          }
        }
      }
      if (step?.on === "stroke") {
        if (h.e.speed < 0.3) this.strokes.delete(id);
        else {
          const left = (this.strokes.get(id) ?? STROKE * Math.random()) - dt;
          if (left > 0) this.strokes.set(id, left);
          else {
            this.strokes.set(id, STROKE);
            this.shot(id, step.kind, STEPS[step.kind], h);
          }
        }
      }
    }
    // Forget movers that are gone.
    for (const m of [this.calls, this.strokes]) for (const id of m.keys()) if (!ids.has(id)) m.delete(id);
  }

  /** A hopper or a jumping walker landed. */
  step(e: Emitter): void {
    this.guard(() => {
      // Hoppers have their own landing; a walker that jumped (up a block, off
      // a ledge) lands with a boing (figures) or a thump (animals).
      const own = this.profile(e.item).step;
      const kind =
        own?.on === "hop"
          ? own.kind
          : e.item.category === "character"
            ? ("boing" as const)
            : ("thump" as const);
      this.shot(e.id, kind, STEPS[kind], this.hear(e.x, e.y, e.z), 1, HOP_VOL);
    });
  }

  /** It says something (a speech bubble showed up). */
  talk(e: Emitter, text: string): void {
    this.guard(() => {
      const t = this.profile(e.item).talk;
      const h = this.hear(e.x, e.y, e.z);
      if ("call" in t) this.shot(e.id, t.call, CALLS[t.call], h);
      else if ("babble" in t) {
        const voice = babble(text, t.babble, Math.random);
        this.shot(e.id, t.radio ? "radio" : "babble", t.radio ? radio(voice) : voice, h);
      } else this.shot(e.id, t.sound, TALK[t.sound], h, t.pitch ?? 1);
    });
  }

  /**
   * A machine is being played (an arcade game, the prize wheel) or a TV is
   * on: its sound, from where it stands. `kind`: a MACHINES recipe, an animal
   * call or a step (a TV's animal programme, a cartoon's boing), or "news":
   * the news reader talking.
   */
  machine(id: string, kind: MachineKind | string, x: number, y: number, z: number): void {
    this.guard(() => {
      const recipe =
        kind === "news"
          ? babble(NEWS[Math.floor(Math.random() * NEWS.length)]!, 0.9, Math.random)
          : ((MACHINES as Record<string, Recipe>)[kind] ??
            (CALLS as Record<string, Recipe>)[kind] ??
            (STEPS as Record<string, Recipe>)[kind]);
      // A TV's sounds come out of a little speaker: quieter than the arcade.
      if (recipe) this.shot(id, kind, recipe, this.hear(x, y, z), 1, id.startsWith("tv@") ? 0.6 : 1);
    });
  }

  /** Plays a one-shot from where a mover is, if it can be heard and there's room. */
  private shot(
    id: string,
    what: string,
    recipe: Recipe,
    h: { gain: number; pan: number },
    pitch = 1,
    vol = 1,
  ) {
    const out = audio();
    if (!out || h.gain < MIN_GAIN) return;
    const { ctx } = out;
    this.shots = this.shots.filter((t) => t > ctx.currentTime);
    if (this.shots.length >= MAX_SHOTS) return;
    const g = ctx.createGain();
    g.gain.value = h.gain * vol;
    const pan = ctx.createStereoPanner();
    pan.pan.value = h.pan;
    g.connect(pan).connect(out.world);
    const end = play(ctx, g, recipe, pitch);
    this.shots.push(end);
    setTimeout(() => pan.disconnect(), (end - ctx.currentTime + 0.2) * 1000);
    this.recent.push({ id, what, gain: h.gain * vol });
    if (this.recent.length > 40) this.recent.shift();
  }

  /** Every loop off (sound turned off, or no movers). */
  private silence() {
    for (const live of this.loops.values()) live.voice.stop();
    this.loops.clear();
  }

  /** For the harness: the loops playing now and how loud. */
  debug(): { loops: { id: string; kind: string; level: number }[]; hear: number } {
    return {
      loops: [...this.loops].map(([id, l]) => ({ id, kind: l.kind, level: l.voice.level })),
      hear: HEAR,
    };
  }

  dispose(): void {
    this.silence();
    this.calls.clear();
    this.strokes.clear();
  }
}
