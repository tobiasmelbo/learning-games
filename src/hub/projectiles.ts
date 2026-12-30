/**
 * Shots from the ballista and the cannon (DECISIONS.md 101): a bolt flies
 * nearly straight, a cannonball in a low arc. A character in the way is hit
 * (creatures.ts knocks it along the shot); a wall or the ground stops it,
 * where it lies a moment and fades.
 */
import * as THREE from "three";
import { freeAir, type Collision } from "./physics";
import type { Attack, Side } from "./combat";

/** The ballista's bolt, the cannon's ball; a fighter's arrow or spell (DECISIONS.md 135). */
export type ShotKind = "bolt" | "ball" | "arrow" | "magic";

/** A fighter's shot: who shot it, for which side, and what it does. */
export interface ShotBy {
  key: string;
  side: Side;
  attack: Attack;
}

/** A shot leaving its machine: where from, which way (a unit vector, level), and the machine's cells (not hit). */
export interface Fired {
  key: string;
  kind: ShotKind;
  from: THREE.Vector3;
  dir: THREE.Vector3;
  /** The ballista's own bolt, to fly off (a copy; the one in the machine is hidden till it's reloaded). */
  model: THREE.Object3D | null;
  /** The machine's footprint, which the shot flies out of. */
  cells: { x0: number; x1: number; z0: number; z1: number; y: number };
  /** Shot by a fighter: only its foes are hit. */
  by?: ShotBy;
}

/**
 * Speed (cells a second), how fast it rises at first and falls, and how long
 * it flies at most (seconds). Far enough to cross a world (DECISIONS.md 126):
 * a bolt nearly straight (about 30 cells before it comes down), a
 * cannonball in a low arc (about 35; half a cell up at most, so it still
 * hits someone a few cells off). Each flies on till it hits someone,
 * a wall, a thing, a block or the ground, or leaves the world.
 */
const FLIGHT: Record<ShotKind, { speed: number; up: number; gravity: number; life: number }> = {
  bolt: { speed: 16, up: 0.15, gravity: 0.4, life: 8 },
  ball: { speed: 14, up: 1, gravity: 0.9, life: 8 },
  // Fighters' shots fly straight and not far: an arrow about 10 cells, a spell 7.
  arrow: { speed: 11, up: 0, gravity: 0, life: 0.9 },
  magic: { speed: 7, up: 0, gravity: 0, life: 1 },
};
/** A spell's glow, by side. */
const MAGIC_COLOUR: Record<Side, number> = { dark: 0xb64cff, light: 0x5ad1ff };
/** Below this, a shot that left the world is gone. */
const GONE_Y = -4;
/** Seconds a stopped shot lies before it's gone, fading over the last half. */
const LIE = 2.5;

interface Shot {
  fired: Fired;
  obj: THREE.Object3D;
  p: THREE.Vector3;
  v: THREE.Vector3;
  age: number;
  /** Seconds since it stopped (-1: flying). */
  stopped: number;
  /** What stopped it (for the checks in scripts/shots.mjs). */
  why: string;
  materials: THREE.Material[];
}

let ballGeometry: THREE.BufferGeometry | null = null;
let ballMaterial: THREE.MeshStandardMaterial | null = null;
let magicGeometry: THREE.BufferGeometry | null = null;

export class Projectiles {
  private shots: Shot[] = [];

  constructor(private parent: THREE.Object3D) {}

  get count(): number {
    return this.shots.length;
  }

  fire(f: Fired) {
    const spec = FLIGHT[f.kind];
    let obj: THREE.Object3D;
    if (f.model) obj = f.model;
    else if (f.kind === "magic") {
      magicGeometry ??= new THREE.IcosahedronGeometry(0.07, 1);
      obj = new THREE.Mesh(
        magicGeometry,
        new THREE.MeshBasicMaterial({
          color: MAGIC_COLOUR[f.by?.side ?? "light"],
          transparent: true,
          opacity: 0.9,
        }),
      );
      obj.position.copy(f.from);
    } else {
      ballGeometry ??= new THREE.IcosahedronGeometry(0.075, 1);
      ballMaterial ??= new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.5, metalness: 0.3 });
      obj = new THREE.Mesh(ballGeometry, ballMaterial);
      obj.position.copy(f.from);
    }
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = true;
    });
    // Its own materials, to fade it out at the end without fading every bolt.
    const materials: THREE.Material[] = [];
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const own = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => x.clone());
      m.material = Array.isArray(m.material) ? own : own[0]!;
      materials.push(...own);
    });
    this.parent.add(obj);
    const v = f.dir.clone().multiplyScalar(spec.speed);
    v.y = spec.up;
    this.shots.push({ fired: f, obj, p: obj.position.clone(), v, age: 0, stopped: -1, why: "", materials });
  }

  /**
   * Moves the shots. `hit` is asked at each step whether a mover is there
   * (it knocks it and says so); the shot then drops where it is.
   */
  step(
    dt: number,
    col: Collision | null,
    hit: (s: { p: THREE.Vector3; dir: THREE.Vector3; key: string; by?: ShotBy }) => boolean,
  ) {
    for (const s of this.shots) {
      if (s.stopped >= 0) {
        s.stopped += dt;
        const fade = Math.min(1, Math.max(0, (LIE - s.stopped) / (LIE / 2)));
        for (const m of s.materials) {
          m.transparent = true;
          m.opacity = fade;
        }
        continue;
      }
      s.age += dt;
      const spec = FLIGHT[s.fired.kind];
      // Small steps, so a fast bolt doesn't pass through a figure.
      const n = Math.max(1, Math.ceil((s.v.length() * dt) / 0.1));
      for (let i = 0; i < n && s.stopped < 0; i++) {
        const h = dt / n;
        s.v.y -= spec.gravity * h;
        s.p.addScaledVector(s.v, h);
        const dir = new THREE.Vector3(s.v.x, 0, s.v.z).normalize();
        if (hit({ p: s.p, dir, key: s.fired.key, by: s.fired.by })) {
          // Hit: it falls where it is (a spell is gone at once).
          s.v.set(dir.x * 0.5, 0, dir.z * 0.5);
          s.stopped = s.fired.kind === "magic" ? LIE - 0.15 : 0;
          s.why = "hit";
          break;
        }
        // Off the world's edge: it falls away and is gone.
        const out = { x: s.p.x, y: s.p.y - 0.04, z: s.p.z, r: 0.04, h: 0.08 };
        if (col && !col.inBounds(out)) {
          if (s.p.y < GONE_Y || s.age > spec.life) {
            s.stopped = LIE;
            s.why = "edge";
          }
          continue;
        }
        const c = s.fired.cells;
        // Its own machine doesn't stop it: with a margin, as the shot's
        // ball still reaches back into the machine's cell for a step after
        // it's out (it stopped there, now and then, DECISIONS.md 126).
        const m = 0.1;
        const inMachine =
          s.p.x >= c.x0 - m && s.p.x < c.x1 + m && s.p.z >= c.z0 - m && s.p.z < c.z1 + m && s.p.y < c.y + 2;
        const body = { x: s.p.x, y: s.p.y - 0.04, z: s.p.z, r: 0.04, h: 0.08 };
        const floor = col ? col.support(body, s.p.y) : 0;
        if (s.p.y <= floor + 0.04) {
          s.p.y = floor + (s.fired.kind === "ball" ? 0.075 : 0.03);
          s.stopped = 0;
          s.why = "ground";
        } else if (col && !inMachine && !freeAir(col, body)) {
          s.stopped = 0;
          s.why = "obstacle";
        } else if (s.age > spec.life) {
          s.stopped = 0;
          s.why = "life";
          // A fighter's arrow drops; a spell fizzles out.
          if (s.fired.kind === "arrow") s.v.set(s.v.x * 0.2, -2, s.v.z * 0.2);
        }
        if (s.stopped >= 0 && s.fired.kind === "magic") s.stopped = Math.max(s.stopped, LIE - 0.25);
      }
      s.obj.position.copy(s.p);
      // An arrow points the way it flies (the model lies along z); a spell flickers.
      if (s.fired.kind === "arrow" && s.stopped < 0) s.obj.rotation.set(0, Math.atan2(s.v.x, s.v.z), 0);
      if (s.fired.kind === "magic") s.obj.scale.setScalar(1 + Math.sin(s.age * 40) * 0.25);
      // A bolt points the way it flies.
      if (s.fired.kind === "bolt" && s.stopped < 0) {
        const flat = Math.hypot(s.v.x, s.v.z);
        const yaw = Math.atan2(s.v.z, s.v.x);
        const pitch = Math.atan2(s.v.y, flat);
        // (The ballista's bolt points along its own +x.)
        s.obj.quaternion.setFromEuler(new THREE.Euler(0, -yaw, pitch, "YZX"));
      }
    }
    // Gone after lying a while.
    this.shots = this.shots.filter((s) => {
      if (s.stopped < LIE) return true;
      s.obj.removeFromParent();
      for (const m of s.materials) m.dispose();
      return false;
    });
  }

  dispose() {
    for (const s of this.shots) {
      s.obj.removeFromParent();
      for (const m of s.materials) m.dispose();
    }
    this.shots = [];
  }
}
