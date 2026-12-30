// Wandering characters, creatures and vehicles (DESIGN.md §10.5), Minecraft
// style: each mover has a float position, a box and a velocity. It turns
// gradually toward a goal and walks forward; the world pushes back
// (physics.ts): it slides along walls, steps up small rises, jumps up one
// block, falls off ledges under gravity and is nudged apart from other movers.
// A conveyor carries whatever walks or hops on it slowly along its belt.
// Walkers and hoppers wander to random spots near home; cars and boats steer
// along road or water cells; flyers fly to random free spots in the air.
// Only the placement is saved.

import { WATER_Y } from "./terrain";
import * as THREE from "three";
import type { Item } from "../catalog/schema";
import type { World } from "../storage/schema";
import { facingYaw, loadPrepared, type Prepared } from "./models";
import { Animator, chooseClip, loadAnimated } from "./animated";
import { converse, dayPart, voiceOf, type Speaker } from "./chatter";
import { t } from "../i18n";
import { WorldSound, type Emitter } from "../audio/world";
import {
  LANE,
  STEP,
  driveRoute,
  lanePoint,
  pathTo,
  reachable,
  terrainAt,
  type Movement,
  type RouteStep,
} from "./movement";
import { Collision, GRAVITY, STEP as STEP_UP, freeAir, tryGround, type Body } from "./physics";
import type { HubScene } from "./scene";
import { HOLD_ARM, WEAPONS, gripOn, heldModel, loadHeld, type Held, type Weapon } from "./held";
import { LiveProps, MACHINES, RELEASE, isLive, type ArmPose } from "./props";
import { Projectiles, type ShotBy } from "./projectiles";
import {
  BYSTANDER_HP,
  COOLDOWN as STRIKE_COOLDOWN,
  DOWN,
  MAX_HP,
  REGEN,
  attackOf,
  foes,
  hurt,
  pickTarget,
  reach,
  sideOf,
  styleOf,
  type Attack,
  type Side,
  type Style,
} from "./combat";
import { groundAt } from "./ground";
import { addHeadlights, removeHeadlights, setHeadlights } from "./headlights";
import { WorldIndex, footprint, type Cell, type Dir } from "./world";

/**
 * How far back and forward a model's legs and body reach (its z, scaled model
 * space), leaving out the head and anything worn on it: what it lies on, asleep.
 */
const backs = new WeakMap<Prepared, { min: number; max: number }>();
function backOf(prep: Prepared): { min: number; max: number } {
  let got = backs.get(prep);
  if (got) return got;
  const lo = prep.box.min.y + 0.15 * (prep.box.max.y - prep.box.min.y);
  const hi = prep.box.min.y + 0.55 * (prep.box.max.y - prep.box.min.y);
  let min = Infinity;
  let max = -Infinity;
  const v = new THREE.Vector3();
  for (const part of prep.parts) {
    const pos = part.geometry.getAttribute("position");
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(part.local);
      if (v.y < lo || v.y > hi) continue;
      min = Math.min(min, v.z);
      max = Math.max(max, v.z);
    }
  }
  got = min <= max ? { min, max } : { min: prep.box.min.z, max: prep.box.max.z };
  backs.set(prep, got);
  return got;
}

/** Top speed, cells per second. */
const SPEED: Record<Movement, number> = { walk: 1.1, hop: 1.3, fly: 1.6, drive: 2.4, sail: 0.9, swim: 1.0 };
/** Turning speed, radians per second. */
const TURN: Record<Movement, number> = { walk: 6, hop: 6, fly: 3, drive: 2.2, sail: 1.2, swim: 3 };
const ACCEL = 3;
/** How fast a conveyor carries what stands on it, cells per second: faster than walking (1.1), DECISIONS.md 127. */
const BELT_SPEED = 1.8;
/** How far from home a mover wanders. */
const RADIUS = 5;
/** Give up on a goal after this long without getting closer. */
const STUCK = 1.2;
/** Speech bubbles (§10.5): how long a chat lasts, the wait before the next one, how many at once. */
const TALK = 2.6;
const COOLDOWN = 12;
const MAX_BUBBLES = 4;
/** The second speaker answers after this long. */
const REPLY_DELAY = 0.8;
/** How often a figure choosing where to go walks over to play a machine nearby (arcade games…). */
const PLAY_CHANCE = 0.3;
/** How long a game lasts, seconds (props.ts MACHINES `time` for others). */
const PLAY_TIME: [number, number] = [5, 9];
/** A two-player table (DECISIONS.md 99): seconds the first waits for a second, and how near (cells) a passer-by is called from. */
const PAIR_WAIT = 18;
const PAIR_CALL = 6;
/**
 * A robot arm (DECISIONS.md 102) lifts a figure standing beside it onto a
 * conveyor beside it: it reaches down to its head, grips, lifts, turns, lowers
 * it onto the belt, lets go and straightens up. Seconds for each stage.
 */
const ARM_TIME = { reach: 1.3, grip: 0.4, lift: 1.0, swing: 1.1, lower: 0.9, drop: 0.4, back: 1.3 } as const;
type ArmStage = keyof typeof ARM_TIME;
interface ArmJob {
  m: Mover;
  stage: ArmStage;
  t: number;
  from: ArmPose;
  to: ArmPose;
  /** Where it puts the figure: the middle of the belt's cell, on its top. */
  belt: THREE.Vector3;
}
const ARM_REST: ArmPose = { yaw: 0, b1: 0, b2: 0, grip: 0 };
/** Chance an arm with someone beside it and a belt to put them on starts (checked every few seconds). */
const ARM_CHANCE = 0.6;

const SHIP_DECK: [number, number, number, number][] = [
  [0.3, 0.84, 0.22, -Math.PI / 2],
  [-0.3, 0.84, -0.12, Math.PI / 2],
];
/** Seconds a ship with deck seats waits once its helmsman is aboard, for more to join; how near they're called from. */
const GATHER = 7;
const GATHER_CALL = 8;

/**
 * Boats with a crew (DECISIONS.md 103): they wait moored until a character
 * boards; it rows (or stands at the helm) for a while, then the boat makes
 * for a shore and lets it off. Where it sits or stands (boat model space,
 * world-sized; the bow is +z), which way it faces, its clip, and if it rows.
 */
const CREW: Readonly<
  Record<
    string,
    {
      seat: [number, number, number];
      yaw: number;
      pose: string | null;
      row: boolean;
      /** Seats for extra crew who sit on deck (DECISIONS.md 139): where (as `seat`) and the way they face. */
      deck?: [number, number, number, number][];
    }
  >
> = {
  "tech.canoe": { seat: [0, 0.02, 0], yaw: 0, pose: "drive", row: true },
  // Rowers face the stern; the oarlocks are just aft of the middle.
  "tech.rowboat": { seat: [0, 0.13, -0.08], yaw: Math.PI, pose: "drive", row: true },
  "tech.rowboat_large": { seat: [0, 0.13, -0.12], yaw: Math.PI, pose: "drive", row: true },
  // At the helm: behind the wheel, on the raised deck at the stern (model y 3.5, wheel at z -2.45; scale 0.4).
  // Two more sit on the main deck (model y 2.1) between the masts, facing in.
  "fantasy.sailing_ship": { seat: [0, 1.4, -1.25], yaw: 0, pose: null, row: false, deck: SHIP_DECK },
  "fantasy.pirate_ship": { seat: [0, 1.4, -1.25], yaw: 0, pose: null, row: false, deck: SHIP_DECK },
};
/** Chance a figure goes to board a waiting boat when it picks what to do; seconds it's out on the water. */
const BOARD_CHANCE = 0.08;
/**
 * Chance a figure goes to stand by a robot arm with a belt beside it, to be
 * lifted on (DECISIONS.md 128), and seconds it waits there. Without it a
 * figure hardly ever stood still beside an arm when the arm looked.
 */
const ARM_GO_CHANCE = 0.25;
const ARM_WAIT = 6;
const CREW_TIME: [number, number] = [25, 45];
const STROKE_AXIS = new THREE.Vector3(1, 0, 0);

/** How fast a shot knocks a character along (cells a second, slowing). */
const KNOCK = 3.2;
/** Chances a figure goes to take a weapon from a rack, or to make one at an anvil, when it picks what to do next. */
const TAKE_CHANCE = 0.12;
const FORGE_CHANCE = 0.1;
/** Seconds a figure carries a weapon about before it takes it back. */
const CARRY: [number, number] = [25, 45];
/** How far out from a two-player table's middle its players stand (cells; its ends are at 0.5). */
const PAIR_REACH = 0.8;

/** Figures: a machine it is walking to (or using), and where it faces to use it. */
/** Why a figure goes to a machine (DECISIONS.md 100). */
type Job = "play" | "sleep" | "take" | "return" | "forge";

/** A two-player table's end: its middle, and the way out to that end (a cell step). */
interface PairEnd {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/** Where a player stands at a table's end: clear of its cell for its size. */
const pairSpot = (e: PairEnd, m: Mover) => {
  const r = Math.max(PAIR_REACH, 0.5 + m.body.r + 0.03);
  return { x: e.x + e.dx * r, z: e.z + e.dz * r };
};

interface Visit {
  key: string;
  yaw: number;
  playing: boolean;
  /** To play (or sit, or watch); to sleep; to take a weapon, put one back, or make one. */
  job: Job;
  /** Two-player tables: the other player (coming, waiting or playing), */
  mate?: Mover | null;
  /** it joins one who waits (not the one waiting), */
  join?: boolean;
  /** seconds the one at the table has waited (counts on while the other comes), */
  wait?: number;
  /** seconds to its next look round for a player and its next ⏳, */
  look?: number;
  /** the table's middle and the way to the other's end, */
  other?: PairEnd;
  /** and it won. */
  win?: boolean;
}
/** The dance: seconds per beat (the machine's beat is 0.3 s; every other one). */
const BEAT = 0.6;
/** How often an animal choosing where to go heads for a catapult or trebuchet nearby, to be thrown. */
const LAUNCH_CHANCE = 0.25;
/** Chance a figure goes to bed when it picks what to do next: by day (a nap), and at night. */
const SLEEP_CHANCE: [number, number] = [0.04, 0.45];
/** Chance a walker or hopper heads for a spring nearby, to bounce on it (DECISIONS.md 90). */
const SPRING_CHANCE = 0.2;
/** Seconds: climbing into the bucket, then sitting in it before it fires. */
const BOARD_TIME = 0.55;
const SIT_TIME = 0.6;

interface Mover {
  pieceKey: string;
  item: Item;
  movement: Movement;
  prep: Prepared;
  group: THREE.Group;
  home: Cell;
  body: Body;
  /** How far its nose reaches ahead of the body's middle (long animals reach past the box). */
  front: number;
  /** Height it is drawn at: eases up a step (onto a conveyor) instead of popping. */
  shownY: number;
  vy: number;
  onGround: boolean;
  /** Forward speed. */
  v: number;
  yaw: number;
  /** Where it is heading: waypoints first, the last one is the goal. */
  goal: { x: number; y: number; z: number }[];
  /** Vehicles: the last cell of the route so far, its way out not chosen yet (§10.5). */
  tail: RouteStep | null;
  idle: number;
  best: number;
  stuck: number;
  phase: number;
  /** Models with clips play them (animated.ts); null: a static model. */
  anim: Animator | null;
  /** Pets: eat or dance during this idle spell, or just stand. */
  idleVariant: string | null;
  moving: boolean;
  /** Seconds left of a chat (stands still, faces `partner`). */
  talk: number;
  /** Seconds until it may chat again. */
  cooldown: number;
  /** Bounces in a row on a spring; and how many before it jumps off. */
  bounces: number;
  bouncesMax: number;
  partner: Mover | null;
  /** Its home cell marker and the line from there to where it is (shown while building). */
  home3d: THREE.Group;
  /** Its speech bubble: text, seconds until it shows, seconds it stays; `quiet`: no voice (an emoji). */
  say: {
    text: string;
    delay: number;
    left: number;
    el: HTMLDivElement | null;
    quiet?: boolean;
    /** Seconds shown so far (for the fade in). */
    age?: number;
    /** A later line in the same conversation: after `delay` more seconds, shown `left` seconds. */
    then?: { text: string; delay: number; left: number };
  } | null;
  /** Figures: a machine it is walking to (or playing), and where it faces to play. */
  visit: Visit | null;
  /** Hops left of a cheer (won at air hockey). */
  hops?: number;
  /** A weapon it's carrying (DECISIONS.md 100): seconds before it takes it back, and failed tries to. */
  carry?: { kind: Weapon; left: number; tries: number } | null;
  /** Crewed boats (DECISIONS.md 103). A figure: the boat it's in, or the one it walks to board (and the shore cell it boards from). */
  aboard?: Mover | null;
  board?: { boat: Mover; land: { x: number; y: number; z: number }; deck?: boolean } | null;
  /** On deck, not at the helm: which of its boat's deck seats (DECISIONS.md 139). */
  seat?: number;
  /** A boat: who's in it, who's coming to board, seconds it sails on, and the shore cell it heads for to let them off. */
  crew?: Mover | null;
  /** A ship: who sits on its deck, and seconds it still waits for more to join. */
  extra?: Mover[];
  gather?: number;
  boarding?: Mover | null;
  crewT?: number;
  landing?: { x: number; y: number; z: number } | null;
  /** Held up by a robot arm (DECISIONS.md 102): the arm moves it. */
  lift?: string | null;
  /** Going to (or waiting by) a robot arm to be lifted: its key, and seconds left. */
  armWait?: { key: string; left: number } | null;
  /** Hit by a shot (DECISIONS.md 101): pushed along it this fast, for this long. */
  knock?: { vx: number; vz: number; t: number } | null;
  /** Fighting (DECISIONS.md 135): every figure has health; only those on a side fight. */
  fight?: Fight;
  /** What's in its hand now (a weapon, or the smith's hammer). */
  held?: { kind: Held; obj: THREE.Object3D } | null;
  /** Figures: dancing on a dance machine's pad (DECISIONS.md 89). */
  dance: Dance | null;
  /** Animals: a catapult ride (DECISIONS.md 87), from walking up to it to landing. */
  ride: Ride | null;
}

interface Dance {
  key: string;
  stage: "on" | "dance" | "off";
  t: number;
  /** Seconds of dancing left. */
  left: number;
  /** Where it stood before hopping on, and the pad. */
  from: THREE.Vector3;
  pad: THREE.Vector3;
  /** Facing the machine's screen; or, sitting, away from the seat's back. */
  yaw: number;
  /** Sitting on a seat (DECISIONS.md 90), not dancing. */
  sit: boolean;
  /** Lying down asleep in a bed or a tent (DECISIONS.md 97). */
  lie: boolean;
  /** Seconds to the next 💤. */
  zz?: number;
}

interface Ride {
  key: string;
  stage: "walk" | "board" | "sit" | "fly";
  t: number;
  /** Boarding and flying: where it starts, where it ends up, how long, how high. */
  from: THREE.Vector3;
  to: THREE.Vector3;
  dur: number;
  arc: number;
}

/** In a catapult's bucket or flying from it: not pushed about by the others. */
/** A figure's fighting state (DECISIONS.md 135). */
interface Fight {
  side: Side | null;
  style: Style;
  hp: number;
  max: number;
  /** Whom it's after. */
  target: Mover | null;
  /** Seconds to its next look round for a foe, to its next blow, since it was last hit. */
  scan: number;
  cool: number;
  calm: number;
  /** Seconds of the swing (or the shot) still showing. */
  swing: number;
  /** Seconds since it was knocked out (-1: up). */
  down: number;
  /** Manning a ballista or cannon (DECISIONS.md 140): its key, and the foe it's turned on. */
  gun: { key: string; foe: Mover } | null;
  /** Seconds since it came back (the pop-in), or -1. */
  back: number;
  /** Its health bar over its head (shown while hurt). */
  bar: HTMLElement | null;
  /** Whether it saw its foe at the last look (every LOOK s), and for how long it hasn't. */
  inSight: boolean;
  look: number;
  unseen: number;
}
/** Seconds between looks at the foe; how long a foe out of sight is still chased (DECISIONS.md 137). */
const LOOK = 0.25;
const MEMORY = 4;
/**
 * A fighter this near a loaded ballista or cannon (cells, to its middle)
 * mans it when a foe is in its sights: further off than the first, nearer
 * than the second (DECISIONS.md 140).
 */
const SIEGE_NEAR = 2.5;
const SIEGE_RANGE: [number, number] = [3, 12];
/** Steps a fighter's way to its foe may take, at most. */
const PATH_STEPS = 16;

const newFight = (item: Item): Fight | undefined => {
  if (item.category !== "character") return undefined;
  const side = sideOf(item.id);
  const style = styleOf(item.id);
  const max = side ? MAX_HP[style] : BYSTANDER_HP;
  return {
    side,
    style,
    hp: max,
    max,
    target: null,
    scan: Math.random(),
    cool: 0,
    calm: 99,
    swing: 0,
    down: -1,
    gun: null,
    back: -1,
    bar: null,
    inSight: false,
    look: 0,
    unseen: 0,
  };
};
/** Where a figure's eyes are, for sight lines. */
const eye = (m: Mover | { body: Body }) => ({ x: m.body.x, y: m.body.y + m.body.h * 0.8, z: m.body.z });
/** Knocked out: lying there, or gone till it's back home. */
const isDown = (m: Mover) => (m.fight?.down ?? -1) >= 0;
/** Fighting someone just now. */
const fighting = (m: Mover) => !!m.fight?.target;
/** Melee fighters hang on to a weapon this much longer (they need it). */
const FIGHTER_CARRY = 4;
/** A fighter goes for a weapon this often when it has none (else TAKE_CHANCE). */
const FIGHTER_TAKE = 0.4;

const riding = (m: Mover) => (!!m.ride && m.ride.stage !== "walk") || !!m.dance || !!m.aboard;

const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Size while popping back in after a knock-out: 0 → a little over 1 → 1 in 0.45 s. */
const popIn = (t: number) => {
  const u = Math.min(1, t / 0.45);
  return u >= 1 ? 1 : 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;
};

const Y_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Fades a figure out (DECISIONS.md 138): `k` 1 is as it is, 0 gone. Its
 * materials are shared with every other figure of its kind, so while it
 * fades its meshes wear see-through copies of their own (made once, kept
 * on the mesh), and their own again once it's whole.
 */
function fade(group: THREE.Object3D, k: number) {
  if (k >= 1 && !group.userData.faded) return;
  group.userData.faded = k < 1;
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const u = mesh.userData as { solid?: THREE.Material | THREE.Material[]; ghost?: THREE.Material[] };
    if (k >= 1) {
      if (u.solid) mesh.material = u.solid;
      mesh.castShadow = true;
      return;
    }
    if (!u.ghost) {
      u.solid = mesh.material;
      u.ghost = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
        const g = m.clone();
        g.transparent = true;
        return g;
      });
    }
    mesh.material = Array.isArray(u.solid) ? u.ghost : u.ghost[0]!;
    for (const g of u.ghost) g.opacity = k;
    mesh.castShadow = k > 0.5;
  });
}

export class Creatures {
  private movers = new Map<string, Mover>();

  /** How many movers are alive (debug overlay). */
  get count(): number {
    return this.movers.size;
  }
  private col: Collision | null = null;
  /** Where speech bubbles go (an HTML layer over the canvas); none: no chats. */
  layer: HTMLElement | null = null;
  private root = new THREE.Group();
  /** Home markers of all movers: visible while building (`showHomes`). */
  private homes = new THREE.Group();
  /** Bumped by every sync and by dispose. */
  private gen = 0;
  /** What they sound like, heard from near where the camera looks (§10.10). */
  readonly sound: WorldSound;
  /** Robot arms at work, their joints now, and seconds till each looks for someone again. */
  private armJobs = new Map<string, ArmJob>();
  private armPoses = new Map<string, ArmPose>();
  private armCool = new Map<string, number>();
  /** Bolts and cannonballs in flight (projectiles.ts). */
  private shots: Projectiles;
  /** Props that move (a gate, the planet hologram, arcade machines…): props.ts. */
  readonly props: LiveProps;
  /** The first sync is done: movers added after it were just placed. */
  private synced = false;

  constructor(
    private scene: HubScene,
    private lookup: (id: string) => Item | undefined,
  ) {
    this.sound = new WorldSound(scene.camera, scene.controls.target);
    this.props = new LiveProps(scene, lookup);
    this.shots = new Projectiles(scene.scene);
    scene.scene.add(this.root);
    this.homes.visible = false;
    scene.scene.add(this.homes);
    scene.onTick = (dt) => this.tick(dt);
    scene.skipItem = (item) => !!item.movement || isLive(item);
    scene.extraPickables = () => [
      ...[...this.movers.values()].map((m) => m.group),
      ...this.props.pickables,
      // Raycasts ignore visibility: offer the markers only while they show.
      ...(this.homes.visible ? [...this.movers.values()].map((m) => m.home3d.children[0]!) : []),
    ];
  }

  /** Matches movers to the world's pieces: keeps existing ones, adds new, drops removed. */
  async sync(world: World) {
    // A newer sync (or dispose) makes this one stale: it must not add movers
    // for a world that has moved on (e.g. a creature placed and undone at once).
    const gen = ++this.gen;
    const col = new Collision(new WorldIndex(world, this.lookup));
    this.col = col;
    const seen = new Set<string>();
    const fresh: Mover[] = [];
    const props = this.props.sync(world);
    await Promise.all(
      world.pieces.map(async (p, i) => {
        const item = this.lookup(p.item);
        if (!item?.movement) return;
        const pk = `${p.item}@${p.x},${p.y},${p.z}`;
        seen.add(pk);
        const old = this.movers.get(pk);
        if (old) {
          // The world changed: keep going, physics settles it (it falls if its ground went away).
          old.group.userData.piece = i;
          old.home3d.children[0]!.userData.piece = i;
          old.onGround = false;
          // Its ground was painted away from under it, or turned into the wrong kind (water under
          // a cow, land under a boat, where it could never move again): back home (a piece's own
          // cell always has ground of the right kind).
          if (
            old.movement !== "fly" &&
            (!col.inBounds(old.body) ||
              tryGround(col, old.body, { ...old.body, y: col.support(old.body) }, old.movement, false) ===
                "no")
          ) {
            const [fw, , fd] = footprint(item, p.rot);
            Object.assign(old.body, { x: p.x + fw / 2, z: p.z + fd / 2 });
            old.body.y = col.support(old.body);
            old.goal = [];
            old.tail = null;
            old.v = 0;
            this.leaveMachine(old);
            this.leaveRide(old);
            this.place(old, 0, 0);
          }
          return;
        }
        const prep = await loadPrepared(item).catch(() => null);
        const model = prep ? await loadAnimated(item).catch(() => null) : null;
        if (!prep || gen !== this.gen || this.movers.has(pk)) return;
        const group = new THREE.Group();
        const anim = model ? new Animator(model) : null;
        if (anim) {
          group.add(anim.object);
          anim.play("idle", 1, 0);
          anim.update(Math.random() * 2); // not all in step
        } else
          for (const part of prep.parts) {
            const m = new THREE.Mesh(part.geometry, part.material);
            m.applyMatrix4(part.local);
            m.castShadow = true;
            group.add(m);
          }
        group.userData.piece = i;
        if (item.movement === "drive") addHeadlights(group, prep, item);
        const size = prep.box.getSize(new THREE.Vector3());
        const [fw, , fd] = footprint(item, p.rot);
        const body: Body = {
          x: p.x + fw / 2,
          y: p.y,
          z: p.z + fd / 2,
          r: clamp(Math.min(size.x, size.z) / 2, 0.12, 0.45),
          h: clamp(size.y, 0.2, 2.5),
        };
        body.y = col.support(body);
        const mover: Mover = {
          pieceKey: pk,
          item,
          movement: item.movement,
          prep,
          group,
          home: { x: p.x, y: p.y, z: p.z },
          body,
          front: clamp(size.z / 2, body.r, 0.6),
          shownY: body.y,
          vy: 0,
          onGround: true,
          v: 0,
          yaw: (-p.rot * Math.PI) / 2,
          goal: [],
          tail: null,
          idle: Math.random() * 2,
          best: Infinity,
          stuck: 0,
          phase: Math.random() * 6,
          anim,
          idleVariant: null,
          moving: false,
          talk: 0,
          cooldown: 3 + Math.random() * 5,
          bounces: 0,
          bouncesMax: 1,
          partner: null,
          say: null,
          visit: null,
          dance: null,
          ride: null,
          fight: newFight(item),
          home3d: homeMarker(item, p.rot, { x: p.x, y: p.y, z: p.z }, i),
        };
        this.homes.add(mover.home3d);
        this.place(mover, 0, 0);
        this.root.add(group);
        this.movers.set(pk, mover);
        fresh.push(mover);
      }),
    );
    await props;
    if (gen !== this.gen) return;
    // Props that move keep the frames coming (the loop stops when nothing does).
    this.scene.render();
    // Just placed: it says hello, so you hear what it sounds like (not a
    // whole world's worth at once, as when another world opens).
    if (this.synced && fresh.length <= 2) for (const m of fresh) this.sound.talk(this.emitter(m), "Hello!");
    this.synced = true;
    for (const [pk, m] of this.movers)
      if (!seen.has(pk)) {
        this.leaveMachine(m);
        this.leaveRide(m);
        removeHeadlights(m.group);
        m.anim?.dispose();
        this.homes.remove(m.home3d);
        disposeMarker(m.home3d);
        m.say?.el?.remove();
        m.fight?.bar?.remove();
        for (const o of this.movers.values()) {
          if (o.partner === m) o.partner = null;
          if (o.fight?.target === m) o.fight.target = null;
        }
        this.root.remove(m.group);
        this.movers.delete(pk);
      }
    this.scene.render();
  }

  // --- choosing where to go ---

  private plan(m: Mover) {
    const col = this.col!;
    const b = m.body;
    const size = col.index.world.size;
    const near = () => ({
      x: clamp(m.home.x + 0.5 + (Math.random() * 2 - 1) * RADIUS, b.r, size.x - b.r),
      z: clamp(m.home.z + 0.5 + (Math.random() * 2 - 1) * RADIUS, b.r, size.z - b.r),
    });
    switch (m.movement) {
      case "walk":
      case "hop": {
        if (m.carry) {
          // Carrying a weapon (DECISIONS.md 100): walks about with it, then
          // takes it back to a rack. No rack with room after a few tries: it
          // puts it away.
          if (m.carry.left <= 0 && !this.goPlay(m, { job: "return" })) {
            if (++m.carry.tries >= 4) m.carry = null;
            else m.carry.left = 6;
          }
          if (m.visit) break;
        } else if (this.devCalm) {
          // (Dev/test: no going off to use things of its own accord.)
        } else if (m.item.category === "character") {
          // A figure sometimes goes to bed (likely at night, now and then a nap
          // by day), for a weapon, to the anvil, or to play a machine nearby.
          const sleepy = SLEEP_CHANCE[0] + (SLEEP_CHANCE[1] - SLEEP_CHANCE[0]) * this.scene.nightGlow;
          if (Math.random() < sleepy && this.goPlay(m, { job: "sleep" })) break;
          const fighter = m.fight?.side && m.fight.style === "melee";
          if (Math.random() < (fighter ? FIGHTER_TAKE : TAKE_CHANCE) && this.goPlay(m, { job: "take" }))
            break;
          if (Math.random() < FORGE_CHANCE && this.goPlay(m, { job: "forge" })) break;
          if (Math.random() < BOARD_CHANCE && this.goBoard(m)) break;
          if (Math.random() < ARM_GO_CHANCE && this.goArm(m)) break;
          if (Math.random() < PLAY_CHANCE && this.goPlay(m)) break;
        }
        // An animal or a figure sometimes goes to be thrown by a catapult.
        if (!this.devCalm && !m.carry && Math.random() < LAUNCH_CHANCE && this.goLaunch(m)) break;
        // Or to bounce on a spring.
        if (!this.devCalm && !m.carry && Math.random() < SPRING_CHANCE && this.goSpring(m)) break;
        // Like a Minecraft mob: pick a spot nearby and head straight for it.
        const p = near();
        m.goal = [{ x: p.x, y: b.y, z: p.z }];
        break;
      }
      case "fly": {
        for (let tries = 0; tries < 10; tries++) {
          const p = near();
          const to = { ...b, x: p.x, z: p.z, y: Math.min(size.y - b.h, m.home.y + 1 + Math.random() * 2.5) };
          if (this.flyClear(b, to)) {
            m.goal = [{ x: to.x, y: to.y, z: to.z }];
            break;
          }
        }
        break;
      }
      case "drive": {
        // Cars follow the road in their lane, on and on (extended in step()).
        const here = { x: Math.floor(b.x), y: Math.floor(b.y + 1e-3), z: Math.floor(b.z) };
        const route = driveRoute(col.index, here, headingOf(m.yaw), 6);
        if (!route.length) break;
        m.tail = route.pop()!;
        m.goal = route.map((s) => ({ ...lanePoint(s), y: s.cell.y }));
        if (!m.goal.length) this.extend(m);
        break;
      }
      default: {
        // A boat with a crew: moored till someone boards; out a while, then to a shore.
        if (CREW[m.item.id]) {
          // Its crew (or the one coming) was taken away: free again.
          if (m.crew && (m.crew.aboard !== m || this.movers.get(m.crew.pieceKey) !== m.crew)) m.crew = null;
          m.extra = (m.extra ?? []).filter((c) => c.aboard === m && this.movers.get(c.pieceKey) === c);
          // The helmsman's gone: one from the deck takes the wheel.
          if (!m.crew && m.extra.length) {
            m.crew = m.extra.shift()!;
            m.crew.seat = undefined;
          }
          if (
            m.boarding &&
            (m.boarding.board?.boat !== m || this.movers.get(m.boarding.pieceKey) !== m.boarding)
          )
            m.boarding = null;
          if (!m.crew) {
            m.idle = 2;
            break;
          }
          if ((m.crewT ?? 0) <= 0 && !m.landing) {
            if (this.goShore(m)) break;
            m.crewT = 8; // no shore in reach: on a while, and try again
          }
        }
        // Boats: anywhere on connected water.
        const here = { x: Math.floor(b.x), y: Math.floor(b.y + 1e-3), z: Math.floor(b.z) };
        const options = [...reachable(col.index, here, m.movement, RADIUS).values()].filter(
          (path) =>
            path.length &&
            Math.abs(path.at(-1)!.x - m.home.x) <= RADIUS &&
            Math.abs(path.at(-1)!.z - m.home.z) <= RADIUS,
        );
        if (!options.length) break;
        const path = options[Math.floor(Math.random() * options.length)]!;
        const jitter = 0.2;
        m.goal = path.map((c) => ({
          x: c.x + 0.5 + (Math.random() * 2 - 1) * jitter,
          y: c.y,
          z: c.z + 0.5 + (Math.random() * 2 - 1) * jitter,
        }));
      }
    }
    m.best = Infinity;
    m.stuck = 0;
  }

  /**
   * Heads for a free machine near home: to stand a little in front of it
   * (the cell it faces), then play (startPlay). False if there's none.
   */
  private goPlay(m: Mover, { only, job = "play" }: { only?: string; job?: Job } = {}): boolean {
    const index = this.col!.index;
    const y = Math.round(m.body.y);
    // Weapons go in a figure's right hand: only figures with one take or make them.
    if ((job === "take" || job === "forge") && !m.anim?.object.getObjectByName("arm-right")) return false;
    // Archers keep their bows, wizards their spells (DECISIONS.md 135).
    if (job === "take" && m.fight?.side && m.fight.style !== "melee") return false;
    // Near home; a weapon goes back to a rack near where it is now.
    const at =
      job === "return" ? { x: m.body.x, y, z: m.body.z } : { x: m.home.x + 0.5, y, z: m.home.z + 0.5 };
    const options = this.props.freeMachines(at, RADIUS, job === "sleep").filter((l) => {
      if (only && l.item.id !== only) return false;
      const spec = MACHINES[l.item.id];
      const fits =
        job === "take"
          ? spec?.rack && this.props.rackHas(l.key, "weapon")
          : job === "return"
            ? spec?.rack && this.props.rackHas(l.key, "room")
            : job === "forge"
              ? spec?.forge &&
                this.props.racksNear({ x: l.piece.x + 0.5, y, z: l.piece.z + 0.5 }, RADIUS, "room").length > 0
              : !spec?.rack && !spec?.forge;
      if (!fits) return false;
      const ok = (c: { x: number; z: number }) => {
        const at = index.at(c.x, y, c.z);
        const blocked = at.volume !== undefined && !index.pieceAt(c.x, y, c.z, "volume")!.item.movement;
        return (
          !blocked &&
          index.standable(c.x, y, c.z) &&
          (y > 0 || index.world.ground[c.z * index.world.size.x + c.x] !== "w")
        );
      };
      return MACHINES[l.item.id]?.pair ? this.props.ends(l).every(ok) : ok(this.props.front(l));
    });
    if (!options.length) return false;
    const l = options[Math.floor(Math.random() * options.length)]!;
    const f = this.props.front(l);
    // From the machine's middle out to its front: stand just in front, facing it.
    const mx = l.piece.x + 0.5,
      mz = l.piece.z + 0.5;
    const dx = f.x - l.piece.x,
      dz = f.z - l.piece.z;
    // A TV is watched from a step back; a game is played up close; a seat
    // or a pad is hopped onto from just clear of it.
    const spec = MACHINES[l.item.id];
    if (spec?.pair) {
      // To one end of the table; the other is kept for whoever joins.
      const ends = this.props
        .ends(l)
        .map((e) => ({ x: mx, z: mz, dx: e.x - l.piece.x, dz: e.z - l.piece.z }));
      const [mine, other] = Math.random() < 0.5 ? ends : [ends[1]!, ends[0]!];
      const at = pairSpot(mine!, m);
      m.goal = [{ x: at.x, y: m.body.y, z: at.z }];
      m.visit = { key: l.key, yaw: Math.atan2(mx - at.x, mz - at.z), playing: false, job, other };
      this.props.take(l.key, true);
      return true;
    }
    // (A machine blocks its whole cell: a wide figure stands clear of it, or
    // coming from the side it can't get to its spot.)
    const clear = 0.5 + m.body.r + 0.03;
    const reach = spec?.watch ? 1.0 : spec?.seat || spec?.onTop ? 0.95 : Math.max(0.72, clear);
    const x = mx + dx * reach,
      z = mz + dz * reach;
    m.goal = [{ x, y: m.body.y, z }];
    m.visit = { key: l.key, yaw: Math.atan2(mx - x, mz - z), playing: false, job };
    this.props.take(l.key, true);
    return true;
  }

  /**
   * Got to the machine. A two-player table: the first waits there for
   * someone (⏳); the second starts the game for both. Anything else: use it.
   */
  private arrive(m: Mover) {
    const v = m.visit!;
    if (!this.props.machineOf(v.key)?.pair) return this.startPlay(m);
    if (v.join) {
      const w = v.mate;
      if (w?.visit?.key === v.key && w.visit.wait !== undefined && !w.visit.playing) this.startPair(w, m);
      else m.visit = null;
      return;
    }
    v.wait = 0;
    v.look = 0.6;
    m.idle = PAIR_WAIT;
    m.say?.el?.remove();
    m.say = { text: "⏳", delay: 0, left: 2.5, el: null, quiet: true };
  }

  /** Waiting at a two-player table: looks round for a passer-by, says ⏳; gives up after a while. */
  private waitStep(m: Mover, dt: number) {
    const v = m.visit!;
    v.wait! += dt;
    if ((v.look! -= dt) <= 0) {
      v.look = 1;
      if (v.mate && v.mate.visit?.mate !== m) v.mate = null; // it was taken away
      if (!v.mate) this.callMate(m);
      if (!v.mate && Math.round(v.wait!) % 4 === 3) {
        m.say?.el?.remove();
        m.say = { text: "⏳", delay: 0, left: 2.5, el: null, quiet: true };
      }
    }
    // Someone's coming: wait on for them (a while).
    if (v.mate && v.wait! < PAIR_WAIT * 2) m.idle = Math.max(m.idle, 0.5);
    if (m.idle <= 0) {
      this.leaveMachine(m);
      m.say?.el?.remove();
      m.say = { text: "😕", delay: 0, left: 2, el: null, quiet: true };
    }
  }

  /** Calls the nearest figure walking by over to the other end of the table. */
  private callMate(m: Mover) {
    const v = m.visit!;
    const end = v.other!;
    const o = { x: end.x + end.dx, z: end.z + end.dz };
    let best: Mover | null = null;
    let bd = PAIR_CALL;
    for (const c of this.movers.values()) {
      if (c === m || c.item.category !== "character" || c.movement !== "walk") continue;
      if (c.visit || c.ride || c.dance || c.talk > 0 || !c.onGround || Math.abs(c.body.y - m.body.y) > 0.3)
        continue;
      const d = Math.hypot(c.body.x - o.x, c.body.z - o.z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    if (!best) return;
    const at = pairSpot(end, best);
    best.partner = null;
    best.goal = [{ x: at.x, y: best.body.y, z: at.z }];
    best.tail = null;
    best.best = Infinity;
    best.stuck = 0;
    best.idle = 0;
    best.visit = {
      key: v.key,
      yaw: Math.atan2(end.x - at.x, end.z - at.z),
      playing: false,
      job: "play",
      join: true,
      mate: m,
    };
    best.say?.el?.remove();
    best.say = { text: "🙋", delay: 0.2, left: 2, el: null, quiet: true };
    v.mate = best;
  }

  /** Both at the table: they play, and one of them wins (shown at the end). */
  private startPair(w: Mover, j: Mover) {
    const key = w.visit!.key;
    const [lo, hi] = this.props.useTime(key) ?? PLAY_TIME;
    const secs = lo + Math.random() * (hi - lo);
    const machine = this.props.play(key, secs);
    if (!machine) {
      w.visit = j.visit = null;
      return;
    }
    const winner = Math.random() < 0.5 ? w : j;
    for (const p of [w, j]) {
      const v = p.visit!;
      v.playing = true;
      v.wait = undefined;
      v.mate = p === w ? j : w;
      v.win = p === winner;
      p.idle = secs;
      p.say?.el?.remove();
      p.say = { text: machine.say, delay: 0.3, left: 2.4, el: null, quiet: true };
      p.cooldown = Math.max(p.cooldown, secs + 2);
    }
    const at = this.props.where(key);
    if (at && machine.sound) this.sound.machine(`machine@${key}`, machine.sound, at.x, at.y, at.z);
  }

  /** Done using it. After a two-player game the winner cheers (🏆, hops), the other claps. */
  private endPlay(m: Mover) {
    const v = m.visit!;
    m.visit = null;
    // Weapons: out of the rack into its hand; back from its hand; or new, off the anvil.
    if (v.job === "take") {
      const w = this.props.takeWeapon(v.key);
      const keep = m.fight?.side && m.fight.style === "melee" ? FIGHTER_CARRY : 1;
      if (w) m.carry = { kind: w, left: (CARRY[0] + Math.random() * (CARRY[1] - CARRY[0])) * keep, tries: 0 };
    } else if (v.job === "return" && m.carry) {
      if (this.props.putWeapon(v.key, m.carry.kind)) m.carry = null;
      else m.carry.left = 2; // filled meanwhile: another rack
    } else if (v.job === "forge") {
      // Made: straight to a rack with it.
      m.carry = { kind: WEAPONS[Math.floor(Math.random() * WEAPONS.length)]!, left: 0, tries: 0 };
      m.say?.el?.remove();
      m.say = { text: "✨", delay: 0, left: 1.8, el: null, quiet: true };
      m.idle = 0.8;
    }
    if (v.win === undefined) return;
    m.say?.el?.remove();
    m.say = { text: v.win ? "🏆" : "👏", delay: 0, left: 2.4, el: null, quiet: true };
    m.idle = 1.8;
    if (v.win) {
      m.hops = 2;
      this.sound.machine(`cheer@${v.key}`, "cheer", m.body.x, m.body.y + 0.5, m.body.z);
    }
  }

  /** Got to the machine: play it a while. It lights up and makes its sound; the figure says 🕹️. */
  private startPlay(m: Mover) {
    const v = m.visit!;
    const pad = this.props.padAt(v.key);
    const [lo, hi] = this.props.useTime(v.key) ?? PLAY_TIME;
    // A night's sleep is longer than a nap.
    const night = pad?.lie ? this.scene.nightGlow : 0;
    const secs = (lo + Math.random() * (hi - lo)) * (1 + 1.5 * night);
    const machine = this.props.play(v.key, secs);
    if (!machine) {
      m.visit = null;
      return;
    }
    v.playing = true;
    m.idle = secs;
    // The dance machine: up onto its pad, facing the screen; a seat: up
    // onto it, turned round to sit (danceStep).
    if (pad) {
      m.idle = 0;
      m.dance = {
        key: v.key,
        stage: "on",
        t: 0,
        left: secs - 0.8,
        from: new THREE.Vector3(m.body.x, m.body.y, m.body.z),
        pad: pad.at,
        yaw: pad.sit ? pad.yaw : v.yaw,
        sit: pad.sit || pad.lie,
        lie: pad.lie,
      };
    }
    m.say?.el?.remove();
    m.say = { text: v.job === "return" ? "👌" : machine.say, delay: 0.3, left: 2.4, el: null, quiet: true };
    m.cooldown = Math.max(m.cooldown, secs + 2);
    const at = this.props.where(v.key);
    if (at && machine.sound)
      this.sound.machine(`${machine.watch ? "tv" : "machine"}@${v.key}`, machine.sound, at.x, at.y, at.z);
  }

  /** Hopping onto the pad, dancing on it, hopping off again. */
  private danceStep(m: Mover, dt: number) {
    const d = m.dance!;
    const b = m.body;
    d.t += dt;
    m.vy = 0;
    if (d.stage === "on" || d.stage === "off") {
      const u = Math.min(1, d.t / 0.4);
      const [a, z] = d.stage === "on" ? [d.from, d.pad] : [d.pad, d.from];
      b.x = a.x + (z.x - a.x) * u;
      b.z = a.z + (z.z - a.z) * u;
      b.y = a.y + (z.y - a.y) * u + 0.35 * 4 * u * (1 - u);
      m.onGround = false;
      m.v = 0;
      if (u < 1) return;
      m.onGround = true;
      if (d.stage === "on") {
        d.stage = "dance";
        d.t = 0;
        return;
      }
      m.dance = null;
      m.visit = null;
      m.idle = 0.5 + Math.random();
      return;
    }
    // Asleep: 💤 now and then.
    if (d.lie && (d.zz = (d.zz ?? 1.5) - dt) <= 0) {
      d.zz = 3.5 + Math.random() * 2;
      m.say?.el?.remove();
      m.say = { text: "💤", delay: 0, left: 2.2, el: null, quiet: true };
    }
    // Sitting: still, turned round, the figure's sit pose (animate).
    if (d.sit) {
      b.x = d.pad.x;
      b.z = d.pad.z;
      b.y = d.pad.y;
      m.onGround = true;
      m.v = 0;
      m.yaw = d.yaw;
      if ((d.left -= dt) > 0) return;
      d.stage = "off";
      d.t = 0;
      return;
    }
    // Dancing: a little hop on every beat, swaying side to side, stepping
    // in place (its walk), and now and then a spin.
    const beat = d.t / BEAT;
    b.x = d.pad.x;
    b.z = d.pad.z;
    b.y = d.pad.y + 0.1 * Math.abs(Math.sin(Math.PI * beat));
    m.onGround = true;
    m.v = 0.9;
    const bar = Math.floor(beat / 8);
    const inBar = beat - bar * 8;
    const spin = inBar >= 7 ? (inBar - 7) * 2 * Math.PI : 0;
    m.yaw = wrap(d.yaw + Math.sin((Math.PI * beat) / 2) * 0.6 + spin);
    if ((d.left -= dt) > 0) return;
    d.stage = "off";
    d.t = 0;
    m.v = 0;
  }

  /** It stops going to (or playing) its machine. */
  private leaveMachine(m: Mover) {
    // Taken away mid-dance: back on the floor where it stood.
    if (m.dance) {
      m.body.x = m.dance.from.x;
      m.body.y = m.dance.from.y;
      m.body.z = m.dance.from.z;
      m.dance = null;
      m.v = 0;
    }
    const v = m.visit;
    if (v && !v.playing) {
      // A two-player table: whoever was coming to join goes back to what it
      // was doing; whoever was waiting waits on for someone else.
      const o = v.mate;
      if (o?.visit?.key === v.key && !o.visit.playing) {
        if (v.join) o.visit.mate = null;
        else {
          o.visit = null;
          o.goal = [];
        }
      }
      // The table's free again (unless its first player waits on).
      if (!v.join) this.props.take(v.key, false);
    }
    m.visit = null;
  }

  // --- catapult rides (DECISIONS.md 87) ---

  /**
   * Heads for a wound catapult or trebuchet near home: to the free cell
   * beside it nearest its bucket. False if there's none.
   */
  /** Heads for a spring nearby on its level (its middle): it'll bounce there (step). */
  private goSpring(m: Mover): boolean {
    const { world, lookup } = this.col!.index;
    const y = Math.round(m.body.y);
    const springs = world.pieces.filter(
      (p) =>
        lookup(p.item)?.bounce &&
        p.y === y &&
        Math.abs(p.x + 0.5 - (m.home.x + 0.5)) <= RADIUS &&
        Math.abs(p.z + 0.5 - (m.home.z + 0.5)) <= RADIUS,
    );
    const p = springs[Math.floor(Math.random() * springs.length)];
    if (!p) return false;
    m.goal = [{ x: p.x + 0.5, y: m.body.y, z: p.z + 0.5 }];
    m.bouncesMax = 1 + Math.floor(Math.random() * 3);
    return true;
  }

  private goLaunch(m: Mover): boolean {
    const index = this.col!.index;
    const y = Math.round(m.body.y);
    // Where it can walk to from here: any side of the machine will do, the
    // nearest one by the way there (it hops into the bucket from wherever it is).
    const here = { x: Math.floor(m.body.x), y, z: Math.floor(m.body.z) };
    const paths = reachable(index, here, m.movement === "hop" ? "hop" : "walk", RADIUS * 2);
    for (const l of this.props.freeLaunchers({ x: m.home.x + 0.5, y, z: m.home.z + 0.5 }, RADIUS)) {
      const seat = this.props.seat(l.key);
      if (!seat) continue;
      const [w, , d] = footprint(l.item, l.piece.rot);
      let best: { x: number; z: number; cost: number; path: Cell[] | null } | null = null;
      for (let x = l.piece.x - 1; x <= l.piece.x + w; x++)
        for (let z = l.piece.z - 1; z <= l.piece.z + d; z++) {
          const inside = x >= l.piece.x && x < l.piece.x + w && z >= l.piece.z && z < l.piece.z + d;
          if (inside || !this.landable(index, x, y, z)) continue;
          const path = paths.get(`${x},${y},${z}`) ?? null;
          // A side it can get to beats one it can't; then the shortest way.
          const cost = path ? path.length : 100 + Math.hypot(x + 0.5 - m.body.x, z + 0.5 - m.body.z);
          if (!best || cost < best.cost) best = { x, z, cost, path };
        }
      if (!best) continue;
      m.goal = best.path?.length
        ? best.path.map((c) => ({ x: c.x + 0.5, y: m.body.y, z: c.z + 0.5 }))
        : [{ x: best.x + 0.5, y: m.body.y, z: best.z + 0.5 }];
      m.ride = {
        key: l.key,
        stage: "walk",
        t: 0,
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        dur: 0,
        arc: 0,
      };
      this.props.take(l.key, true);
      return true;
    }
    return false;
  }

  /** Can a thrown animal land in (x,y,z), or stand there to climb in: free, firm, dry. */
  private landable(index: WorldIndex, x: number, y: number, z: number): boolean {
    const { size } = index.world;
    if (x < 0 || z < 0 || x >= size.x || z >= size.z) return false;
    if (!index.standable(x, y, z)) return false;
    const v = index.pieceAt(x, y, z, "volume");
    if (v && !v.item.movement) return false;
    if (index.pieceAt(x, y, z, "decor")) return false;
    if (y === 0 && !index.at(x, 0, z).floor && groundAt(index.world, x, z) === "water") return false;
    return true;
  }

  /** Beside the catapult: a hop up into its bucket. */
  private board(m: Mover) {
    const r = m.ride!;
    const seat = this.props.seat(r.key);
    if (!seat) return this.leaveRide(m);
    m.goal = [];
    m.idle = 0;
    r.stage = "board";
    r.t = 0;
    r.from.set(m.body.x, m.body.y, m.body.z);
    r.to.copy(seat);
    r.dur = BOARD_TIME;
    r.arc = 0.45;
  }

  /** Climbing in, sitting in the bucket as it fires, flying, landing. */
  private rideStep(m: Mover, dt: number) {
    const r = m.ride!;
    const b = m.body;
    r.t += dt;
    m.v = 0;
    m.vy = 0;
    m.onGround = false;
    if (r.stage === "board" || r.stage === "fly") {
      const u = Math.min(1, r.t / r.dur);
      b.x = r.from.x + (r.to.x - r.from.x) * u;
      b.z = r.from.z + (r.to.z - r.from.z) * u;
      b.y = r.from.y + (r.to.y - r.from.y) * u + r.arc * 4 * u * (1 - u);
      if (r.stage === "fly") m.yaw = wrap(m.yaw + dt * 11); // tumbling
      if (u < 1) return;
      if (r.stage === "board") {
        r.stage = "sit";
        r.t = 0;
        // Facing the way it will fly.
        const th = this.props.throwing(r.key);
        if (th) m.yaw = Math.atan2(th.dir.x, th.dir.z);
        return;
      }
      return this.land(m);
    }
    // Sitting: carried by the arm once it fires; let go near the top.
    const seat = this.props.seat(r.key);
    if (!seat) return this.leaveRide(m);
    b.x = seat.x;
    b.y = seat.y;
    b.z = seat.z;
    const fired = this.props.firedFor(r.key);
    if (fired < 0 && r.t >= SIT_TIME) {
      this.props.fire(r.key);
      const e = this.emitter(m);
      this.sound.machine(`launch@${r.key}`, "launch", e.x, e.y, e.z);
      this.sound.talk(e, "!"); // its own call
      m.say?.el?.remove();
      m.say = { text: "🚀", delay: 0.15, left: 1.6, el: null, quiet: true };
    } else if (fired >= RELEASE) this.throwFrom(m, seat);
  }

  /** Let go at `seat`: picks where it comes down, then flies there. */
  private throwFrom(m: Mover, seat: THREE.Vector3) {
    const r = m.ride!;
    const th = this.props.throwing(r.key);
    const index = this.col!.index;
    let to: THREE.Vector3 | null = null;
    if (th) {
      const far = th.reach[0] + Math.random() * (th.reach[1] - th.reach[0]);
      // From as far as it can reach back toward the machine: the first spot it can land on.
      for (let k = far; k >= 2 && !to; k -= 0.5) {
        const x = Math.floor(seat.x + th.dir.x * k),
          z = Math.floor(seat.z + th.dir.z * k);
        for (let y = 4; y >= 0 && !to; y--)
          if (this.landable(index, x, y, z)) to = new THREE.Vector3(x + 0.5, y, z + 0.5);
      }
    }
    // Nowhere to come down: it climbs back out instead.
    if (!to) {
      const back = new THREE.Vector3(m.home.x + 0.5, m.home.y, m.home.z + 0.5);
      to = this.landable(index, m.home.x, m.home.y, m.home.z) ? back : null;
      if (!to) return this.leaveRide(m);
    }
    const dist = Math.hypot(to.x - seat.x, to.z - seat.z);
    r.stage = "fly";
    r.t = 0;
    r.from.copy(seat);
    r.to.copy(to);
    r.dur = 0.55 + dist * 0.11;
    r.arc = 1.5 + dist * 0.3;
    this.launches.push({ id: m.item.id, from: [seat.x, seat.z], to: [to.x, to.z] });
  }

  /** Down again: a thump, a moment dazed, then on its way. */
  private land(m: Mover) {
    const r = m.ride!;
    m.body.x = r.to.x;
    m.body.y = r.to.y;
    m.body.z = r.to.z;
    m.shownY = r.to.y;
    m.onGround = true;
    m.ride = null;
    m.goal = [];
    m.stuck = 0;
    m.idle = 1.2 + Math.random();
    m.cooldown = Math.max(m.cooldown, 3);
    this.sound.step(this.emitter(m));
    m.say?.el?.remove();
    m.say = { text: "💫", delay: 0.1, left: 1.8, el: null, quiet: true };
  }

  /** It stops going to (or riding) its catapult; where it was flying to, it lands. */
  private leaveRide(m: Mover) {
    const r = m.ride;
    if (!r) return;
    if (r.stage === "fly") return this.land(m);
    if (r.stage === "walk") this.props.take(r.key, false);
    if (r.stage === "board" || r.stage === "sit") {
      // Hops back down where it climbed in from.
      m.body.x = r.from.x;
      m.body.y = r.from.y;
      m.body.z = r.from.z;
      m.onGround = true;
      this.props.take(r.key, false);
    }
    m.ride = null;
  }

  /** Vehicles: choose the way out of the route's last cell and a few cells more. */
  private extend(m: Mover) {
    const t = m.tail;
    if (!t) return;
    const more = driveRoute(this.col!.index, t.cell, t.dir, 4);
    if (!more.length) {
      // Nowhere to go (a lone road tile): stop there.
      m.goal.push({ ...lanePoint(t), y: t.cell.y });
      m.tail = null;
      return;
    }
    t.next = more[0]!.dir;
    m.tail = more.pop()!;
    for (const s of [t, ...more]) m.goal.push({ ...lanePoint(s), y: s.cell.y });
  }

  /** Vehicles: how fast they may go without running into what's ahead in their lane. */
  private clearAhead(m: Mover): number {
    const b = m.body;
    const fx = Math.sin(m.yaw),
      fz = Math.cos(m.yaw);
    let limit = Infinity;
    for (const o of this.movers.values()) {
      if (o === m || Math.abs(o.body.y - b.y) > 0.5) continue;
      const dx = o.body.x - b.x,
        dz = o.body.z - b.z;
      const ahead = dx * fx + dz * fz;
      const side = Math.abs(dx * fz - dz * fx);
      const gap = ahead - b.r - o.body.r;
      // Only what's in its own lane (the other lane is LANE*2 to the side),
      // and not oncoming traffic: two cars waiting for each other never move.
      if (ahead <= 0 || side > LANE * 1.5 || gap > 0.7) continue;
      if (Math.cos(o.yaw - m.yaw) < -0.5) continue;
      // Follow at its speed; stop when close.
      limit = Math.min(limit, gap < 0.15 ? 0 : Math.max(0, o.v * Math.cos(o.yaw - m.yaw)));
    }
    return limit;
  }

  private flyClear(a: Body, b: Body): boolean {
    const col = this.col!;
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.25);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (
        !freeAir(col, { ...a, x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: a.z + t * (b.z - a.z) })
      )
        return false;
    }
    return true;
  }

  // --- simulation ---

  private tick(dt: number): boolean {
    const live = this.props.tick(
      dt,
      [...this.movers.values()].map((m) => m.body),
    );
    // What's on TV makes its sounds as it goes (tv.ts).
    for (const { key, sound, tv } of this.props.takeSounds()) {
      const at = this.props.where(key);
      if (at) this.sound.machine(`${tv ? "tv" : "machine"}@${key}`, sound, at.x, at.y, at.z);
    }
    // The ballista and the cannon: their shots fly, and knock down whoever's in the way.
    for (const f of this.props.takeShots()) this.shots.fire(f);
    this.shots.step(dt, this.col, (s) => this.shotHits(s.p, s.dir, s.key, s.by));
    if (!this.movers.size || !this.col) {
      this.sound.update([], dt);
      return live || this.shots.count > 0;
    }
    setHeadlights(this.scene.nightGlow);
    this.armStep(dt);
    this.combatStep(dt);
    // Small fixed-ish steps keep collisions honest after a slow frame.
    const steps = Math.min(4, Math.ceil(dt / 0.034));
    for (let i = 0; i < steps; i++) {
      for (const m of this.movers.values()) this.step(m, dt / steps);
      this.separate();
    }
    const now = performance.now();
    for (const m of this.movers.values()) {
      if (m.aboard) continue; // after its boat (below)
      const bob = m.movement === "fly" || m.movement === "swim" ? Math.sin(now / 300 + m.phase) * 0.06 : 0;
      const wiggle =
        m.movement === "swim" && !m.anim ? Math.sin(now / 160 + m.phase) * 0.15 * (m.v / SPEED.swim) : 0;
      // Ease up a step rather than pop (slopes and falls are followed as they are).
      const rise = m.body.y - m.shownY;
      m.shownY = m.onGround && rise > 0.08 ? m.shownY + rise * Math.min(1, dt * 18) : m.body.y;
      this.place(m, bob, wiggle);
      if (m.anim) this.animate(m, dt);
      if (this.homes.visible) this.tether(m);
      this.bubbles(m, dt);
      this.healthBar(m);
    }
    // In a boat: in its seat (or at its helm), wherever the boat now is.
    for (const m of this.movers.values()) {
      if (!m.aboard) continue;
      const boat = m.aboard;
      const spec = CREW[boat.item.id];
      if (!spec || this.movers.get(boat.pieceKey) !== boat) {
        // The boat's gone: back home, on land.
        m.aboard = null;
        m.seat = undefined;
        Object.assign(m.body, { x: m.home.x + 0.5, y: m.home.y, z: m.home.z + 0.5 });
        continue;
      }
      boat.group.updateMatrixWorld();
      const deck = m.seat !== undefined ? spec.deck?.[m.seat] : undefined;
      const p = boat.group.localToWorld(new THREE.Vector3(...(deck ? deck.slice(0, 3) : spec.seat)));
      Object.assign(m.body, { x: p.x, y: p.y, z: p.z });
      m.shownY = p.y;
      m.yaw = wrap(boat.yaw + (deck ? deck[3] : spec.yaw));
      m.v = 0;
      this.place(m, 0, 0);
      if (m.anim) this.animate(m, dt);
      if (this.homes.visible) this.tether(m);
      this.bubbles(m, dt);
    }
    this.sound.update(
      [...this.movers.values()].map((m) => this.emitter(m)),
      dt,
    );
    return true;
  }

  /** A mover as the sound system hears it: its middle, and how hard it's going. */
  private emitter(m: Mover): Emitter {
    const box = m.prep.box;
    return {
      id: m.pieceKey,
      item: m.item,
      x: m.body.x,
      y: m.body.y + (box.max.y - box.min.y) / 2,
      z: m.body.z,
      speed: clamp(m.v / SPEED[m.movement], 0, 1),
    };
  }

  private step(m: Mover, dt: number) {
    const col = this.col!;
    const b = m.body;
    const mv = m.movement;
    if (m.carry && !m.visit) m.carry.left -= dt;
    // Dancing on a machine: the dance moves it.
    if (m.dance) return this.danceStep(m, dt);
    // In a catapult or in the air: the ride moves it, not its legs.
    if (m.ride && m.ride.stage !== "walk") return this.rideStep(m, dt);
    // Held up by a robot arm: the arm moves it (armStep). In a boat: the boat carries it (tick).
    if (m.lift || m.aboard) return;
    if (m.crew && !m.landing) m.crewT = (m.crewT ?? 0) - dt;
    if (m.gather) m.gather = Math.max(0, m.gather - dt);

    // Pushed out of anything that appeared inside it (the world changed).
    if (mv !== "fly") {
      const top = col.obstacle(b);
      if (top !== null && Number.isFinite(top)) {
        b.y = top;
        m.vy = 0;
      }
    }

    // Brain: chatting, idle, or pick a goal and steer toward it.
    let want = 0;
    if (isDown(m)) {
      // Knocked out: lies there (a shot may still push it along).
      m.goal = [];
      m.idle = 1;
    } else if (m.talk > 0) {
      m.talk -= dt;
      const p = m.partner;
      if (p) {
        const diff = wrap(Math.atan2(p.body.x - b.x, p.body.z - b.z) - m.yaw);
        if (mv !== "drive" && mv !== "sail") m.yaw = wrap(m.yaw + clamp(diff, -TURN[mv] * dt, TURN[mv] * dt));
      }
      if (m.talk <= 0) m.partner = null;
    } else if (m.idle > 0) {
      m.idle -= dt;
      // Playing a machine: faces it; done when the game is.
      const v = m.visit;
      if (v?.playing || v?.wait !== undefined) {
        const diff = wrap(v.yaw - m.yaw);
        m.yaw = wrap(m.yaw + clamp(diff, -TURN[mv] * dt, TURN[mv] * dt));
        if (v.playing) {
          if (m.idle <= 0) this.endPlay(m);
        } else this.waitStep(m, dt);
      }
      // Cheering: a hop or two.
      if (m.hops && m.onGround) {
        m.hops--;
        m.vy = Math.sqrt(2 * GRAVITY * 0.3);
      }
    } else {
      if (!m.goal.length) {
        this.plan(m);
        if (!m.goal.length) m.idle = 1 + Math.random() * 4;
      }
      // Vehicles keep going: choose the next turns before getting there.
      if (mv === "drive" && m.goal.length < 3) this.extend(m);
      const g = m.goal[0];
      if (g) {
        const dx = g.x - b.x,
          dz = g.z - b.z;
        const flat = Math.hypot(dx, dz);
        const dist = mv === "fly" ? Math.hypot(flat, g.y - b.y) : flat;
        const last = m.goal.length === 1 && !m.tail;
        if (dist < (last ? 0.2 : 0.4)) {
          m.goal.shift();
          m.best = Infinity;
          m.stuck = 0;
          if (!m.goal.length) {
            m.idle = 1 + Math.random() * 4;
            if (m.visit) this.arrive(m);
            if (m.ride?.stage === "walk") this.board(m);
            if (m.board) this.boardBoat(m);
            // By the arm: it waits there to be lifted.
            if (m.armWait) m.idle = ARM_WAIT;
            if (m.landing) this.disembark(m);
          }
        } else {
          let turning = false;
          if (flat > 0.05) {
            const diff = wrap(Math.atan2(dx, dz) - m.yaw);
            // Still turning to face it (a boat turns slowly): not stuck yet.
            turning = Math.abs(diff) > 1;
            m.yaw = wrap(m.yaw + clamp(diff, -TURN[mv] * dt, TURN[mv] * dt));
            // Slow down for sharp turns (turn on the spot when facing away).
            want = SPEED[mv] * Math.max(0, Math.cos(diff)) ** 2;
          } else want = SPEED[mv];
          if (last) want = Math.min(want, 0.3 + dist * 1.5);
          if (mv === "drive") want = Math.min(want, this.clearAhead(m));
          // Not getting closer? Give up and do something else.
          if (dist < m.best - 0.05) {
            m.best = dist;
            m.stuck = 0;
          } else if (!turning && (m.stuck += dt) > STUCK) {
            m.goal = [];
            m.tail = null;
            m.idle = 0.5 + Math.random();
            this.leaveMachine(m);
            this.leaveRide(m);
            this.leaveBoat(m);
            m.landing = null; // a boat tries for a shore again
          }
        }
      }
    }
    m.v += clamp(want - m.v, -ACCEL * 2 * dt, ACCEL * dt);
    const fx = Math.sin(m.yaw) * m.v * dt,
      fz = Math.cos(m.yaw) * m.v * dt;

    if (mv === "fly") {
      const g = m.goal[0];
      const fy = g ? clamp(g.y - b.y, -1, 1) * Math.max(m.v, 0.5) * dt : 0;
      const to = { ...b, x: b.x + fx, y: b.y + fy, z: b.z + fz };
      if (freeAir(col, to)) Object.assign(b, { x: to.x, y: to.y, z: to.z });
      else {
        m.goal = [];
        m.v = 0;
      }
      return;
    }

    // Horizontal, one axis at a time, so it slides along walls.
    let jump = 0;
    for (const [ax, d] of [
      ["x", fx],
      ["z", fz],
    ] as const) {
      if (!d) continue;
      const to = { ...b, [ax]: b[ax] + d };
      const ok = tryGround(col, b, to, mv, m.onGround);
      if (ok === true) b[ax] = to[ax];
      else if (ok !== "no" && (mv === "walk" || mv === "hop")) jump = Math.max(jump, ok.climb - b.y);
    }
    // Hit by a shot: pushed along the way it flew, slowing, as far as the world lets it.
    if (m.knock) {
      const k = m.knock;
      for (const [ax, v] of [
        ["x", "vx"],
        ["z", "vz"],
      ] as const) {
        const d = k[v] * dt;
        if (!d) continue;
        const to = { ...b, [ax]: b[ax] + d };
        if (tryGround(col, b, to, mv, m.onGround) === true) b[ax] = to[ax];
        else k[v] = 0;
      }
      const slow = Math.exp(-3 * dt);
      k.vx *= slow;
      k.vz *= slow;
      if ((k.t -= dt) <= 0) m.knock = null;
    }
    // On a conveyor: carried along its belt, as far as the world lets it (a
    // wall stops it; off the end it drops to the ground).
    const belt = m.onGround ? col.belt(b) : null;
    if (belt) {
      const [bx, bz] = STEP[belt];
      for (const [ax, d] of [
        ["x", bx * BELT_SPEED * dt],
        ["z", bz * BELT_SPEED * dt],
      ] as const) {
        if (!d) continue;
        const to = { ...b, [ax]: b[ax] + d };
        if (tryGround(col, b, to, mv, true) === true) b[ax] = to[ax];
      }
    }
    if (m.onGround) {
      if (jump > 0) m.vy = Math.sqrt(2 * GRAVITY * (jump + 0.15));
      else if (mv === "hop" && m.v > 0.3) m.vy = Math.sqrt(2 * GRAVITY * 0.25);
    }

    // Vertical: ground, steps, slopes, gravity. Walking or hopping along, the
    // nose counts too for raised floors: it steps onto a conveyor as its head
    // gets there.
    const ahead: [number, number][] =
      m.v > 0.05 ? [[b.x + Math.sin(m.yaw) * m.front, b.z + Math.cos(m.yaw) * m.front]] : [];
    const ground = col.support(b, b.y + STEP_UP, ahead);
    if (m.vy > 0) m.onGround = false;
    if (m.onGround) {
      if (ground >= b.y - 0.3)
        b.y = ground; // walk up steps and along slopes
      else m.onGround = false; // walked off a ledge
    }
    if (!m.onGround) {
      // Hopped into the side of something low (a conveyor): onto it, not inside.
      if (ground > b.y) b.y = ground;
      m.vy -= GRAVITY * dt;
      const ny = b.y + m.vy * dt;
      if (m.vy > 0 && col.obstacle({ ...b, y: ny }, STEP_UP) !== null)
        m.vy = 0; // bumped its head
      else if (m.vy <= 0 && ny <= col.support(b, b.y + 1e-3, ahead)) {
        b.y = col.support(b, b.y + 1e-3, ahead);
        // Landing from a hop or a jump: thump (animals) or boing (figures).
        if ((mv === "hop" || mv === "walk") && m.vy < -1.5) this.sound.step(this.emitter(m));
        m.vy = 0;
        m.onGround = true;
      } else b.y = ny;
    }

    // On a spring: thrown up with a boing. A few bounces in a row, then
    // the last one sends it off the spring.
    const spring = m.onGround && (mv === "walk" || mv === "hop") ? col.spring(b) : null;
    if (spring) {
      m.vy = Math.sqrt(2 * GRAVITY * spring.up);
      m.onGround = false;
      this.props.bounce(spring.key);
      this.sound.machine(`spring@${spring.key}`, "boing", b.x, b.y, b.z);
      if (++m.bounces >= m.bouncesMax) {
        const a = Math.random() * Math.PI * 2;
        m.goal = [{ x: b.x + Math.sin(a) * 1.3, y: b.y, z: b.z + Math.cos(a) * 1.3 }];
        m.v = Math.max(m.v, 1);
      }
    } else if (m.onGround) m.bounces = 0;
  }

  private animate(m: Mover, dt: number) {
    const anim = m.anim!;
    const moving = m.v > 0.12;
    // A new idle spell: pets sometimes eat or dance.
    if (m.moving && !moving)
      m.idleVariant = Math.random() < 0.35 ? (Math.random() < 0.6 ? "eat" : "dance") : null;
    if (moving) m.idleVariant = null;
    m.moving = moving;
    const { clip, speed } = chooseClip(
      anim.model.rig,
      {
        movement: m.movement,
        onGround: m.onGround,
        vy: m.vy,
        v: m.v,
        talking: m.talk > 0,
        idleVariant: m.idleVariant,
        sitting:
          (m.dance?.sit === true && !m.dance.lie && m.dance.stage === "dance") ||
          (!!m.aboard && m.seat !== undefined),
        pose: m.aboard
          ? m.seat !== undefined
            ? null
            : (CREW[m.aboard.item.id]?.pose ?? null)
          : m.visit?.playing
            ? this.props.poseOf(m.visit.key)
            : (m.fight?.swing ?? 0) > 0
              ? m.fight!.style === "melee"
                ? "attack-melee-right"
                : m.fight!.style === "mage"
                  ? "interact-right"
                  : "holding-right"
              : null,
      },
      anim.has,
    );
    anim.play(clip, speed);
    anim.update(dt);
    // In its right hand: the hammer while it works the anvil, else what it carries.
    const v = m.visit;
    // An archer always has its bow (DECISIONS.md 135), but not while it's busy with something.
    const bow = m.fight?.style === "archer" && m.fight.side && !v?.playing && !m.dance && !m.aboard;
    this.hold(m, v?.playing && v.job === "forge" ? "hammer" : (m.carry?.kind ?? (bow ? "bow" : null)));
    // Carrying it about: the arm held forward (the "holding-right" pose) over
    // whatever the legs are doing; using something, the clip moves the arm.
    // Striking, the swing does.
    if (
      m.held &&
      (m.carry || bow) &&
      !v?.playing &&
      !m.dance &&
      !((m.fight?.swing ?? 0) > 0 && m.fight!.style === "melee")
    )
      anim.object.getObjectByName("arm-right")?.quaternion.copy(HOLD_ARM);
    // Rowing (or paddling) while its boat goes: both arms pull, stroke after stroke.
    if (m.aboard && CREW[m.aboard.item.id]?.row && m.aboard.v > 0.1) {
      const stroke = new THREE.Quaternion().setFromAxisAngle(
        STROKE_AXIS,
        Math.sin(performance.now() / 260) * 0.5,
      );
      // On the arm's own pose, not on top of last frame's stroke: the seated
      // pose doesn't move the arms, so they'd add up and spin (DECISIONS.md 126).
      for (const n of ["arm-right", "arm-left"]) {
        const arm = anim.object.getObjectByName(n);
        if (!arm) continue;
        const u = arm.userData as { rowSet?: THREE.Quaternion; rowBase?: THREE.Quaternion };
        // The clip set it this frame (it isn't what we left): that's the pose.
        if (!u.rowSet || !u.rowBase || !arm.quaternion.equals(u.rowSet)) u.rowBase = arm.quaternion.clone();
        arm.quaternion.copy(u.rowBase).multiply(stroke);
        u.rowSet = arm.quaternion.clone();
      }
    } else
      for (const n of ["arm-right", "arm-left"]) {
        // Done rowing: the arms back as they were, if the clip hasn't set them since.
        const arm = anim.object.getObjectByName(n);
        const u = arm?.userData as { rowSet?: THREE.Quaternion; rowBase?: THREE.Quaternion } | undefined;
        if (!arm || !u?.rowSet) continue;
        if (u.rowBase && arm.quaternion.equals(u.rowSet)) arm.quaternion.copy(u.rowBase);
        u.rowSet = u.rowBase = undefined;
      }
  }

  /** How near a boat's middle a figure must be to step in (its half length, and a step). */
  private boatReach(boat: Mover): number {
    const s = boat.prep.box.getSize(new THREE.Vector3());
    return Math.max(s.x, s.z) / 2 + 1.2;
  }

  /** Walks to the shore beside a boat that waits for a crew (the nearest one it can get to). */
  /**
   * Walks to stand beside a robot arm that has a belt beside it and is free,
   * to be lifted onto the belt (DECISIONS.md 128). The cell it stands on is
   * one of the 8 round the arm, not a belt.
   */
  private goArm(m: Mover): boolean {
    const col = this.col!;
    const here = { x: Math.floor(m.body.x), y: Math.round(m.body.y), z: Math.floor(m.body.z) };
    let best: { key: string; path: { x: number; y: number; z: number }[] } | null = null;
    let walk: Map<string, { x: number; y: number; z: number }[]> | null = null;
    for (const a of this.props.arms()) {
      if (this.armJobs.has(a.key)) continue;
      if ([...this.movers.values()].some((o) => o !== m && o.armWait?.key === a.key)) continue;
      if (Math.hypot(a.x - m.home.x, a.z - m.home.z) > RADIUS + 3) continue;
      const round: { x: number; z: number }[] = [];
      let belt = false;
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dz) continue;
          if (col.beltIn(a.x + dx, a.z + dz, a.y) !== null) belt = true;
          else round.push({ x: a.x + dx, z: a.z + dz });
        }
      if (!belt) continue;
      walk ??= reachable(col.index, here, m.movement === "hop" ? "hop" : "walk", RADIUS + 3);
      for (const c of round) {
        const path = walk.get(`${c.x},${a.y},${c.z}`);
        if (!path) continue;
        if (!best || path.length < best.path.length)
          best = { key: a.key, path: path.length ? path : [{ ...c, y: a.y }] };
      }
    }
    if (!best) return false;
    m.goal = best.path.map((c) => ({ x: c.x + 0.5, y: c.y, z: c.z + 0.5 }));
    m.tail = null;
    m.best = Infinity;
    m.stuck = 0;
    m.armWait = { key: best.key, left: 25 };
    return true;
  }

  /**
   * Walks to the shore beside a boat to board it: one waiting for a crew,
   * or a ship whose helmsman is aboard and waits for more to sit on its deck
   * (DECISIONS.md 139). `only`: boats of that item; `which`: that boat.
   */
  private goBoard(m: Mover, only?: string, which?: Mover): boolean {
    const index = this.col!.index;
    const here = { x: Math.floor(m.body.x), y: Math.round(m.body.y), z: Math.floor(m.body.z) };
    let best: { boat: Mover; path: { x: number; y: number; z: number }[]; deck: boolean } | null = null;
    let walk: Map<string, { x: number; y: number; z: number }[]> | null = null;
    for (const boat of this.movers.values()) {
      if (!CREW[boat.item.id] || boat.landing || (which && boat !== which)) continue;
      const deck = !!boat.crew && (boat.gather ?? 0) > 0 && this.deckFree(boat) > 0;
      const taken =
        boat.boarding && boat.boarding.board?.boat === boat && this.movers.has(boat.boarding.pieceKey);
      if (!deck && (boat.crew || taken)) continue;
      if (only && boat.item.id !== only) continue;
      if (
        !only &&
        !which &&
        Math.hypot(boat.body.x - m.home.x - 0.5, boat.body.z - m.home.z - 0.5) > RADIUS + 3
      )
        continue;
      walk ??= reachable(index, here, "walk", only || which ? RADIUS * 3 : RADIUS + 3);
      const reach = this.boatReach(boat) - 0.2;
      for (const path of walk.values()) {
        const c = path.at(-1) ?? here;
        if (c.y !== Math.round(boat.body.y)) continue;
        if (Math.hypot(c.x + 0.5 - boat.body.x, c.z + 0.5 - boat.body.z) > reach) continue;
        if (!best || path.length < best.path.length) best = { boat, path: path.length ? path : [here], deck };
      }
    }
    if (!best) return false;
    const land = best.path.at(-1)!;
    m.goal = best.path.map((c) => ({ x: c.x + 0.5, y: c.y, z: c.z + 0.5 }));
    m.tail = null;
    m.best = Infinity;
    m.stuck = 0;
    m.board = { boat: best.boat, land, deck: best.deck };
    if (!best.deck) best.boat.boarding = m;
    return true;
  }

  /** A ship's deck seats nobody sits in nor is coming to. */
  private deckFree(boat: Mover): number {
    const seats = CREW[boat.item.id]?.deck?.length ?? 0;
    let used = 0;
    for (const o of this.movers.values())
      if ((o.aboard === boat && o.seat !== undefined) || (o.board?.boat === boat && o.board.deck)) used++;
    return seats - used;
  }

  /**
   * At the shore: steps into the boat if it's still there. Into a free boat,
   * it takes the helm (or the oars) and the boat sets off; a ship with deck
   * seats waits a little first and calls figures nearby to come along. Into
   * a ship that already has its helmsman, it sits on the deck.
   */
  private boardBoat(m: Mover) {
    const boat = m.board!.boat;
    m.board = null;
    if (boat.boarding === m) boat.boarding = null;
    const near = Math.hypot(m.body.x - boat.body.x, m.body.z - boat.body.z) <= this.boatReach(boat) + 0.3;
    if (this.movers.get(boat.pieceKey) !== boat || !near || boat.landing) return;
    const spec = CREW[boat.item.id]!;
    if (boat.crew) {
      // On deck, in the first free seat.
      if (!spec.deck || this.deckFree(boat) <= 0) return;
      const taken = new Set((boat.extra ?? []).filter((o) => o.aboard === boat).map((o) => o.seat));
      const seat = spec.deck.findIndex((_, i) => !taken.has(i));
      if (seat < 0) return;
      m.aboard = boat;
      m.seat = seat;
      boat.extra = [...(boat.extra ?? []).filter((o) => o.aboard === boat), m];
      // Everyone it called is aboard: off it goes.
      const coming = [...this.movers.values()].some((o) => o.board?.boat === boat && o.board.deck);
      if (!coming) {
        boat.gather = 0;
        boat.idle = 1;
      } else boat.idle = Math.max(boat.idle, 1);
    } else {
      m.aboard = boat;
      m.seat = undefined;
      boat.crew = m;
      boat.crewT = CREW_TIME[0] + Math.random() * (CREW_TIME[1] - CREW_TIME[0]);
      boat.goal = [];
      boat.idle = 0.8;
      // A ship waits a little for those it calls; with nobody to call, it's off.
      if (spec.deck && this.callCrew(boat)) {
        boat.gather = GATHER;
        boat.idle = GATHER;
      }
    }
    m.goal = [];
    m.v = 0;
    m.vy = 0;
    m.onGround = false;
    m.say?.el?.remove();
    m.say = { text: spec.row ? "🚣" : "⛵", delay: 0.2, left: 2.4, el: null, quiet: true };
  }

  /** A ship's helmsman is aboard: a figure or two nearby, not busy, come along (🙋). How many come. */
  private callCrew(boat: Mover): number {
    const free = [...this.movers.values()]
      .filter(
        (c) =>
          c.item.category === "character" &&
          c.movement === "walk" &&
          !c.aboard &&
          !c.board &&
          !c.visit &&
          !c.ride &&
          !c.dance &&
          !c.lift &&
          !c.armWait &&
          !c.carry &&
          c.talk <= 0 &&
          !c.fight?.target &&
          !(c.fight && c.fight.down >= 0) &&
          Math.hypot(c.body.x - boat.body.x, c.body.z - boat.body.z) < GATHER_CALL,
      )
      .sort(
        (a, b) =>
          Math.hypot(a.body.x - boat.body.x, a.body.z - boat.body.z) -
          Math.hypot(b.body.x - boat.body.x, b.body.z - boat.body.z),
      );
    let called = 0;
    for (const c of free) {
      if (this.deckFree(boat) <= 0) break;
      if (this.devCalm || Math.random() > 0.7) continue;
      c.partner = null;
      if (!this.goBoard(c, undefined, boat)) continue;
      called++;
      c.idle = 0;
      c.say?.el?.remove();
      c.say = { text: "🙋", delay: 0.2, left: 2, el: null, quiet: true };
    }
    return called;
  }

  /** Stops going to board (it got stuck on the way). */
  private leaveBoat(m: Mover) {
    if (m.board && m.board.boat.boarding === m) m.board.boat.boarding = null;
    m.board = null;
  }

  /** The boat's out long enough: to the nearest water beside land it can reach, to let its crew off. */
  private goShore(boat: Mover): boolean {
    const index = this.col!.index;
    const size = index.world.size;
    const here = {
      x: Math.floor(boat.body.x),
      y: Math.floor(boat.body.y + 1e-3),
      z: Math.floor(boat.body.z),
    };
    let best: {
      path: { x: number; y: number; z: number }[];
      land: { x: number; y: number; z: number };
    } | null = null;
    for (const path of reachable(index, here, "sail", RADIUS * 2).values()) {
      const w = path.at(-1) ?? here;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const x = w.x + dx,
          z = w.z + dz;
        if (x < 0 || z < 0 || x >= size.x || z >= size.z) continue;
        if (w.y === 0 && index.world.ground[z * size.x + x] === "w") continue;
        if (!index.standable(x, w.y, z)) continue;
        if (!this.freeLanding(x, w.y, z, boat.crew)) continue;
        if (!best || path.length < best.path.length) best = { path, land: { x, y: w.y, z } };
      }
    }
    if (!best) return false;
    boat.landing = best.land;
    boat.goal = best.path.map((c) => ({ x: c.x + 0.5, y: c.y, z: c.z + 0.5 }));
    if (!boat.goal.length) this.disembark(boat);
    return true;
  }

  /**
   * Can a figure step off a boat onto cell (x, y, z) (DECISIONS.md 129): it
   * stands on the ground there (not on top of a prop), fits without
   * overlapping anything, and can walk on from it (not a walled-in nook).
   * A crew used to be set down in a prop and be stuck.
   */
  private freeLanding(x: number, y: number, z: number, who?: Mover | null): boolean {
    const col = this.col!;
    const r = who?.body.r ?? 0.25,
      h = who?.body.h ?? 0.8;
    const at = { x: x + 0.5, y: y + 1, z: z + 0.5, r, h };
    const top = col.support(at, y + 0.3);
    if (top > y + 0.3) return false;
    if (!freeAir(col, { ...at, y: top + 0.01 })) return false;
    return reachable(col.index, { x, y, z }, "walk", 2).size >= 3;
  }

  /**
   * At the shore: the crew steps out onto the land, the helmsman where the
   * boat came in and those on deck on free cells beside it; the boat waits
   * there for the next one.
   */
  private disembark(boat: Mover) {
    const land = boat.landing!;
    const c = boat.crew;
    // Built on meanwhile: another shore (the crew stays aboard till there is one).
    if (c && c.aboard === boat && !this.freeLanding(land.x, land.y, land.z, c)) {
      boat.landing = null;
      if (!this.goShore(boat)) boat.idle = 3;
      return;
    }
    boat.landing = null;
    boat.crew = null;
    boat.idle = 4;
    const off = [c, ...(boat.extra ?? [])].filter((o): o is Mover => !!o && o.aboard === boat);
    boat.extra = [];
    const used = new Set<string>();
    for (const o of off) {
      // The landing cell, else the nearest free one round it (a crowd can share the last).
      let cell = land;
      if (used.has(`${land.x},${land.z}`)) {
        const round = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ]
          .map(([dx, dz]) => ({ x: land.x + dx!, y: land.y, z: land.z + dz! }))
          .filter(
            (q) =>
              !used.has(`${q.x},${q.z}`) &&
              q.x >= 0 &&
              q.z >= 0 &&
              q.x < this.col!.index.world.size.x &&
              q.z < this.col!.index.world.size.z &&
              this.col!.index.standable(q.x, q.y, q.z) &&
              (q.y > 0 || this.col!.index.world.ground[q.z * this.col!.index.world.size.x + q.x] !== "w") &&
              this.freeLanding(q.x, q.y, q.z, o),
          );
        cell = round[0] ?? land;
      }
      used.add(`${cell.x},${cell.z}`);
      this.stepOff(o, boat, cell);
    }
  }

  /** Off the boat onto cell `land`, facing away from the boat; waves 👋. */
  private stepOff(c: Mover, boat: Mover, land: { x: number; y: number; z: number }) {
    c.aboard = null;
    c.seat = undefined;
    const at = { x: land.x + 0.5, y: land.y + 1, z: land.z + 0.5, r: c.body.r, h: c.body.h };
    const y = this.col!.support(at, land.y + 1);
    Object.assign(c.body, { x: at.x, y, z: at.z });
    c.shownY = y;
    c.vy = 0;
    c.onGround = true;
    c.goal = [];
    c.idle = 1.2;
    c.yaw = Math.atan2(at.x - boat.body.x, at.z - boat.body.z);
    c.say?.el?.remove();
    c.say = { text: "👋", delay: 0.2, left: 2, el: null, quiet: true };
  }

  /** Robot arms: each now and then lifts a figure beside it onto a belt beside it. */
  private armStep(dt: number) {
    const arms = this.props.arms();
    const here = new Set(arms.map((a) => a.key));
    // Gone to an arm to be lifted: gives up after a while, or if the arm's gone.
    for (const m of this.movers.values())
      if (m.armWait && ((m.armWait.left -= dt) <= 0 || !here.has(m.armWait.key))) m.armWait = null;
    // An arm taken away: whoever it held drops where it is.
    for (const [key, j] of this.armJobs)
      if (!here.has(key)) {
        if (j.m.lift === key) j.m.lift = null;
        this.armJobs.delete(key);
      }
    for (const a of arms) {
      const pose = this.armPoses.get(a.key) ?? ARM_REST;
      const j = this.armJobs.get(a.key);
      if (!j) {
        // Someone came to be lifted and is standing by: at once.
        const waiting = [...this.movers.values()].some(
          (m) =>
            m.armWait?.key === a.key &&
            !m.goal.length &&
            Math.hypot(m.body.x - a.x - 0.5, m.body.z - a.z - 0.5) < 1.6,
        );
        if (waiting) {
          this.armStart(a, pose);
          if (this.armJobs.has(a.key)) continue;
        }
        const cool = (this.armCool.get(a.key) ?? 2 + Math.random() * 3) - dt;
        this.armCool.set(a.key, cool);
        if (cool <= 0) {
          this.armCool.set(a.key, 2.5 + Math.random() * 2);
          if (Math.random() < ARM_CHANCE) this.armStart(a, pose);
        }
        continue;
      }
      // The figure was taken away (picked up by the player, removed).
      const held = j.stage === "lift" || j.stage === "swing" || j.stage === "lower";
      if (!this.movers.has(j.m.pieceKey) || (held && j.m.lift !== a.key)) {
        if (j.m.lift === a.key) j.m.lift = null;
        this.armNext(a.key, j, "back", ARM_REST);
      }
      j.t += dt / ARM_TIME[j.stage];
      const u = Math.min(1, j.t);
      const now = lerpPose(j.from, j.to, u * u * (3 - 2 * u));
      this.props.armPose(a.key, now);
      this.armPoses.set(a.key, now);
      // Hanging from the claws by its head.
      if (j.m.lift === a.key) {
        const g = this.props.armGrab(a.key);
        if (g) Object.assign(j.m.body, { x: g.x, y: g.y + 0.08 - j.m.body.h, z: g.z });
        j.m.shownY = j.m.body.y;
      }
      if (u < 1) continue;
      const m = j.m;
      switch (j.stage) {
        case "reach":
          this.armNext(a.key, j, "grip", { ...now, grip: 1 });
          break;
        case "grip": {
          m.lift = a.key;
          m.onGround = false;
          m.vy = 0;
          // Up, a little out from the arm toward where it was.
          const c = new THREE.Vector3(a.x + 0.5, a.y, a.z + 0.5);
          const out = new THREE.Vector3(m.body.x - c.x, 0, m.body.z - c.z).normalize().multiplyScalar(0.6);
          const up = this.props.armSolve(
            a.key,
            c
              .clone()
              .add(out)
              .setY(a.y + 1.75),
          );
          this.armNext(a.key, j, "lift", { ...(up ?? now), grip: 1 });
          break;
        }
        case "lift": {
          const down = this.props.armSolve(a.key, j.belt.clone().setY(j.belt.y + m.body.h + 0.6));
          this.armNext(a.key, j, "swing", { ...now, yaw: down?.yaw ?? now.yaw });
          break;
        }
        case "swing": {
          const down = this.props.armSolve(a.key, j.belt.clone().setY(j.belt.y + m.body.h - 0.08 + 0.04));
          this.armNext(a.key, j, "lower", { ...(down ?? now), grip: 1 });
          break;
        }
        case "lower":
          // Let go: onto the belt, which carries it off.
          m.lift = null;
          Object.assign(m.body, { x: j.belt.x, y: j.belt.y + 0.02, z: j.belt.z });
          m.shownY = m.body.y;
          m.vy = 0;
          m.idle = 1.5;
          m.say?.el?.remove();
          m.say = { text: "😄", delay: 0.2, left: 2, el: null, quiet: true };
          this.armNext(a.key, j, "drop", { ...now, grip: 0 });
          break;
        case "drop":
          this.armNext(a.key, j, "back", ARM_REST);
          break;
        case "back":
          this.armJobs.delete(a.key);
          this.armCool.set(a.key, 8 + Math.random() * 8);
          break;
      }
    }
  }

  private armNext(key: string, j: ArmJob, stage: ArmStage, to: ArmPose) {
    j.from = this.armPoses.get(key) ?? ARM_REST;
    j.to = to;
    j.stage = stage;
    j.t = 0;
  }

  /** Looks for a figure standing beside the arm and a belt beside it; reaches for the figure. */
  private armStart(a: { key: string; x: number; y: number; z: number }, pose: ArmPose) {
    const col = this.col!;
    const belts: THREE.Vector3[] = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        const top = col.beltIn(a.x + dx, a.z + dz, a.y);
        if (top !== null) belts.push(new THREE.Vector3(a.x + dx + 0.5, top, a.z + dz + 0.5));
      }
    if (!belts.length) return;
    const cx = a.x + 0.5,
      cz = a.z + 0.5;
    let best: Mover | null = null;
    let bd = 1.6;
    for (const m of this.movers.values()) {
      // Walkers and hoppers (Oopi and the platformer figures hop).
      if (m.item.category !== "character" || (m.movement !== "walk" && m.movement !== "hop") || !m.onGround)
        continue;
      if (m.visit || m.ride || m.dance || m.knock || m.lift || m.talk > 0) continue;
      if (isDown(m) || fighting(m)) continue;
      const b = m.body;
      if (Math.abs(b.y - a.y) > 0.3 || col.belt(b)) continue;
      const d = Math.hypot(b.x - cx, b.z - cz);
      if (d > 0.6 && d < bd) {
        bd = d;
        best = m;
      }
    }
    if (!best) return;
    const m = best;
    m.armWait = null;
    const reach = this.props.armSolve(
      a.key,
      new THREE.Vector3(m.body.x, m.body.y + m.body.h - 0.08, m.body.z),
    );
    if (!reach) return;
    // It stands still to be picked up.
    m.goal = [];
    m.tail = null;
    m.v = 0;
    m.partner = null;
    m.idle = 30;
    m.say?.el?.remove();
    m.say = { text: "😮", delay: 0.6, left: 2, el: null, quiet: true };
    this.armJobs.set(a.key, {
      m,
      stage: "reach",
      t: 0,
      from: pose,
      to: reach,
      belt: belts[Math.floor(Math.random() * belts.length)]!,
    });
  }

  /**
   * A shot at `p` (flying `dir`). From the ballista or the cannon: any figure
   * there is hit, knocked along it with a hop, and knocked out (DECISIONS.md
   * 101, 135). From a fighter (an arrow, a spell): only a foe of the shooter
   * is hit, and hurt; it flies on past anyone else. Not whoever fired it, nor
   * one sitting, asleep, riding or in a boat.
   */
  private shotHits(p: THREE.Vector3, dir: THREE.Vector3, key: string, by?: ShotBy): boolean {
    for (const m of this.movers.values()) {
      if (
        m.item.category !== "character" ||
        (m.movement !== "walk" && m.movement !== "hop") ||
        m.dance ||
        m.ride ||
        m.aboard ||
        m.lift ||
        isDown(m)
      )
        continue;
      if (by ? m.pieceKey === by.key || !foes(by.side, m.fight?.side ?? null) : m.knock) continue;
      if (m.visit?.key === key && m.visit.playing) continue;
      const b = m.body;
      if (Math.abs(p.x - b.x) > b.r + 0.08 || Math.abs(p.z - b.z) > b.r + 0.08) continue;
      if (p.y < b.y - 0.05 || p.y > b.y + b.h + 0.05) continue;
      if (by) {
        this.hit(m, by.attack, dir, this.movers.get(by.key) ?? null);
        return true;
      }
      if (m.visit) this.leaveMachine(m);
      m.goal = [];
      m.partner = null;
      m.talk = 0;
      m.v = 0;
      m.knock = { vx: dir.x * KNOCK, vz: dir.z * KNOCK, t: 0.6 };
      m.vy = Math.sqrt(2 * GRAVITY * 0.3);
      m.onGround = false;
      m.idle = 1.4;
      m.say?.el?.remove();
      m.say = { text: "😵", delay: 0, left: 2, el: null, quiet: true };
      this.sound.machine(`hit@${m.pieceKey}`, "bonk", b.x, b.y + b.h / 2, b.z);
      if (!this.peace) this.hit(m, "siege", dir, null);
      return true;
    }
    return false;
  }

  // --- fighting (DECISIONS.md 135) ---

  /** Not to be fought just now: knocked out, held up by an arm, in a boat, a catapult, asleep. */
  private outOfFight(m: Mover): boolean {
    return isDown(m) || !!m.lift || !!m.aboard || riding(m) || (m.ride?.stage ?? "walk") !== "walk";
  }

  /**
   * Each frame: knocked-out figures lie, vanish and come back; the hurt
   * heal; fighters look for a foe, close in (or keep their distance, if they
   * shoot), turn to it and strike.
   */
  private combatStep(dt: number) {
    const all = [...this.movers.values()].filter((m) => m.fight);
    const view = (m: Mover) => ({
      id: m.pieceKey,
      side: m.fight!.side,
      x: m.body.x,
      z: m.body.z,
      out: this.outOfFight(m),
    });
    const views = all.filter((m) => m.fight!.side).map(view);
    for (const m of all) {
      const f = m.fight!;
      if (f.back >= 0 && (f.back += dt) > 0.6) f.back = -1;
      if (f.down >= 0) {
        this.downStep(m, dt);
        continue;
      }
      f.calm += dt;
      f.cool -= dt;
      f.swing -= dt;
      if (f.calm > REGEN.after && f.hp < f.max) f.hp = Math.min(f.max, f.hp + REGEN.perSecond * dt);
      if (!f.side || this.devCalm || this.peace || this.outOfFight(m) || m.knock) {
        f.target = null;
        continue;
      }
      // Off to a rack for a weapon first: fights once it has one.
      if (m.visit?.job === "take") continue;
      // Manning a ballista or cannon: turns it on its foe, and fires (startPlay).
      if (f.gun) {
        if (m.visit?.key === f.gun.key) {
          const foe = f.gun.foe;
          if (!this.outOfFight(foe)) {
            const a = this.props.aimFor(f.gun.key, foe.body);
            if (a) this.props.aimAt(f.gun.key, a.turn);
          } else if (!m.visit.playing) {
            // Its foe's gone before it got there: back to fighting.
            this.leaveMachine(m);
            f.gun = null;
          }
          f.target = null;
          continue;
        }
        f.gun = null;
      }
      if ((f.scan -= dt) <= 0) {
        f.scan = 0.4 + Math.random() * 0.25;
        if (this.manSiege(m)) continue;
        const home = { x: m.home.x + 0.5, z: m.home.z + 0.5 };
        // Only foes it can see; one it's after is chased a while out of sight (round a corner).
        const sees = (o: { id: string }) => {
          const other = this.movers.get(o.id);
          if (!other) return false;
          if (other === f.target && f.unseen < MEMORY) return true;
          return this.col!.sees(eye(m), eye(other));
        };
        const t = pickTarget(view(m), home, views, f.target?.pieceKey ?? null, sees);
        const was = f.target;
        f.target = t ? (this.movers.get(t.id) ?? null) : null;
        if (f.target !== was) {
          f.unseen = 0;
          f.look = 0;
        }
        if (f.target && !was) {
          // A foe! Whatever it was doing can wait.
          this.leaveMachine(m);
          // Bare-handed with a rack of weapons near: a weapon first.
          if (f.style === "melee" && !m.carry && this.goPlay(m, { job: "take" })) continue;
          this.leaveRide(m);
          m.armWait = null;
          m.talk = 0;
          m.partner = null;
          m.say?.el?.remove();
          m.say = { text: f.side === "dark" ? "😠" : "⚔️", delay: 0, left: 1.2, el: null, quiet: true };
        }
        if (f.target) this.closeIn(m, f.target);
      }
      const t = f.target;
      if (!t) continue;
      // Turned on a foe (hit from behind) on its way to a catapult: the catapult can wait.
      if (m.ride) this.leaveRide(m);
      if (this.outOfFight(t)) {
        f.target = null;
        m.goal = [];
        continue;
      }
      if ((f.look -= dt) <= 0) {
        f.look = LOOK;
        f.inSight = this.col!.sees(eye(m), eye(t));
      }
      f.unseen = f.inSight ? 0 : f.unseen + dt;
      const dx = t.body.x - m.body.x,
        dz = t.body.z - m.body.z;
      const d = Math.hypot(dx, dz);
      const attack = attackOf(f.style, m.carry?.kind ?? null);
      const r = reach(f.style, attack);
      // No blows nor shots through a wall: round it first.
      const inReach = d <= r.max + t.body.r && d >= r.min - 0.3 && f.inSight;
      if (!inReach) {
        if (!m.goal.length) this.closeIn(m, t);
        m.idle = 0;
        continue;
      }
      // In reach: stand, face it, strike when ready.
      m.goal = [];
      m.idle = Math.max(m.idle, 0.3);
      const diff = wrap(Math.atan2(dx, dz) - m.yaw);
      m.yaw = wrap(m.yaw + clamp(diff, -TURN[m.movement] * dt, TURN[m.movement] * dt));
      if (f.cool <= 0 && Math.abs(diff) < 0.45) this.strike(m, t, attack);
    }
  }

  /**
   * A fighter beside a loaded ballista or cannon with a foe in its sights
   * (DECISIONS.md 140): in range, within the arc it turns through, nothing
   * in the way, and nobody but foes near the line (a siege shot knocks out
   * anyone). It steps behind it and fires; the engine turns on the foe
   * meanwhile. Not while a foe is on top of it.
   */
  private manSiege(m: Mover): boolean {
    const f = m.fight!;
    if (f.target && Math.hypot(f.target.body.x - m.body.x, f.target.body.z - m.body.z) < 2.5) return false;
    const engines = this.props.siegesNear(m.body, SIEGE_NEAR);
    if (!engines.length) return false;
    const col = this.col!;
    const foes_ = [...this.movers.values()].filter(
      (o) => o.fight && foes(f.side, o.fight.side) && !this.outOfFight(o),
    );
    for (const l of engines) {
      const mx = l.piece.x + 0.5,
        mz = l.piece.z + 0.5;
      // Its gunner's spot, behind it (as goPlay), reached in a straight line.
      const fr = this.props.front(l);
      const reach = Math.max(0.72, 0.5 + m.body.r + 0.03);
      const spot = {
        x: mx + (fr.x - l.piece.x) * reach,
        y: m.body.y,
        z: mz + (fr.z - l.piece.z) * reach,
      };
      if (Math.hypot(spot.x - m.body.x, spot.z - m.body.z) > 0.3 && !this.walkLine(m.body, spot)) continue;
      const near = foes_
        .map((o) => ({ o, d: Math.hypot(o.body.x - mx, o.body.z - mz) }))
        .filter(({ d }) => d >= SIEGE_RANGE[0] && d <= SIEGE_RANGE[1])
        .sort((a, b) => a.d - b.d);
      for (const { o } of near) {
        const a = this.props.aimFor(l.key, o.body);
        if (!a) continue;
        const to = { x: o.body.x, y: o.body.y + o.body.h * 0.5, z: o.body.z };
        const dx = to.x - a.from.x,
          dz = to.z - a.from.z;
        const len = Math.hypot(dx, dz) || 1;
        // From just clear of the engine (its own cell would block the look).
        const from = { x: a.from.x + (dx / len) * 0.7, y: a.from.y, z: a.from.z + (dz / len) * 0.7 };
        if (!col.sees(from, to)) continue;
        if (this.inLineOfFire(a.from, to, m, o)) continue;
        // To it.
        this.leaveMachine(m);
        this.leaveRide(m);
        m.armWait = null;
        m.talk = 0;
        m.partner = null;
        m.goal = [spot];
        m.tail = null;
        m.best = Infinity;
        m.stuck = 0;
        m.idle = 0;
        m.visit = { key: l.key, yaw: Math.atan2(mx - spot.x, mz - spot.z), playing: false, job: "play" };
        this.props.take(l.key, true);
        this.props.aimAt(l.key, a.turn);
        f.gun = { key: l.key, foe: o };
        f.target = null;
        m.say?.el?.remove();
        m.say = { text: "🎯", delay: 0, left: 1.4, el: null, quiet: true };
        return true;
      }
    }
    return false;
  }

  /** Anyone but the gunner and foes of its side near the line from `a` to `b` (a siege shot would hit them)? */
  private inLineOfFire(
    a: { x: number; z: number },
    b: { x: number; z: number },
    gunner: Mover,
    foe: Mover,
  ): boolean {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const len2 = dx * dx + dz * dz || 1;
    for (const o of this.movers.values()) {
      if (o === gunner || o === foe || o.item.category !== "character" || o.aboard || isDown(o)) continue;
      if (foes(gunner.fight!.side, o.fight?.side ?? null)) continue;
      const t = clamp(((o.body.x - a.x) * dx + (o.body.z - a.z) * dz) / len2, 0, 1.2);
      const px = a.x + dx * t,
        pz = a.z + dz * t;
      if (Math.hypot(o.body.x - px, o.body.z - pz) < o.body.r + 0.45) return true;
    }
    return false;
  }

  /**
   * Heads for a spot in reach of `t` (shooters: their distance off it),
   * DECISIONS.md 137. Straight there when the way is clear; else along the
   * grid (round walls, through gates) to the nearest cell in reach that
   * sees it. Several after one foe come at it from different sides.
   */
  private closeIn(m: Mover, t: Mover) {
    const f = m.fight!;
    const col = this.col!;
    const r = reach(f.style, attackOf(f.style, m.carry?.kind ?? null));
    const want = f.style === "melee" ? r.max * 0.6 + t.body.r : (r.min + r.max) / 2;
    // Its place among those after the same foe: 0 straight on, then right, left, further right…
    let slot = 0;
    for (const o of this.movers.values())
      if (o !== m && o.fight?.target === t && o.fight.down < 0 && o.pieceKey < m.pieceKey) slot++;
    const turnBy = slot === 0 ? 0 : (slot % 2 ? 1 : -1) * Math.ceil(slot / 2) * 0.9;
    let ax = m.body.x - t.body.x,
      az = m.body.z - t.body.z;
    const d = Math.hypot(ax, az) || 1;
    ax /= d;
    az /= d;
    const c = Math.cos(turnBy),
      s = Math.sin(turnBy);
    [ax, az] = [ax * c - az * s, ax * s + az * c];
    const size = col.index.world.size;
    const spot = {
      x: clamp(t.body.x + ax * want, m.body.r, size.x - m.body.r),
      y: m.body.y,
      z: clamp(t.body.z + az * want, m.body.r, size.z - m.body.r),
    };
    m.best = Infinity;
    m.stuck = 0;
    m.idle = 0;
    const walk = m.movement === "hop" ? "hop" : "walk";
    // Close by with nothing between: straight at it.
    if (Math.hypot(m.body.x - t.body.x, m.body.z - t.body.z) < 1.6 && this.walkLine(m.body, spot)) {
      m.goal = [spot];
      return;
    }
    // Else the grid's way to the nearest cell in reach that sees it, corners cut where it's clear.
    const target = eye(t);
    const at = (c: { x: number; y: number; z: number }) => ({
      x: c.x + 0.5,
      y: c.y + m.body.h * 0.8,
      z: c.z + 0.5,
    });
    const here = { x: Math.floor(m.body.x), y: Math.floor(m.body.y + 1e-3), z: Math.floor(m.body.z) };
    const path = pathTo(col.index, here, walk, PATH_STEPS, (c) => {
      const dd = Math.hypot(c.x + 0.5 - t.body.x, c.z + 0.5 - t.body.z);
      return dd <= Math.max(want, 0.7) + 0.5 && dd >= r.min * 0.8 && col.sees(at(c), target);
    });
    if (!path) {
      // No way there in reach: it gives up on that one.
      m.goal = this.walkLine(m.body, spot) ? [spot] : [];
      if (!m.goal.length) f.target = null;
      return;
    }
    const points = path.map((c) => ({ x: c.x + 0.5, y: c.y, z: c.z + 0.5 }));
    if (!points.length || this.walkLine(points.at(-1)!, spot)) points.push(spot);
    let from = 0;
    for (let i = points.length - 1; i > 0; i--)
      if (this.walkLine(m.body, points[i]!)) {
        from = i;
        break;
      }
    m.goal = points.slice(from);
  }

  /** Can a figure walk straight from `a` to `b` (same level): nothing solid at knee height, no water? */
  private walkLine(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean {
    const col = this.col!;
    if (Math.abs(a.y - b.y) > 0.6) return false;
    if (!col.sees({ x: a.x, y: a.y + 0.3, z: a.z }, { x: b.x, y: b.y + 0.3, z: b.z })) return false;
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3);
    const level = Math.floor(Math.max(a.y, b.y) + 1e-3);
    for (let i = 1; i <= n; i++) {
      const x = Math.floor(a.x + ((b.x - a.x) * i) / n),
        z = Math.floor(a.z + ((b.z - a.z) * i) / n);
      const ter = terrainAt(col.index, { x, y: level, z });
      if (ter === "water" || ter === "river") return false;
    }
    return true;
  }

  /** A blow (up close) or a shot (an arrow, a spell) at `t`. */
  private strike(m: Mover, t: Mover, attack: Exclude<Attack, "siege">) {
    const f = m.fight!;
    f.cool = STRIKE_COOLDOWN[attack] * (0.85 + Math.random() * 0.3);
    f.swing = attack === "arrow" || attack === "magic" ? 0.6 : 0.45;
    const b = m.body;
    const dir = new THREE.Vector3(t.body.x - b.x, 0, t.body.z - b.z).normalize();
    if (attack === "arrow" || attack === "magic") {
      const from = new THREE.Vector3(
        b.x + dir.x * (b.r + 0.12),
        b.y + b.h * 0.55,
        b.z + dir.z * (b.r + 0.12),
      );
      const model = attack === "arrow" ? heldModel("arrow") : null;
      if (model) model.position.copy(from);
      if (attack === "arrow" && !model) void loadHeld();
      this.shots.fire({
        key: m.pieceKey,
        kind: attack,
        from,
        dir,
        model,
        cells: {
          x0: b.x - b.r - 0.05,
          x1: b.x + b.r + 0.05,
          z0: b.z - b.r - 0.05,
          z1: b.z + b.r + 0.05,
          y: b.y,
        },
        by: { key: m.pieceKey, side: f.side!, attack },
      });
      this.sound.machine(
        `fight@${m.pieceKey}`,
        attack === "arrow" ? "twang" : "zap",
        b.x,
        b.y + b.h / 2,
        b.z,
      );
      return;
    }
    this.sound.machine(`fight@${m.pieceKey}`, attack === "fist" ? "bonk" : "clang", b.x, b.y + b.h / 2, b.z);
    this.hit(t, attack, dir, m);
  }

  /** `m` is hurt by `attack` (from `by`, flying `dir`): a little shove, and knocked out at no health left. */
  private hit(m: Mover, attack: Attack, dir: THREE.Vector3, by: Mover | null) {
    const f = m.fight;
    if (!f || f.down >= 0) return;
    const r = hurt(f.hp, attack);
    f.hp = r.hp;
    f.calm = 0;
    // Hit from out of sight: it turns on whoever did it.
    if (by && f.side && foes(f.side, by.fight?.side ?? null) && !f.target && !this.devCalm && !this.peace)
      f.target = by;
    if (attack !== "siege" && !m.knock) m.knock = { vx: dir.x * 1.4, vz: dir.z * 1.4, t: 0.2 };
    if (r.down) this.knockOut(m);
  }

  /** No health left: down it goes, dropping what it was doing (a weapon goes back to a rack). */
  private knockOut(m: Mover) {
    const f = m.fight!;
    f.down = 0;
    f.hp = 0;
    f.target = null;
    f.swing = 0;
    this.leaveMachine(m);
    this.leaveRide(m);
    m.goal = [];
    m.v = 0;
    m.talk = 0;
    m.partner = null;
    m.armWait = null;
    m.hops = 0;
    if (m.carry) {
      const at = { x: m.body.x, y: Math.round(m.body.y), z: m.body.z };
      const rack = this.props.racksNear(at, RADIUS * 3, "room")[0];
      if (rack) this.props.putWeapon(rack.key, m.carry.kind);
      m.carry = null;
    }
    for (const o of this.movers.values()) if (o.fight?.target === m) o.fight.target = null;
    // (A siege shot already said 😵.)
    if (m.say?.text !== "😵") {
      m.say?.el?.remove();
      m.say = { text: "💫", delay: 0, left: DOWN.lie, el: null, quiet: true };
    }
    const b = m.body;
    this.sound.machine(`down@${m.pieceKey}`, "thud", b.x, b.y + b.h / 2, b.z);
  }

  /** Knocked out: lies, is gone, then is back where it was placed, as good as new. */
  private downStep(m: Mover, dt: number) {
    const f = m.fight!;
    f.down += dt;
    f.bar?.remove();
    f.bar = null;
    if (f.down < DOWN.lie + DOWN.gone) return;
    const b = m.body;
    Object.assign(b, { x: m.home.x + 0.5, y: m.home.y, z: m.home.z + 0.5 });
    b.y = this.col ? this.col.support(b, m.home.y + 1) : m.home.y;
    m.shownY = b.y;
    m.vy = 0;
    m.onGround = true;
    m.knock = null;
    m.v = 0;
    m.goal = [];
    m.idle = 1;
    f.down = -1;
    f.back = 0;
    f.hp = f.max;
    f.calm = 99;
    f.cool = 1;
    m.say = { text: "✨", delay: 0, left: 1.4, el: null, quiet: true };
    this.sound.machine(`back@${m.pieceKey}`, "poof", b.x, b.y + b.h / 2, b.z);
  }

  /** The health bar over a hurt figure's head: the fill its health, the frame its side's colour. */
  private healthBar(m: Mover) {
    const f = m.fight;
    if (!f || !this.layer) return;
    const show = f.down < 0 && f.hp < f.max - 0.5 && m.group.visible;
    if (!show) {
      f.bar?.remove();
      f.bar = null;
      return;
    }
    if (!f.bar) {
      f.bar = document.createElement("div");
      f.bar.className = `hpbar ${f.side ?? "none"}`;
      f.bar.append(document.createElement("i"));
      this.layer.append(f.bar);
    }
    const box = m.prep.box;
    const head = new THREE.Vector3(m.body.x, m.shownY + (box.max.y - box.min.y) + 0.08, m.body.z);
    head.project(this.scene.camera);
    const hidden = head.z > 1 || Math.abs(head.x) > 1.2 || Math.abs(head.y) > 1.2;
    f.bar.style.display = hidden ? "none" : "";
    f.bar.style.left = `${((head.x + 1) / 2) * this.layer.clientWidth}px`;
    f.bar.style.top = `${((1 - head.y) / 2) * this.layer.clientHeight}px`;
    const fill = f.bar.firstElementChild as HTMLElement;
    const part = f.hp / f.max;
    fill.style.width = `${Math.round(part * 100)}%`;
    fill.style.background = part > 0.6 ? "#3fbf5a" : part > 0.3 ? "#f2b632" : "#e0483d";
  }

  /** Puts `kind` in the figure's right hand (or empties it). */
  private hold(m: Mover, kind: Held | null) {
    if ((m.held?.kind ?? null) === kind) return;
    m.held?.obj.removeFromParent();
    m.held = null;
    if (!kind) return;
    const arm = m.anim?.object.getObjectByName("arm-right");
    const o = heldModel(kind);
    if (!o) void loadHeld(); // tried again next frame
    if (!arm || !o) return;
    gripOn(kind, o);
    arm.add(o);
    m.held = { kind, obj: o };
  }

  /** Movers bump into each other: push overlapping pairs apart, if there is room. */
  private separate() {
    const list = [...this.movers.values()];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        if (riding(list[i]!) || riding(list[j]!) || isDown(list[i]!) || isDown(list[j]!)) continue;
        const a = list[i]!.body,
          b = list[j]!.body;
        if (Math.abs(a.y - b.y) > Math.min(a.h, b.h)) continue;
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        // Two vehicles pass each other in their lanes without bumping.
        const cars = list[i]!.movement === "drive" && list[j]!.movement === "drive";
        const overlap = (cars ? Math.min(a.r, LANE) + Math.min(b.r, LANE) : a.r + b.r) - d;
        if (overlap <= 0) continue;
        this.maybeChat(list[i]!, list[j]!);
        const nx = d > 1e-4 ? dx / d : 1,
          nz = d > 1e-4 ? dz / d : 0;
        const push = Math.min(overlap / 2, 0.05);
        this.nudge(list[i]!, -nx * push, -nz * push);
        this.nudge(list[j]!, nx * push, nz * push);
      }
  }

  /**
   * While building, show where each mover lives: its home cell (the saved
   * spot; placing there is refused) and a line from it to the mover.
   */
  set showHomes(on: boolean) {
    if (this.homes.visible === on) return;
    this.homes.visible = on;
    if (on) for (const m of this.movers.values()) this.tether(m);
    this.scene.render();
  }

  private tether(m: Mover) {
    const line = m.home3d.children[1] as THREE.Line;
    const pos = line.geometry.getAttribute("position") as THREE.BufferAttribute;
    const box = m.prep.box;
    const top = m.group.position.y + box.min.y + (box.max.y - box.min.y) * 0.5;
    const [hx, hy, hz] = m.home3d.userData.centre as [number, number, number];
    pos.setXYZ(0, hx, hy, hz);
    pos.setXYZ(1, m.body.x, Math.max(top, hy), m.body.z);
    pos.needsUpdate = true;
    line.geometry.computeBoundingSphere();
    // Hide the line while it's home: only the marker then.
    line.visible = Math.hypot(m.body.x - hx, m.body.z - hz) > 0.6;
  }

  /** Two movers bumped: a short chat, unless either chatted lately or enough bubbles are up. */
  private maybeChat(a: Mover, b: Mover) {
    if (!this.layer || a.talk > 0 || b.talk > 0 || a.cooldown > 0 || b.cooldown > 0) return;
    if (a.visit || b.visit) return; // on the way to a game, or playing
    if (fighting(a) || fighting(b) || isDown(a) || isDown(b)) return;
    if (a.aboard || b.aboard || a.board || b.board) return; // in a boat, or going to one
    let up = 0;
    for (const m of this.movers.values()) if (m.say) up++;
    if (up + 2 > MAX_BUBBLES) return;
    // What they say (chatter.ts): two lines, sometimes a third (DECISIONS.md 104).
    const lines = (key: string) => t(`hub.chatter.${key}`);
    const speaker = (m: Mover): Speaker => ({
      voice: voiceOf(m.item),
      animal: m.item.id.slice(m.item.id.indexOf(".") + 1),
      carry: m.carry && m.held ? m.carry.kind : null,
    });
    const turns = converse(speaker(a), speaker(b), dayPart(this.scene.timeOfDay), lines, Math.random);
    // When each line starts and how long it shows: the answer comes 0.8 s
    // in; a third line follows the first speaker's first bubble.
    const three = turns.length > 2;
    const at = [0, REPLY_DELAY, TALK - 0.4];
    const shown = three ? [2, 1.8, 1.8] : [TALK, TALK - REPLY_DELAY];
    const talk = three ? at[2]! + shown[2]! : TALK;
    const pair = [a, b] as const;
    for (const m of pair) {
      m.talk = talk;
      m.cooldown = COOLDOWN + Math.random() * 6;
      m.partner = m === a ? b : a;
      m.v = 0;
      m.say = null;
    }
    turns.forEach((turn, i) => {
      const m = pair[turn.who];
      if (!m.say) m.say = { text: turn.text, delay: at[i]!, left: shown[i]!, el: null };
      else m.say.then = { text: turn.text, delay: at[i]! - (m.say.delay + m.say.left), left: shown[i]! };
    });
  }

  /** Shows, moves and ends speech bubbles; they sit above the mover's head. */
  private bubbles(m: Mover, dt: number) {
    m.cooldown -= dt;
    const s = m.say;
    if (!s || !this.layer) return;
    if (s.delay > 0) {
      s.delay -= dt;
      return;
    }
    if (!s.el) {
      s.el = document.createElement("div");
      s.el.className = `bubble ${voiceOf(m.item).kind}`;
      s.el.textContent = s.text;
      this.layer.append(s.el);
      if (!s.quiet) this.sound.talk(this.emitter(m), s.text);
    }
    s.left -= dt;
    if (s.left <= 0) {
      s.el.remove();
      m.say = s.then ? { ...s.then, delay: Math.max(0, s.then.delay), el: null } : null;
      return;
    }
    const box = m.prep.box;
    const head = new THREE.Vector3(m.body.x, m.body.y + (box.max.y - box.min.y) + 0.2, m.body.z);
    head.project(this.scene.camera);
    const hidden = head.z > 1 || Math.abs(head.x) > 1.2 || Math.abs(head.y) > 1.2;
    s.el.style.display = hidden ? "none" : "";
    s.el.style.left = `${((head.x + 1) / 2) * this.layer.clientWidth}px`;
    s.el.style.top = `${((1 - head.y) / 2) * this.layer.clientHeight}px`;
    // Fade in and out.
    s.age = (s.age ?? 0) + dt;
    s.el.style.opacity = String(Math.min(1, s.age * 5, s.left * 3));
  }

  private nudge(m: Mover, dx: number, dz: number) {
    const b = m.body;
    const to = { ...b, x: b.x + dx, z: b.z + dz };
    const ok =
      m.movement === "fly"
        ? freeAir(this.col!, to)
        : tryGround(this.col!, b, to, m.movement, m.onGround) === true;
    if (ok) {
      b.x = to.x;
      b.z = to.z;
    }
  }

  private place(m: Mover, lift: number, extraYaw: number) {
    // Feet at the body position; turn around the model's centre, not its origin.
    const c = m.prep.box.getCenter(new THREE.Vector3());
    // Asleep: on its back, head to the bed's head, its middle over the pad.
    if (m.dance?.lie && m.dance.stage === "dance") {
      const face = facingYaw(m.item);
      const q = new THREE.Quaternion()
        .setFromAxisAngle(new THREE.Vector3(0, 1, 0), m.yaw + face)
        .multiply(
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0),
            face ? Math.PI / 2 : -Math.PI / 2,
          ),
        );
      // Lies on the back of its body, not on a hat brim, hair or cape sticking out further.
      const back = backOf(m.prep);
      const half = face ? back.max - c.z : c.z - back.min;
      const b = m.body;
      m.group.position.set(b.x, b.y + half, b.z).sub(c.clone().applyQuaternion(q));
      m.group.quaternion.copy(q);
      return;
    }
    const q = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      m.yaw + extraYaw + facingYaw(m.item),
    );
    // Knocked out (DECISIONS.md 138): reels on its feet, dizzy (a wobble and
    // a slow turn), then fades away where it stands, a little smaller; then
    // pops back in at home. Turned and sized about its feet, so it stays on
    // the ground.
    const f = m.fight;
    m.group.visible = !f || f.down < DOWN.lie;
    let size = f && f.back >= 0 ? popIn(f.back) : 1;
    if (f && f.down >= 0) {
      const t = f.down;
      const calm = Math.max(0, 1 - t / DOWN.lie);
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, Math.min(t, DOWN.reel) * 2.2 + t * 0.8));
      q.multiply(
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(Math.sin(t * 9), 0, Math.cos(t * 9)),
          0.16 * calm,
        ),
      );
      const u = clamp((t - DOWN.reel) / DOWN.fade, 0, 1);
      size *= 1 - 0.25 * u;
      fade(m.group, 1 - u);
    } else if (f) fade(m.group, 1);
    const b = m.body;
    // Boats ride the water surface, fish swim just under it (water sits below level 0, §10.8).
    if (b.y < 0.01 && (m.movement === "sail" || m.movement === "swim"))
      lift += m.movement === "sail" ? WATER_Y - 0.08 : WATER_Y - 0.12;
    // Its feet (the bottom of its box, under its middle) at the body position.
    const feet = new THREE.Vector3(c.x, m.prep.box.min.y, c.z).applyQuaternion(q).multiplyScalar(size);
    m.group.scale.setScalar(size);
    m.group.position.set(b.x, m.shownY + lift, b.z).sub(feet);
    m.group.quaternion.copy(q);
  }

  /** Dev/test: where every mover is and what it is doing. */
  /** Dev/test: figures use things only when sent (devUse). */
  devCalm = false;
  /** Fighting switched off in Settings (DECISIONS.md 136): nobody fights, and shots only knock figures along. */
  peace = false;

  /** Dev/test: an idle figure goes to use `itemId` (a machine, a seat), the nearest first. Returns which figure. */
  /** `who`: only that figure (an item id), taken off whatever it's doing. */
  devUse(itemId: string, who?: string): string | null {
    const boat = [...this.movers.values()].find((b) => b.item.id === itemId);
    const at = this.props.find(itemId) ?? (boat ? { x: boat.body.x, z: boat.body.z } : null);
    if (!at) return null;
    const near = [...this.movers.values()].sort(
      (a, b) => Math.hypot(a.home.x - at.x, a.home.z - at.z) - Math.hypot(b.home.x - at.x, b.home.z - at.z),
    );
    for (const m of near) {
      if (who && m.item.id !== who) continue;
      if (who) {
        m.dance = null;
        m.goal = [];
      }
      if (m.item.category === "character" && !m.dance && !m.ride) {
        if (m.visit) this.leaveMachine(m);
        if (CREW[itemId]) {
          // A boat: to its shore, to board it.
          if (m.aboard || m.board || !this.goBoard(m, itemId)) continue;
          m.idle = 0;
          return m.item.id;
        }
        const spec = MACHINES[itemId];
        const job: Job = spec?.sleep
          ? "sleep"
          : spec?.rack
            ? m.carry
              ? "return"
              : "take"
            : spec?.forge
              ? "forge"
              : "play";
        if (this.goPlay(m, { only: itemId, job })) {
          // As plan() does after choosing a goal.
          m.best = Infinity;
          m.stuck = 0;
          m.idle = 0;
          return m.item.id;
        }
      }
    }
    return null;
  }

  debugState() {
    return [...this.movers.values()].map((m) => ({
      id: m.item.id,
      movement: m.movement,
      x: m.body.x,
      y: m.body.y,
      z: m.body.z,
      v: m.v,
      onGround: m.onGround,
      goal: m.goal.at(-1) ?? null,
      next: m.goal[0] ?? null,
      goals: m.goal.length,
      yaw: m.yaw,
      idle: m.idle,
      stuck: m.stuck,
      visit: m.visit
        ? `${m.visit.key.split("@")[0]}${m.visit.playing ? " (using)" : m.visit.wait !== undefined ? " (waiting)" : m.visit.join ? " (joining)" : ""}`
        : null,
      dancing: m.dance?.stage === "dance",
      sitting: m.dance?.sit === true && !m.dance.lie && m.dance.stage === "dance",
      sleeping: m.dance?.lie === true && m.dance.stage === "dance",
      clip: m.anim?.clip ?? null,
      talk: m.talk,
      say: m.say && m.say.delay <= 0 ? m.say.text : null,
      ride: m.ride?.stage ?? null,
      carry: m.carry?.kind ?? null,
      lift: m.lift ?? null,
      aboard: m.aboard?.item.id ?? null,
      boarding: m.board?.boat.item.id ?? null,
      crew: m.crew?.item.id ?? null,
      deck: (m.extra ?? []).filter((o) => o.aboard === m).map((o) => o.item.id),
      seat: m.seat ?? null,
      landing: m.landing ?? null,
      held: m.held?.kind ?? null,
      side: m.fight?.side ?? null,
      hp: m.fight ? Math.round(m.fight.hp) : null,
      maxHp: m.fight?.max ?? null,
      down: m.fight ? m.fight.down : -1,
      target: m.fight?.target?.item.id ?? null,
      gun: m.fight?.gun ? `${m.fight.gun.key.split("@")[0]} at ${m.fight.gun.foe.item.id}` : null,
      home: { x: m.home.x, z: m.home.z },
    }));
  }

  /** Dev/test: how many animals have been thrown, and how far each flew. */
  readonly launches: { id: string; from: [number, number]; to: [number, number] }[] = [];

  dispose() {
    this.gen++;
    for (const m of this.movers.values()) {
      removeHeadlights(m.group);
      m.anim?.dispose();
      m.say?.el?.remove();
      disposeMarker(m.home3d);
    }
    this.scene.scene.remove(this.homes);
    this.scene.scene.remove(this.root);
    this.scene.onTick = null;
    this.sound.dispose();
    this.props.dispose();
    this.shots.dispose();
  }
}

/** Marker colours by kind of mover. */
const HOME_COLOUR: Record<string, number> = { creature: 0xffa63d, character: 0x4fa8ff, vehicle: 0xffd84a };

let homeTexture: THREE.Texture | null = null;
/** A rounded square outline with a soft fill, white (tinted per marker). */
function markerTexture(): THREE.Texture {
  if (homeTexture) return homeTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.beginPath();
  g.roundRect(10, 10, 108, 108, 26);
  g.fillStyle = "rgba(255,255,255,0.4)";
  g.fill();
  g.lineWidth = 14;
  g.strokeStyle = "#fff";
  g.setLineDash([22, 12]);
  g.stroke();
  homeTexture = new THREE.CanvasTexture(c);
  homeTexture.colorSpace = THREE.SRGBColorSpace;
  return homeTexture;
}

/** A mover's home: an outline over its footprint cells, and the line to the mover. */
function homeMarker(item: Item, rot: number, at: Cell, piece: number): THREE.Group {
  const [w, , d] = footprint(item, rot);
  const colour = HOME_COLOUR[item.category] ?? 0xffffff;
  // Boats' cells are water: lie on the water, not on the hidden ground plane.
  const y =
    at.y + (at.y === 0 && (item.movement === "sail" || item.movement === "swim") ? WATER_Y + 0.02 : 0.03);
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.08, d - 0.08).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: markerTexture(),
      color: colour,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }),
  );
  plate.position.set(at.x + w / 2, y, at.z + d / 2);
  plate.renderOrder = 2;
  plate.userData.piece = piece;
  const line = new THREE.Line(
    new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(new Float32Array(6), 3),
    ),
    new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: 0.8, depthTest: false }),
  );
  line.renderOrder = 3;
  line.frustumCulled = false;
  const g = new THREE.Group();
  g.add(plate, line);
  g.userData.centre = [plate.position.x, y, plate.position.z];
  return g;
}

function disposeMarker(g: THREE.Group) {
  for (const o of g.children) {
    const m = o as THREE.Mesh;
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  }
}

/** The way a yaw faces, to the nearest quarter (yaw 0 faces +Z, south). */
function headingOf(yaw: number): Dir {
  const q = Math.round(yaw / (Math.PI / 2));
  return (["s", "e", "n", "w"] as const)[((q % 4) + 4) % 4]!;
}

/** Between two arm poses (its base turning the short way round). */
function lerpPose(a: ArmPose, b: ArmPose, u: number): ArmPose {
  const turn = wrap(b.yaw - a.yaw);
  return {
    yaw: a.yaw + turn * u,
    b1: a.b1 + (b.b1 - a.b1) * u,
    b2: a.b2 + (b.b2 - a.b2) * u,
    grip: a.grip + (b.grip - a.grip) * u,
  };
}
