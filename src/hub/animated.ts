// Animated movers (DESIGN.md §10.5): models that come with clips (Kenney's
// mini characters, platformer figures, graveyard figures and cube pets) are
// cloned with their skeletons and played with an AnimationMixer. The clip
// follows what the mover does: idle, walk, sprint, jump, fall, talk.
// Figures and animals that come without clips get clips made here
// (`madeClips`): limb swings for models built from parts (the space kit's
// alien and astronauts), a waddle, bob and squash for one-piece models (the
// holiday figures). Vehicles keep the static, merged path in creatures.ts.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { Item } from "../catalog/schema";
import { loadGltf } from "./models";
import type { Movement } from "./movement";

/** Which clip set a model has: figures (walk/sprint/jump/fall) or pets (walk/run/eat/dance). */
export type Rig = "figure" | "pet";

export interface AnimatedModel {
  rig: Rig;
  /** Shared, scaled scene: clone it per mover. */
  template: THREE.Object3D;
  clips: THREE.AnimationClip[];
}

const FIGURE = ["idle", "walk", "sprint", "jump", "fall"];
const PET = ["idle", "walk", "run"];
/**
 * Every clip chooseClip can ask for. Models keep only these (npm run
 * slim-models, whose KEEP list a test holds equal to this).
 */
export const USED_CLIPS = [
  ...FIGURE,
  "emote-yes",
  "run",
  "eat",
  "dance",
  "gesture-positive",
  "sit",
  "holding-right",
  "pick-up",
  "interact-right",
  "attack-melee-right",
  "drive",
  "crouch",
];

const models = new Map<string, Promise<AnimatedModel | null>>();

/** The item's clips, or null when it has none we can use (then it stays static). */
export function loadAnimated(item: Item): Promise<AnimatedModel | null> {
  let p = models.get(item.id);
  if (!p) {
    p = loadGltf(item).then((gltf) => {
      const names = new Set(gltf.animations.map((a) => a.name));
      const rig: Rig | null = FIGURE.every((n) => names.has(n))
        ? "figure"
        : PET.every((n) => names.has(n))
          ? "pet"
          : null;
      if (rig) return { rig, template: rigify(gltf.scene) ?? gltf.scene, clips: gltf.animations };
      const made = item.category === "vehicle" ? null : madeClips(gltf.scene, item.category === "creature");
      return made && { rig: made.rig, template: rigify(gltf.scene) ?? gltf.scene, clips: made.clips };
    });
    p.catch(() => models.delete(item.id));
    models.set(item.id, p);
  }
  return p;
}

/**
 * Draw calls (§10.7): a model animated by moving its parts (cube pets: seven
 * parts) becomes one skinned mesh. Every node becomes a bone of the same
 * name, so the clips still find their targets, and each part's vertices
 * follow their own bone fully. Parts are merged per material: one draw per
 * material (the space kit's figures: six parts, five to seven materials).
 * Null when it doesn't apply (already skinned, or one part).
 */
export function rigify(template: THREE.Object3D): THREE.Object3D | null {
  const meshes: THREE.Mesh[] = [];
  let skinned = false;
  template.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned = true;
    else if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  if (skinned || meshes.length < 2 || meshes.some((m) => Array.isArray(m.material))) return null;
  template.updateMatrixWorld(true);

  const root = new THREE.Object3D();
  root.name = template.name;
  root.position.copy(template.position);
  root.quaternion.copy(template.quaternion);
  root.scale.copy(template.scale);
  const bones: THREE.Bone[] = [];
  const boneOf = new Map<THREE.Object3D, number>();
  const copy = (from: THREE.Object3D, to: THREE.Object3D) => {
    for (const c of from.children) {
      const b = new THREE.Bone();
      b.name = c.name;
      b.position.copy(c.position);
      b.quaternion.copy(c.quaternion);
      b.scale.copy(c.scale);
      to.add(b);
      boneOf.set(c, bones.length);
      bones.push(b);
      copy(c, b);
    }
  };
  copy(template, root);

  const toRoot = template.matrixWorld.clone().invert();
  const parts = meshes.map((m) => {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(toRoot.clone().multiply(m.matrixWorld));
    const n = g.getAttribute("position").count;
    const index = new Uint16Array(n * 4);
    const weight = new Float32Array(n * 4);
    const bone = boneOf.get(m)!;
    for (let i = 0; i < n; i++) {
      index[i * 4] = bone;
      weight[i * 4] = 1;
    }
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(index, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weight, 4));
    return g;
  });
  // Only what every part has, so they merge.
  const keep = ["position", "normal", "uv", "skinIndex", "skinWeight"].filter((name) =>
    parts.every((g) => g.getAttribute(name)),
  );
  for (const g of parts)
    for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
  // One group per material.
  const materials = [...new Set(meshes.map((m) => m.material as THREE.Material))];
  const byMaterial = materials.map((mat) =>
    mergeGeometries(parts.filter((_, i) => meshes[i]!.material === mat)),
  );
  const merged = byMaterial.every(Boolean)
    ? byMaterial.length === 1
      ? byMaterial[0]!
      : mergeGeometries(byMaterial as THREE.BufferGeometry[], true)
    : null;
  for (const g of parts) g.dispose();
  if (byMaterial.length > 1) for (const g of byMaterial) g?.dispose();
  if (!merged) return null;
  const mesh = new THREE.SkinnedMesh(merged, materials.length === 1 ? materials[0] : materials);
  mesh.name = "rigified";
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  return root;
}

/** What a mover is doing, for choosing its clip. */
export interface Doing {
  movement: Movement;
  onGround: boolean;
  /** Up speed. */
  vy: number;
  /** Forward speed. */
  v: number;
  /** Talking to another mover (speech bubble). */
  talking: boolean;
  /** Idle pets sometimes eat or dance instead of standing: chosen per idle spell. */
  idleVariant: string | null;
  /** Sitting on a seat (figures: their sit clip). */
  sitting?: boolean;
  /** Using something with a clip of its own (props.ts MACHINES `pose`: "crouch" at a fire). */
  pose?: string | null;
}

/** The clip for what a mover does, and how fast to play it. */
export function chooseClip(
  rig: Rig,
  d: Doing,
  has: (name: string) => boolean,
): { clip: string; speed: number } {
  if (rig === "figure") {
    if (d.sitting && has("sit")) return { clip: "sit", speed: 1 };
    if (d.pose && has(d.pose)) return { clip: d.pose, speed: 1 };
    if (d.talking) return { clip: has("emote-yes") ? "emote-yes" : "idle", speed: 1 };
    if (!d.onGround && d.movement !== "hop") return { clip: d.vy > 0.2 ? "jump" : "fall", speed: 1 };
    if (d.v > 1.5) return { clip: "sprint", speed: clampSpeed(d.v / 2.2) };
    if (d.v > 0.12) return { clip: "walk", speed: clampSpeed(d.v / 1.1) };
    return { clip: "idle", speed: 1 };
  }
  if (d.talking) {
    const g = has("gesture-positive") ? "gesture-positive" : "idle";
    return { clip: g, speed: 1 };
  }
  if (d.v > 1.4) return { clip: "run", speed: clampSpeed(d.v / 1.6) };
  // Fliers and swimmers flap and swim even when slow; others stand still.
  if (d.v > 0.12 || d.movement === "fly" || d.movement === "swim")
    return { clip: "walk", speed: clampSpeed(Math.max(d.v, 0.8) / 1.1) };
  if (d.idleVariant && has(d.idleVariant)) return { clip: d.idleVariant, speed: 1 };
  return { clip: "idle", speed: 1 };
}

const clampSpeed = (s: number) => Math.min(1.6, Math.max(0.6, s));

/** A clone of an animated model with its own mixer; cross-fades between clips. */
export class Animator {
  readonly object: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  clip: string | null = null;

  constructor(readonly model: AnimatedModel) {
    this.object = cloneSkinned(model.template);
    this.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        // Skinned bounds are from the bind pose; a moving limb must not be culled.
        m.frustumCulled = false;
      }
    });
    this.mixer = new THREE.AnimationMixer(this.object);
    for (const c of model.clips) this.actions.set(c.name, this.mixer.clipAction(c));
  }

  has = (name: string) => this.actions.has(name);

  play(name: string, speed = 1, fade = 0.2) {
    const next = this.actions.get(name);
    if (!next) return;
    next.timeScale = speed;
    if (next === this.current) return;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    this.current?.fadeOut(fade);
    this.current = next;
    this.clip = name;
  }

  update(dt: number) {
    this.mixer.update(dt);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.object);
  }
}

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

/** Keys of one loop: `n` evenly spaced times over `period`, the last equal to the first. */
const loopTimes = (period: number, n: number) => Array.from({ length: n + 1 }, (_, i) => (period * i) / n);

/** A node's turn: its rest pose, then turned `rx` about X and `rz` about Z at each key. */
function turnTrack(o: THREE.Object3D, times: number[], rx: number[], rz: number[]) {
  const q = new THREE.Quaternion();
  const values = times.flatMap((_, i) => {
    q.copy(o.quaternion)
      .multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_X, rx[i] ?? 0))
      .multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_Z, rz[i] ?? 0));
    return q.toArray();
  });
  return new THREE.QuaternionKeyframeTrack(`${o.name}.quaternion`, times, values);
}

/** A node moved up `dy` from its rest position at each key. */
function bobTrack(o: THREE.Object3D, times: number[], dy: number[]) {
  const values = times.flatMap((_, i) => [o.position.x, o.position.y + (dy[i] ?? 0), o.position.z]);
  return new THREE.VectorKeyframeTrack(`${o.name}.position`, times, values);
}

/** A node stretched `sy` tall (and thinner to match) at each key. */
function squashTrack(o: THREE.Object3D, times: number[], sy: number[]) {
  const values = times.flatMap((_, i) => {
    const y = sy[i] ?? 1;
    const xz = 1 / Math.sqrt(y);
    return [o.scale.x * xz, o.scale.y * y, o.scale.z * xz];
  });
  return new THREE.VectorKeyframeTrack(`${o.name}.scale`, times, values);
}

/** Height of a node's model in its parent's units. */
function heightOf(o: THREE.Object3D): number {
  const box = new THREE.Box3().setFromObject(o);
  const s = new THREE.Vector3(1, 1, 1);
  o.parent?.getWorldScale(s);
  return (box.max.y - box.min.y) / (s.y || 1);
}

/**
 * Clips for a figure or animal that has none (DESIGN.md §10.5). A model with
 * `armLeft`/`armRight`/`legLeft`/`legRight` parts swings them (the space
 * kit); a one-piece model rocks, bobs and squashes as a whole. Null when
 * there's nothing to move.
 */
export function madeClips(
  scene: THREE.Object3D,
  animal: boolean,
): { rig: Rig; clips: THREE.AnimationClip[] } | null {
  scene.updateMatrixWorld(true);
  const [armL, armR, legL, legR] = ["armLeft", "armRight", "legLeft", "legRight"].map((n) =>
    scene.getObjectByName(n),
  );
  if (armL && armR && legL && legR && legL.parent && legL.parent !== scene) {
    const root = legL.parent;
    const h = heightOf(root);
    // One clip: every part has a track in each, so cross-fades blend them all.
    const clip = (
      name: string,
      period: number,
      n: number,
      k: {
        arm?: number[];
        leg?: number[];
        armOut?: number[];
        legOut?: number[];
        bob?: number[];
        wave?: number[];
      },
    ) => {
      const t = loopTimes(period, n);
      const neg = (a?: number[]) => a?.map((v) => -v);
      const zero = t.map(() => 0);
      return new THREE.AnimationClip(name, period, [
        turnTrack(armL, t, k.arm ?? zero, neg(k.armOut) ?? zero),
        turnTrack(armR, t, neg(k.arm) ?? zero, k.wave ?? k.armOut ?? zero),
        turnTrack(legL, t, neg(k.leg) ?? zero, neg(k.legOut) ?? zero),
        turnTrack(legR, t, k.leg ?? zero, k.legOut ?? zero),
        bobTrack(
          root,
          t,
          (k.bob ?? zero).map((v) => v * h),
        ),
      ]);
    };
    const swing = (a: number) => [0, a, 0, -a, 0];
    const step = (b: number) => [0, b, 0, b, 0];
    return {
      rig: "figure",
      clips: [
        clip("idle", 2.4, 4, { armOut: [0.05, 0.1, 0.05, 0.1, 0.05], bob: [0, 0.008, 0, 0.008, 0] }),
        clip("walk", 0.7, 4, { leg: swing(0.6), arm: swing(0.5), bob: step(0.025) }),
        clip("sprint", 0.45, 4, { leg: swing(0.9), arm: swing(0.85), bob: step(0.04) }),
        clip("jump", 0.4, 1, { armOut: [2.5, 2.5], leg: [0.5, 0.5], legOut: [0.1, 0.1] }),
        clip("fall", 0.4, 1, { armOut: [1.3, 1.3], legOut: [0.25, 0.25] }),
        // Talking: waves.
        clip("emote-yes", 0.8, 4, { armOut: [0.1, 0.1, 0.1, 0.1, 0.1], wave: [2.5, 2.8, 2.5, 2.2, 2.5] }),
      ],
    };
  }

  let body: THREE.Object3D | undefined;
  scene.traverse((o) => {
    if (!body && (o as THREE.Mesh).isMesh) body = o;
  });
  if (!body) return null;
  const o = body;
  const h = heightOf(o);
  // Whole-body clips, rocking about the feet.
  const clip = (
    name: string,
    period: number,
    n: number,
    k: { rx?: number[]; rz?: number[]; bob?: number[]; sy?: number[] },
  ) => {
    const t = loopTimes(period, n);
    const zero = t.map(() => 0);
    return new THREE.AnimationClip(name, period, [
      turnTrack(o, t, k.rx ?? zero, k.rz ?? zero),
      bobTrack(
        o,
        t,
        (k.bob ?? zero).map((v) => v * h),
      ),
      squashTrack(o, t, k.sy ?? t.map(() => 1)),
    ]);
  };
  const swing = (a: number) => [0, a, 0, -a, 0];
  const step = (b: number) => [0, b, 0, b, 0];
  const breathe = { sy: [1, 1.025, 1, 1.025, 1] };
  const nod = { rx: [0, 0.14, 0, 0.14, 0], bob: step(0.03) };
  if (animal)
    return {
      rig: "pet",
      clips: [
        clip("idle", 2.6, 4, breathe),
        // Animals rock front to back, like a trot; faster and bigger when running.
        clip("walk", 0.6, 4, { rx: swing(0.07), bob: step(0.04), sy: [1, 0.97, 1, 0.97, 1] }),
        clip("run", 0.4, 4, { rx: swing(0.14), bob: step(0.08), sy: [1, 0.94, 1, 0.94, 1] }),
        clip("gesture-positive", 0.6, 4, nod),
      ],
    };
  return {
    rig: "figure",
    clips: [
      clip("idle", 2.6, 4, breathe),
      // Figures waddle side to side, a step on each foot.
      clip("walk", 0.6, 4, { rz: swing(0.12), bob: step(0.05) }),
      clip("sprint", 0.4, 4, { rz: swing(0.16), rx: [0.12, 0.12, 0.12, 0.12, 0.12], bob: step(0.08) }),
      clip("jump", 0.4, 1, { sy: [1.12, 1.12] }),
      clip("fall", 0.4, 1, { sy: [0.95, 0.95] }),
      clip("emote-yes", 0.6, 4, nod),
    ],
  };
}
