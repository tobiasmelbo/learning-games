// Props that live (DECISIONS.md 83): a gate that swings open as someone
// walks through, the planet hologram turning and glowing blue, the satellite
// dish scanning the sky, the Christmas tree's lights twinkling, the jewel
// spinning and glinting, the star shining, buoys bobbing, lily pads riding
// the ripples and drifting round on their stems, and arcade
// machines that light up and play while a figure plays them. Castle pieces
// (DECISIONS.md 87): the gate's door swings open, torch flames flicker, and
// catapults and trebuchets swing their arms to throw animals (creatures.ts).
//
// The instanced path in scene.ts draws one shared mesh per item, so it can't
// move one piece's parts: these items are drawn here instead, one model clone
// per piece (scene.skipItem). There are few of them in a world.

import * as THREE from "three";
import type { Item } from "../catalog/schema";
import type { MachineKind } from "../audio/recipes";
import type { Piece, World } from "../storage/schema";
import { loadGltf, loadPrepared, pieceMatrix, type Prepared } from "./models";
import { glowTexture, type HubScene } from "./scene";
import { heldModel, loadHeld, type Weapon } from "./held";
import { TvScreen } from "./tv";
import type { Fired, ShotKind } from "./projectiles";
import { waterSlope, waterSwell } from "./terrain";
import { WorldIndex, footprint, pieceKey, turn, wallEdge, type Dir } from "./world";

type Kind =
  | "gate"
  | "planet"
  | "dish"
  | "tree"
  | "gem"
  | "star"
  | "buoy"
  | "lily"
  | "machine"
  | "castleGate"
  | "torch"
  | "launcher"
  | "spring"
  | "arm";

/** Throwing machines (DECISIONS.md 87): the arm's node, how far it swings, how far it throws. */
interface Launcher {
  arm: string;
  /** Swing about the model's z axis, radians (negative: the long end goes up and over toward +x). */
  swing: number;
  /** Where the load sits, in the arm's space (the bucket, the sling's pouch). */
  seat: [number, number, number];
  /** How far it throws, cells. */
  reach: [number, number];
}
const LAUNCHERS: Readonly<Record<string, Launcher>> = {
  "fantasy.catapult": { arm: "catapult", swing: -1.75, seat: [-1.22, 0.1, 0], reach: [5, 8] },
  "fantasy.trebuchet": { arm: "arm", swing: -2.4, seat: [-0.99, -0.42, 0], reach: [7, 11] },
};
/** Seconds: the arm swings up, holds, then is wound back down. */
const SWING_UP = 0.28;
const SWING_HOLD = 0.9;
const SWING_BACK = 3.2;
/** When the load lets go: near the top of the swing. */
export const RELEASE = SWING_UP * 0.8;

/**
 * Something a figure goes to and uses (DECISIONS.md 84, 88–90): a machine
 * to play, a TV, a stove, a seat. What it says, and the sound it makes.
 */
export interface Machine {
  say: string;
  /** Its sound (a MACHINES recipe; on TV, the programme's first: world.ts `machine`). None: a seat. */
  sound?: MachineKind | string;
  /** Watched from a step back (a TV), not played up close. */
  watch?: boolean;
  /** Played standing on it, here (model space): the dance machine's pad. */
  onTop?: [number, number, number];
  /** Its sound again every this many seconds while it's played (the dance machine's beat). */
  again?: number;
  /** Sat on, here (model space; facing away from its back, the model's -z). */
  seat?: [number, number, number];
  /** Lain on there instead, head to the back (a bed, a tent): slept in, by figures, more at night. */
  sleep?: boolean;
  /** Lying turned this much from front-to-back (the tent's ridge runs across it). */
  lieYaw?: number;
  /** A sound when the figure is done (the toilet flushes). */
  done?: MachineKind | string;
  /** Doesn't light up while used (furniture). */
  dark?: boolean;
  /** How long it's used, seconds (else a game's 5–9). */
  time?: [number, number];
  /** Parts that swing open while it's used, and back shut at the end (a lid, doors): radians about an axis. */
  opens?: { node: string; axis: "x" | "y"; angle: number }[];
  /**
   * Fires a shot this far into its use (DECISIONS.md 101): from `from` (model
   * space; the ballista's own bolt flies instead) the way `dir` points.
   */
  fire?: { kind: ShotKind; at: number; from: [number, number, number]; dir: [number, number, number] };
  /** Used from behind (the cannon: its front is the muzzle). */
  useFrom?: "back";
  /** Holds weapons that figures take, carry about and bring back (DECISIONS.md 100). */
  rack?: boolean;
  /** Makes a new weapon, which the smith takes to a rack with room. */
  forge?: boolean;
  /** Played by two, one at each end (creatures.ts: one waits ⏳ for a passer-by to join). */
  pair?: boolean;
  /** The figure's clip while using it (a Kenney figure clip: "crouch" to light a fire). */
  pose?: string;
  /** Burns this many seconds once used (lit): the campfire. */
  burn?: number;
  /** Gold inside that glows as it opens (model space, unscaled: [x0, x1, y0, y1, z0, z1]). */
  gold?: [number, number, number, number, number, number];
}

/**
 * The ballista and the cannon turn on their spot to fire at a foe
 * (DECISIONS.md 140): this far (radians) either way from how they were
 * placed, at this speed (radians a second).
 */
const AIM_ARC = 0.8;
const AIM_TURN = 2.2;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrapAngle = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

export const MACHINES: Readonly<Record<string, Machine>> = {
  "city.arcade_machine": { say: "🕹️", sound: "arcade" },
  "city.prize_wheel": { say: "🕹️", sound: "wheel" },
  "city.dance_machine": { say: "💃", sound: "dance", onTop: [0, 0.1, 0.22], again: 1.2, time: [8, 12] },
  "city.claw_machine": { say: "🕹️", sound: "claw" },
  "city.pinball": { say: "🕹️", sound: "pinball" },
  "city.basketball_game": { say: "🕹️", sound: "hoop" },
  // Played by two (DECISIONS.md 99), one at each end of the table (its long side faces front).
  "city.air_hockey": { say: "🕹️", sound: "hockey", pair: true, time: [8, 12] },
  "city.vending_machine": { say: "🥤", sound: "vend" },
  "city.gacha_machine": { say: "🎁", sound: "gacha" },
  // What's on is picked when it's switched on (tv.ts).
  "home.tv": { say: "📺", sound: "tv_news", watch: true, time: [10, 16] },
  "city.cash_register": { say: "💸", sound: "register" },
  // Opened (DECISIONS.md 96): lids hinge at their backs, the fridge's doors at their sides.
  "basic.chest": {
    say: "🪎",
    sound: "chest",
    dark: true,
    time: [3, 4],
    opens: [{ node: "lid", axis: "x", angle: -1.9 }],
    gold: [-0.17, 0.17, 0.1, 0.21, -0.15, 0.15],
  },
  "fantasy.treasure_chest": {
    say: "🪎",
    sound: "chest",
    dark: true,
    time: [3, 4],
    opens: [{ node: "lid", axis: "x", angle: -1.9 }],
    gold: [-0.45, 0.45, 0.25, 0.5, -0.38, 0.38],
  },
  // Fired by a figure (DECISIONS.md 101): the ballista's bolt points along +x,
  // the cannon's barrel along +z (its muzzle 0.99 out, 0.62 up, unscaled).
  "fantasy.ballista": {
    say: "🎯",
    dark: true,
    pose: "interact-right",
    time: [1.6, 2],
    fire: { kind: "bolt", at: 0.7, from: [0.99, 0.42, 0], dir: [1, 0, 0] },
  },
  "fantasy.cannon": {
    say: "💥",
    dark: true,
    pose: "interact-right",
    time: [1.8, 2.2],
    useFrom: "back",
    fire: { kind: "ball", at: 0.9, from: [0, 0.62, 1.05], dir: [0, 0, 1] },
  },
  // Weapons (DECISIONS.md 100): taken from and put back in the rack with a reach;
  // the anvil is hammered (in time with the swing) to make a new one.
  "fantasy.weapon_rack": {
    say: "🗡️",
    sound: "rack",
    rack: true,
    dark: true,
    pose: "interact-right",
    time: [1.2, 1.4],
  },
  "nature.anvil": {
    say: "🔨",
    sound: "clang",
    again: 0.42,
    forge: true,
    dark: true,
    pose: "attack-melee-right",
    time: [5, 7],
  },
  // Lit by a figure crouching at it (DECISIONS.md 98), then burning a while by itself.
  "nature.campfire": { say: "🔥", sound: "ignite", dark: true, time: [2, 2.6], pose: "crouch", burn: 45 },
  "home.fridge": {
    say: "🥛",
    sound: "fridge",
    dark: true,
    time: [3, 5],
    opens: [
      { node: "doorLeft", axis: "y", angle: -1.7 },
      { node: "doorRight", axis: "y", angle: 1.7 },
    ],
  },
  "home.stove": { say: "🍴", sound: "sizzle", again: 1.5, dark: true, time: [6, 10] },
  "fantasy.potion": { say: "❤️", sound: "slurp", dark: true, time: [2.5, 3.5] },
  // Seats (furniture kit models span x 0..w, z -d..0, front +z; the bench is centred).
  "home.armchair": { say: "😌", seat: [0.245, 0.13, -0.2], dark: true, time: [8, 14] },
  "home.sofa": { say: "😌", seat: [0.49, 0.13, -0.2], dark: true, time: [8, 14] },
  "spooky.bench": { say: "😌", seat: [0, 0.12, 0], dark: true, time: [8, 14] },
  // The toilet's file turns it a quarter: it spans x 0..0.31, z 0..0.48, the bowl to +z.
  // DECISIONS.md 129: someone sits in the bath (a splash), someone works the space computer.
  "home.bathtub": { say: "🛁", seat: [0.6, 0.12, -0.28], sound: "splash", dark: true, time: [8, 14] },
  "space.computer": { say: "💻", sound: "compute", again: 2.4, time: [7, 11] },
  "home.toilet": { say: "🧻", seat: [0.155, 0.12, 0.22], done: "flush", dark: true, time: [5, 8] },
  // Slept in (DECISIONS.md 97): the beds span x 0.39..0.96 (single) or 0..0.96, z -1.12..0,
  // the headboard at -z, mattress 0.27 high; the tent (×2) is about 1.1 across.
  // A nap by day; at night it's 2.5 times as long (creatures.ts).
  "home.bed": {
    say: "😴",
    seat: [0.675, 0.27, -0.6],
    sleep: true,
    dark: true,
    time: [12, 18],
  },
  "home.bed_double": {
    say: "😴",
    seat: [0.48, 0.27, -0.6],
    sleep: true,
    dark: true,
    time: [12, 18],
  },
  "nature.camp_tent": {
    say: "😴",
    seat: [0, 0.03, 0],
    lieYaw: Math.PI / 2,
    sleep: true,
    dark: true,
    time: [12, 18],
  },
};

const KINDS: Readonly<Record<string, Kind>> = {
  "nature.fence_gate": "gate",
  "space.planet_table": "planet",
  "space.satellite_dish": "dish",
  "winter.christmas_tree": "tree",
  "basic.jewel": "gem",
  "basic.star": "star",
  "tech.buoy": "buoy",
  "nature.lily": "lily",
  "fantasy.castle_gate": "castleGate",
  "fantasy.wall_torch": "torch",
  "fantasy.catapult": "launcher",
  "fantasy.trebuchet": "launcher",
  "basic.spring": "spring",
  "tech.robot_arm": "arm",
  ...Object.fromEntries(Object.keys(MACHINES).map((id) => [id, "machine" as const])),
};

/** Is this item drawn here (not instanced)? */
export const isLive = (item: Item): boolean => item.id in KINDS;

const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0) } as const;

/** A robot arm's joints: its base's turn, the two hinges' bends (from straight up), and its claws (0 open … 1 shut). */
export interface ArmPose {
  yaw: number;
  b1: number;
  b2: number;
  grip: number;
}

/** Seconds a spring wobbles after a bounce. */
const BOING = 0.8;

/** How far the gate swings open, radians, and how near (cells) a mover opens it. */
const GATE_OPEN = 1.7;
const GATE_NEAR = 0.85;

interface Live {
  key: string;
  index: number;
  piece: Piece;
  item: Item;
  kind: Kind;
  prep: Prepared;
  /** At the piece's place (pieceMatrix). */
  root: THREE.Group;
  /** Turns and bobs about the model's middle (gem, star, dish, buoy). */
  pivot: THREE.Group;
  /** Named parts that move: the gate's door, the planet, the wheel… */
  parts: Map<string, { node: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }>;
  /** Materials of its own, to glow without lighting up every other copy. */
  glow: THREE.MeshStandardMaterial[];
  halo: THREE.Sprite | null;
  lights: THREE.Points | null;
  phase: number;
  /** Gate: 0 shut … 1 open. */
  open: number;
  /** Machines: seconds of play left, and how long the game is. */
  play: number;
  playLen: number;
  /** Machines whose sound repeats (`again`): seconds until the next. */
  againT: number;
  /** A TV's picture (tv.ts). */
  tv: TvScreen | null;
  /** A campfire: seconds it burns on, and its fire (flames, light, glow, smoke). */
  burn: number;
  fire: Fire | null;
  /** On a table: watched (or played) from the floor below. */
  raised: boolean;
  /** A weapon rack: what's in each slot, and its models there. */
  rack: (Weapon | null)[] | null;
  rackShown: (THREE.Object3D | null)[];
  /** Fires a shot: done this use; seconds until it's loaded again (the ballista's bolt back). */
  shot: boolean;
  reload: number;
  /** The ballista or cannon: how far it's turned from how it was placed (radians), and how far it's turning to (DECISIONS.md 140). */
  aim: number;
  aimTo: number;
  /** An anvil: sparks flying from the last strike, and seconds since it. */
  sparks: THREE.Points | null;
  sparkT: number;
  /** Throwing machines: seconds since it was fired (-1: wound and ready). */
  fired: number;
  /** Machines: a figure is on its way to play it (a creature to be thrown). */
  taken: boolean;
}

export class LiveProps {
  private live = new Map<string, Live>();
  readonly root = new THREE.Group();
  private gen = 0;
  private t = 0;

  constructor(
    private scene: HubScene,
    private lookup: (id: string) => Item | undefined,
  ) {
    scene.scene.add(this.root);
  }

  /** The pieces drawn here, for picking (userData.piece is the piece index). */
  get pickables(): THREE.Object3D[] {
    return [...this.live.values()].map((l) => l.root);
  }

  /** Is anything here moving on its own (keep the frames coming)? */
  get animating(): boolean {
    const busy: readonly Kind[] = ["machine", "gate", "castleGate", "launcher", "spring"];
    for (const l of this.live.values()) if (!busy.includes(l.kind)) return true;
    for (const l of this.live.values())
      if (l.play > 0 || l.open > 0 || l.fired >= 0 || l.burn > 0) return true;
    return false;
  }

  async sync(world: World) {
    const gen = ++this.gen;
    const index = new WorldIndex(world, this.lookup);
    const seen = new Set<string>();
    await Promise.all(
      world.pieces.map(async (p, i) => {
        const item = this.lookup(p.item);
        if (!item || !isLive(item)) return;
        const key = pieceKey(p);
        seen.add(key);
        const prep = await loadPrepared(item).catch(() => null);
        const gltf = prep && (await loadGltf(item).catch(() => null));
        const drop = await this.scene.dropOf(p, index);
        if (!prep || !gltf || gen !== this.gen) return;
        let l = this.live.get(key);
        if (!l) {
          l = this.make(key, p, item, prep, gltf.scene);
          this.live.set(key, l);
          this.root.add(l.root);
        }
        l.index = i;
        l.piece = p;
        l.root.userData.piece = i;
        l.raised = !!index.tableUnder(p);
        l.root.matrix.copy(pieceMatrix(prep, p, drop));
        l.root.matrixWorldNeedsUpdate = true;
      }),
    );
    if (gen !== this.gen) return;
    for (const [key, l] of this.live)
      if (!seen.has(key)) {
        this.root.remove(l.root);
        for (const m of l.glow) m.dispose();
        l.lights?.geometry.dispose();
        l.tv?.dispose();
        if (l.fire) disposeFire(l.fire);
        this.live.delete(key);
      }
  }

  private make(key: string, piece: Piece, item: Item, prep: Prepared, scene: THREE.Object3D): Live {
    const kind = KINDS[item.id]!;
    const root = new THREE.Group();
    root.matrixAutoUpdate = false;
    const pivot = new THREE.Group();
    const centre = prep.box.getCenter(new THREE.Vector3());
    pivot.position.copy(centre);
    const model = scene.clone(true);
    model.position.sub(centre);
    pivot.add(model);
    root.add(pivot);
    const parts = new Map<string, { node: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }>();
    model.traverse((o) => {
      if (o.name) parts.set(o.name, { node: o, q: o.quaternion.clone(), p: o.position.clone() });
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = m.receiveShadow = true;
    });
    const l: Live = {
      key,
      index: -1,
      piece,
      item,
      kind,
      prep,
      root,
      pivot,
      parts,
      glow: [],
      halo: null,
      lights: null,
      phase: hash(key) * 10,
      open: 0,
      play: 0,
      playLen: 1,
      taken: false,
      fired: -1,
      tv: null,
      raised: false,
      againT: 0,
      burn: 0,
      fire: null,
      rack: null,
      rackShown: [],
      sparks: null,
      sparkT: 9,
      shot: false,
      reload: 0,
      aim: 0,
      aimTo: 0,
    };
    if (MACHINES[item.id]?.rack) {
      // Two of its three slots filled to start with: room for one from the anvil.
      l.rack = ["sword", "spear", null];
      l.rackShown = [null, null, null];
      void loadHeld().then(() => this.showRack(l));
    }
    if (MACHINES[item.id]?.forge) {
      l.sparks = makeSparks();
      model.add(l.sparks);
    }
    if (item.id === "nature.campfire") {
      l.fire = makeFire();
      model.add(l.fire.group);
    }
    // Gold in a chest, glowing (with a halo) as the lid opens.
    const gold = MACHINES[item.id]?.gold;
    if (gold) {
      const [x0, x1, y0, y1, z0, z1] = gold;
      const pile = new THREE.Mesh(
        new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0),
        new THREE.MeshStandardMaterial({
          color: 0xffc533,
          emissive: 0xffa800,
          emissiveIntensity: 0.9,
          metalness: 0.6,
          roughness: 0.3,
        }),
      );
      pile.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      model.add(pile);
      l.halo = halo(0xffc840, (x1 - x0) * 3.2);
      l.halo.position.set((x0 + x1) / 2, y1 + (x1 - x0) * 0.4, (z0 + z1) / 2);
      (l.halo.material as THREE.SpriteMaterial).opacity = 0;
      model.add(l.halo);
    }
    // A TV's screen (furniture kit): x ±0.334, y 0.078..0.446, its face at z 0.021.
    if (item.id === "home.tv") {
      l.tv = new TvScreen(new THREE.Vector3(0, 0.262, 0.0225), 0.668, 0.368);
      model.add(l.tv.mesh);
    }
    // The trebuchet's file has a second sling and weight outside its arm
    // (GLTFLoader renames them "…_1"): hidden, or they'd stay put as it swings.
    if (item.id === "fantasy.trebuchet")
      model.traverse((o) => {
        if (/^(catapult|weight)/.test(o.name) && o.parent?.name !== "arm") o.visible = false;
      });
    // Materials of its own where it glows: the planet (blue), the jewel, the
    // star, a machine while it's played.
    const glowing: Partial<Record<Kind, { colour: number; only?: string[] }>> = {
      planet: { colour: 0x3d8bff, only: ["planet", "planet-ring"] },
      gem: { colour: 0xffffff },
      star: { colour: 0xffd34d },
      machine: { colour: 0xffffff },
      tree: { colour: 0xfff1c0 },
    };
    const g = l.tv || MACHINES[item.id]?.dark ? undefined : glowing[kind];
    if (g)
      model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || Array.isArray(m.material)) return;
        if (g.only && !g.only.includes(o.name)) return;
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.emissive.setHex(g.colour);
        mat.emissiveMap = mat.map;
        mat.emissiveIntensity = 0;
        m.material = mat;
        l.glow.push(mat);
      });
    const size = prep.box.getSize(new THREE.Vector3());
    if (kind === "planet") {
      const planet = parts.get("planet")!.node;
      l.halo = halo(0x4f9dff, 1.5);
      l.halo.position.copy(planet.getWorldPosition(new THREE.Vector3()).sub(centre));
      pivot.add(l.halo);
    }
    if (kind === "gem") pivot.add((l.halo = halo(0xbfeaff, Math.max(size.x, size.y) * 2.2)));
    if (kind === "star") pivot.add((l.halo = halo(0xffd86b, Math.max(size.x, size.y) * 2.6)));
    if (kind === "tree") pivot.add((l.lights = treeLights(prep.box, centre, hash(key))));
    return l;
  }

  /** Every frame: `movers` are where everyone is (the gate opens for them). */
  tick(dt: number, movers: readonly { x: number; y: number; z: number }[]): boolean {
    this.t += dt;
    const t = this.t;
    for (const l of this.live.values()) {
      const ph = l.phase;
      switch (l.kind) {
        case "gate": {
          const [ex, ez] = edgeMiddle(l.piece);
          const near = movers.some(
            (m) => Math.abs(m.y - l.piece.y) < 1 && Math.hypot(m.x - ex, m.z - ez) < GATE_NEAR,
          );
          const was = l.open;
          l.open = clamp01(l.open + (near ? dt * 3 : -dt * 1.5));
          if (l.open !== was) {
            const door = l.parts.get("gate");
            if (door) {
              // Eased: quick to start, gentle at the end.
              const a = GATE_OPEN * (1 - (1 - l.open) ** 2);
              door.node.quaternion.copy(door.q).premultiply(new THREE.Quaternion().setFromAxisAngle(UP, a));
            }
          }
          break;
        }
        case "planet": {
          const planet = l.parts.get("planet");
          const ring = l.parts.get("planet-ring");
          const bob = Math.sin(t * 1.6 + ph) * 0.03;
          for (const [part, spin] of [
            [planet, 0.9],
            [ring, -0.35],
          ] as const)
            if (part) {
              part.node.rotation.y += spin * dt;
              part.node.position.y = part.p.y + bob;
            }
          const pulse = 0.85 + Math.sin(t * 2.2 + ph) * 0.15;
          for (const m of l.glow) m.emissiveIntensity = pulse;
          if (l.halo && planet) {
            (l.halo.material as THREE.SpriteMaterial).opacity = 0.45 * pulse;
            l.halo.position.y = l.pivot.worldToLocal(planet.node.getWorldPosition(V)).y;
          }
          break;
        }
        case "castleGate": {
          // The door swings open when anyone comes through the arch: at its
          // own level, not walking along the top of the wall.
          const near = movers.some(
            (m) =>
              m.y > l.piece.y - 0.5 &&
              m.y < l.piece.y + 0.5 &&
              Math.hypot(m.x - (l.piece.x + 0.5), m.z - (l.piece.z + 0.5)) < 1.2,
          );
          const was = l.open;
          l.open = clamp01(l.open + (near ? dt * 2.5 : -dt * 0.9));
          // Two doors, hung at the arch's sides, swing out together (DECISIONS.md 126).
          if (l.open !== was) {
            const a = 1.65 * (1 - (1 - l.open) ** 2);
            const left = l.parts.get("door-l");
            const right = l.parts.get("door-r");
            if (left) left.node.rotation.y = -a;
            if (right) right.node.rotation.y = a;
          }
          break;
        }
        case "spring": {
          // Pressed down as it throws, then wobbling back up (`play` counts down from BOING).
          if (l.play <= 0) break;
          l.play = Math.max(0, l.play - dt);
          const top = l.parts.get("platform");
          const coil = l.parts.get("spring_1"); // the coil (its parent is "spring" too)
          const u = 1 - l.play / BOING;
          const squash = u < 0.12 ? -u / 0.12 : Math.sin((u - 0.12) * 14) * Math.exp(-(u - 0.12) * 5) * 0.6;
          if (top) top.node.position.y = top.p.y + squash * 0.12;
          if (coil) coil.node.scale.y = 1 + squash * 0.4;
          break;
        }
        case "torch": {
          const f = l.parts.get("flame");
          if (f) {
            const n =
              Math.sin(t * 17 + ph) * 0.5 + Math.sin(t * 29 + ph * 3) * 0.3 + Math.sin(t * 7 + ph) * 0.2;
            f.node.scale.set(1 + n * 0.08, 1 + n * 0.22, 1 + n * 0.08);
            f.node.rotation.y = t * 3 + ph;
          }
          break;
        }
        case "launcher": {
          if (l.fired < 0) break;
          l.fired += dt;
          const spec = LAUNCHERS[l.item.id]!;
          const k = l.fired;
          let a: number;
          if (k < SWING_UP) a = 1 - (1 - k / SWING_UP) ** 2;
          else if (k < SWING_UP + SWING_HOLD) a = 1;
          else if (k < SWING_UP + SWING_HOLD + SWING_BACK) a = 1 - (k - SWING_UP - SWING_HOLD) / SWING_BACK;
          else {
            a = 0;
            l.fired = -1;
            l.taken = false;
          }
          const arm = l.parts.get(spec.arm);
          if (arm) arm.node.rotation.z = spec.swing * a;
          // The trebuchet's sling hangs straight down as the arm turns.
          const sling = l.item.id === "fantasy.trebuchet" ? l.parts.get("catapult") : undefined;
          if (sling && sling.node.parent === arm?.node) sling.node.rotation.z = -spec.swing * a * 0.7;
          break;
        }
        case "dish":
          // Scans the sky: turns slowly one way, then back.
          l.pivot.rotation.y = Math.sin(t * 0.3 + ph) * 0.9;
          break;
        case "buoy":
          l.pivot.position.y = l.prep.box.getCenter(V).y + Math.sin(t * 1.4 + ph) * 0.04;
          l.pivot.rotation.z = Math.sin(t * 1.1 + ph) * 0.06;
          l.pivot.rotation.x = Math.sin(t * 0.9 + ph * 2) * 0.05;
          break;
        case "lily": {
          // On the water, not in it: it rides the same swell as the water's
          // surface under its middle (terrain.ts), tips with the swell's
          // slope (a little more, to show), and drifts slowly round on its
          // stem. Far enough from the shore for the full swell (a cell's
          // middle always is).
          const s = this.scene.terrain.waterMaterial.uniforms.uTime!.value as number;
          const [w, , d] = footprint(l.item, l.piece.rot);
          const x = l.piece.x + w / 2;
          const z = l.piece.z + d / 2;
          l.pivot.position.y = l.prep.box.getCenter(V).y + waterSwell(x, z, s);
          const [gx, gz] = waterSlope(x, z, s);
          // The surface's up, turned into the piece's own frame.
          N.set(-gx * 1.5, 1, -gz * 1.5)
            .normalize()
            .applyQuaternion(Q.setFromRotationMatrix(l.root.matrix).invert());
          Q.setFromUnitVectors(UP, N);
          l.pivot.quaternion
            .setFromAxisAngle(UP, Math.sin(t * 0.22 + ph) * 0.3 + Math.sin(t * 0.5 + ph * 3) * 0.06)
            .premultiply(Q);
          break;
        }
        case "gem": {
          l.pivot.rotation.y += dt * 1.6;
          l.pivot.position.y = l.prep.box.getCenter(V).y + 0.05 + Math.sin(t * 2 + ph) * 0.05;
          // A glint now and then over a soft shimmer.
          const glint = Math.max(0, Math.sin(t * 1.3 + ph)) ** 12;
          for (const m of l.glow) m.emissiveIntensity = 0.25 + glint * 0.9;
          if (l.halo) (l.halo.material as THREE.SpriteMaterial).opacity = 0.2 + glint * 0.7;
          break;
        }
        case "star": {
          l.pivot.rotation.y += dt * 0.7;
          const shine = 0.75 + Math.sin(t * 2.5 + ph) * 0.25;
          for (const m of l.glow) m.emissiveIntensity = shine;
          if (l.halo) (l.halo.material as THREE.SpriteMaterial).opacity = 0.55 * shine;
          break;
        }
        case "tree": {
          if (l.lights) twinkle(l.lights, t);
          for (const m of l.glow) m.emissiveIntensity = 0.12 + Math.sin(t * 1.5 + ph) * 0.04;
          break;
        }
        case "machine": {
          if (l.fire) this.burnStep(l, dt, t);
          if (l.aim !== l.aimTo) {
            l.aim += clamp(l.aimTo - l.aim, -AIM_TURN * dt, AIM_TURN * dt);
            l.pivot.rotation.y = l.aim;
          }
          if (l.reload > 0 && (l.reload -= dt) <= 0) {
            const bolt = l.parts.get("arrow");
            if (bolt) bolt.node.visible = true;
          }
          if (l.sparks) sparkStep(l.sparks, (l.sparkT += dt));
          if (l.play <= 0) {
            if (l.glow[0]?.emissiveIntensity) for (const m of l.glow) m.emissiveIntensity = 0;
            break;
          }
          l.play = Math.max(0, l.play - dt);
          if (l.tv) {
            const sound = l.play > 0 ? l.tv.tick(dt) : null;
            if (sound) this.sounds.push({ key: l.key, sound, tv: true });
            if (l.play <= 0) l.tv.switchOff();
          }
          const spec = MACHINES[l.item.id];
          // Lit: it burns on (burnStep), from when the figure is done.
          if (spec?.burn && l.play <= 0) l.burn = spec.burn;
          if (spec?.again && spec.sound && l.play > 0 && (l.againT -= dt) <= 0) {
            l.againT = spec.again;
            this.sounds.push({ key: l.key, sound: spec.sound });
            if (l.sparks) l.sparkT = 0;
          }
          if (spec?.done && l.play <= 0) this.sounds.push({ key: l.key, sound: spec.done });
          if (spec?.fire && !l.shot && l.playLen - l.play >= spec.fire.at) this.fireShot(l, spec.fire);
          const on = l.play > 0;
          for (const m of l.glow) m.emissiveIntensity = on ? 0.3 + Math.max(0, Math.sin(t * 9)) * 0.3 : 0;
          this.playParts(l, dt, t);
          break;
        }
      }
    }
    return this.animating;
  }

  /** The moving parts of a machine being played. */
  private playParts(l: Live, dt: number, t: number) {
    const done = 1 - l.play / l.playLen;
    const part = (name: string) => l.parts.get(name);
    // Lids and doors: open over the first 0.4 s, shut over the last 0.45 s.
    const spec = MACHINES[l.item.id];
    if (spec?.opens) {
      const raw = Math.min(1, (l.playLen - l.play) / 0.4, l.play / 0.45);
      const o = raw * raw * (3 - 2 * raw);
      for (const { node, axis, angle } of spec.opens) {
        const p = part(node);
        if (p)
          p.node.quaternion
            .copy(p.q)
            .multiply(new THREE.Quaternion().setFromAxisAngle(AXES[axis], angle * o));
      }
      if (l.halo) (l.halo.material as THREE.SpriteMaterial).opacity = 0.85 * o;
    }
    switch (l.item.id) {
      case "city.prize_wheel": {
        // Spun hard, slowing to a stop.
        const w = part("rotate-z");
        if (w) w.node.rotation.z += dt * 14 * (1 - done) ** 2;
        break;
      }
      case "city.claw_machine": {
        const c = part("rotate-y");
        if (c) {
          c.node.rotation.y = c.node.rotation.y + dt * 2.2;
          c.node.position.y = c.p.y - Math.max(0, Math.sin(done * Math.PI * 2)) * 0.12;
        }
        break;
      }
      case "city.basketball_game": {
        const b = part("ball");
        if (b) b.node.position.y = b.p.y + Math.abs(Math.sin(t * 6)) * 0.25 * (1 - done);
        break;
      }
      case "city.air_hockey": {
        const puck = part("puck"),
          a = part("player-a"),
          b = part("player-b");
        const x = Math.sin(t * 5) * 0.2;
        if (puck) puck.node.position.set(puck.p.x + x, puck.p.y, puck.p.z + Math.sin(t * 7.3) * 0.12);
        if (a) a.node.position.z = a.p.z + Math.sin(t * 7.3 + 0.4) * 0.1;
        if (b) b.node.position.z = b.p.z + Math.sin(t * 7.3 - 0.4) * 0.1;
        break;
      }
    }
  }

  // --- throwing machines, for the creatures they throw (creatures.ts) ---

  /** Catapults and trebuchets near `at` (same level) that are wound, with nobody on the way. */
  freeLaunchers(at: { x: number; y: number; z: number }, radius: number): Live[] {
    return [...this.live.values()].filter(
      (l) =>
        l.kind === "launcher" &&
        !l.taken &&
        l.fired < 0 &&
        l.piece.y === Math.round(at.y) &&
        Math.abs(l.piece.x + 1 - at.x) <= radius &&
        Math.abs(l.piece.z + 1 - at.z) <= radius,
    );
  }

  /** Where the load sits now (world), following the arm as it swings. */
  seat(key: string): THREE.Vector3 | null {
    const l = this.live.get(key);
    const spec = l && LAUNCHERS[l.item.id];
    const arm = spec && l.parts.get(spec.arm);
    if (!arm) return null;
    l.root.updateMatrixWorld(true);
    return new THREE.Vector3(...spec.seat).applyMatrix4(arm.node.matrixWorld);
  }

  /** The way it throws (world, level) and how far: its reach in cells. */
  throwing(key: string): { dir: THREE.Vector3; reach: [number, number] } | null {
    const l = this.live.get(key);
    const spec = l && LAUNCHERS[l.item.id];
    if (!spec) return null;
    const dir = new THREE.Vector3(1, 0, 0).transformDirection(l.root.matrix);
    dir.y = 0;
    return { dir: dir.normalize(), reach: spec.reach };
  }

  /** Lets it go: the arm swings. */
  fire(key: string) {
    const l = this.live.get(key);
    if (l && l.fired < 0) l.fired = 0;
  }

  /** Seconds since it was fired, or -1. */
  firedFor(key: string): number {
    return this.live.get(key)?.fired ?? -1;
  }

  // --- machines, for the figures who play them (creatures.ts) ---

  /** Machines near `at` (within `radius` cells, same level) that nobody is playing or walking to. */
  /** Machines free to use near `at`: to play (or sit on), or with `sleep`, beds and tents. */
  freeMachines(at: { x: number; y: number; z: number }, radius: number, sleep = false): Live[] {
    return [...this.live.values()].filter(
      (l) =>
        l.kind === "machine" &&
        !!MACHINES[l.item.id]?.sleep === sleep &&
        !l.taken &&
        l.play <= 0 &&
        l.burn <= 0 &&
        // Same level, or on a table one up (watched from the floor).
        l.piece.y - (l.raised ? 1 : 0) === Math.round(at.y) &&
        Math.abs(l.piece.x + 0.5 - at.x) <= radius &&
        Math.abs(l.piece.z + 0.5 - at.z) <= radius,
    );
  }

  /** The cell in front of a machine, where a player stands, and the way it faces. */
  front(l: Live): { x: number; z: number; d: Dir } {
    // Models face +Z (south) at rot 0; turned with the piece.
    // (Used from behind: the cell at its back.)
    const back = MACHINES[l.item.id]?.useFrom === "back";
    const d = turn((l.item.forward === "-z") !== back ? "n" : "s", l.piece.rot);
    const step = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }[d];
    return { x: l.piece.x + step[0]!, z: l.piece.z + step[1]!, d };
  }

  take(key: string, on: boolean) {
    const l = this.live.get(key);
    if (l) l.taken = on;
  }

  /** A figure starts playing it: it lights up for `seconds`. Returns the machine (for its sound). */
  play(key: string, seconds: number): Machine | null {
    const l = this.live.get(key);
    if (!l) return null;
    l.play = l.playLen = seconds;
    l.taken = false;
    l.shot = false;
    const machine = MACHINES[l.item.id] ?? null;
    l.againT = machine?.again ?? 0;
    if (machine && l.tv) return { ...machine, sound: l.tv.switchOn().sounds[0]! };
    return machine;
  }

  /** Dev/test: every TV on, showing `show` for `seconds` (tv.ts SHOWS). */
  tvOn(show: string, seconds: number) {
    for (const l of this.live.values())
      if (l.tv) {
        l.play = l.playLen = seconds;
        l.tv.switchOn(show as Parameters<TvScreen["switchOn"]>[0]);
      }
  }

  /** A campfire burning: flames flicker, light and glow, smoke rises; crackles; dies down at the end. */
  private burnStep(l: Live, dt: number, t: number) {
    const f = l.fire!;
    const was = l.burn > 0;
    if (was) l.burn = Math.max(0, l.burn - dt);
    // Up over the first second after it's lit, down over the last four.
    const full = MACHINES[l.item.id]?.burn ?? 1;
    const k = l.burn <= 0 ? 0 : Math.min(1, (full - l.burn) / 1, l.burn / 4);
    f.flames.visible = k > 0;
    for (const [i, fl] of f.flameParts.entries()) {
      const n = Math.sin(t * 13 + i * 2.1) * 0.5 + Math.sin(t * 23 + i) * 0.3;
      fl.scale.set(k * 1.3 * (1 + n * 0.1), k * 1.4 * (1 + n * 0.3), k * 1.3 * (1 + n * 0.1));
    }
    f.light.intensity = k * (1.4 + Math.sin(t * 17) * 0.25);
    (f.halo.material as THREE.SpriteMaterial).opacity = k * (0.35 + Math.sin(t * 11) * 0.05);
    for (const [i, s] of f.smoke.entries()) {
      // Puffs rise, grow and fade, one after another.
      const u = (t * 0.35 + i / f.smoke.length) % 1;
      s.position.set(Math.sin(t * 0.7 + i) * 0.06 * u, 0.35 + u * 1.6, Math.cos(t * 0.5 + i) * 0.06 * u);
      s.scale.setScalar(0.15 + u * 0.5);
      (s.material as THREE.SpriteMaterial).opacity = k * 0.45 * (1 - u) * Math.min(1, u * 6);
    }
    if (l.burn > 0 && (l.againT -= dt) <= 0) {
      l.againT = 1.1 + Math.random() * 1.2;
      this.sounds.push({ key: l.key, sound: "crackle" });
    }
  }

  /** A spring throws something up: it squashes and wobbles. */
  bounce(key: string) {
    const l = this.live.get(key);
    if (l?.kind === "spring") l.play = BOING;
  }

  /** Where a figure goes up onto it (the dance pad, a seat), in the world, and whether it sits. */
  padAt(key: string): { at: THREE.Vector3; sit: boolean; lie: boolean; yaw: number } | null {
    const l = this.live.get(key);
    const spec = l && MACHINES[l.item.id];
    const on = spec?.seat ?? spec?.onTop;
    if (!l || !on) return null;
    // Sitting, it faces the seat's front (yaw 0 faces +z).
    const f = this.front(l);
    const yaw = Math.atan2(f.x - l.piece.x, f.z - l.piece.z) + (spec?.lieYaw ?? 0);
    return {
      at: new THREE.Vector3(...on).applyMatrix4(l.root.matrix),
      sit: !!spec?.seat,
      lie: !!spec?.sleep,
      yaw,
    };
  }

  /** Dev/test: where the first piece of `itemId` is. */
  find(itemId: string): { x: number; z: number } | null {
    for (const l of this.live.values()) if (l.item.id === itemId) return { x: l.piece.x, z: l.piece.z };
    return null;
  }

  /** Weapon racks near `at` with a weapon to take (`want` "weapon") or room for one ("room"). */
  /**
   * The ballistas and cannons near `at` (within `radius` cells, same level)
   * that are loaded and that nobody is using or walking to (DECISIONS.md 140).
   */
  siegesNear(at: { x: number; y: number; z: number }, radius: number): Live[] {
    return [...this.live.values()].filter(
      (l) =>
        !!MACHINES[l.item.id]?.fire &&
        !l.taken &&
        l.play <= 0 &&
        l.reload <= 0 &&
        l.piece.y === Math.round(at.y) &&
        Math.hypot(l.piece.x + 0.5 - at.x, l.piece.z + 0.5 - at.z) <= radius,
    );
  }

  /**
   * Can the ballista or cannon `key` be turned to fire at `p` (its turn from
   * how it was placed within AIM_ARC)? Where its shot leaves from (about),
   * and the turn it needs.
   */
  aimFor(key: string, p: { x: number; z: number }): { from: THREE.Vector3; turn: number } | null {
    const l = this.live.get(key);
    const fire = l && MACHINES[l.item.id]?.fire;
    if (!l || !fire) return null;
    const model = l.pivot.children[0]!;
    const rest = new THREE.Vector3(...fire.dir).transformDirection(l.root.matrix);
    const centre = l.prep.box.getCenter(new THREE.Vector3()).applyMatrix4(l.root.matrix);
    const turn = wrapAngle(Math.atan2(p.x - centre.x, p.z - centre.z) - Math.atan2(rest.x, rest.z));
    if (Math.abs(turn) > AIM_ARC) return null;
    model.updateWorldMatrix(true, false);
    const from = model.localToWorld(new THREE.Vector3(...fire.from));
    return { from, turn };
  }

  /** Turns the ballista or cannon `key` (smoothly, within AIM_ARC) to fire `turn` from how it was placed. */
  aimAt(key: string, turn: number) {
    const l = this.live.get(key);
    if (l) l.aimTo = clamp(turn, -AIM_ARC, AIM_ARC);
  }

  racksNear(at: { x: number; y: number; z: number }, radius: number, want: "weapon" | "room"): Live[] {
    return [...this.live.values()].filter(
      (l) =>
        l.rack &&
        l.rack.some((w) => (want === "weapon" ? w !== null : w === null)) &&
        l.piece.y === Math.round(at.y) &&
        Math.abs(l.piece.x + 0.5 - at.x) <= radius &&
        Math.abs(l.piece.z + 0.5 - at.z) <= radius,
    );
  }

  /** Has the rack `key` a weapon to take, or room for one? */
  rackHas(key: string, want: "weapon" | "room"): boolean {
    const r = this.live.get(key)?.rack;
    return !!r && r.some((w) => (want === "weapon" ? w !== null : w === null));
  }

  /** Takes a weapon out of the rack (any of those there). Null if it's empty. */
  takeWeapon(key: string): Weapon | null {
    const l = this.live.get(key);
    if (!l?.rack) return null;
    const full = l.rack.flatMap((w, i) => (w ? [i] : []));
    if (!full.length) return null;
    const i = full[Math.floor(Math.random() * full.length)]!;
    const w = l.rack[i]!;
    l.rack[i] = null;
    this.showRack(l);
    return w;
  }

  /** Puts a weapon in the rack's first empty slot. False if it's full. */
  putWeapon(key: string, w: Weapon): boolean {
    const l = this.live.get(key);
    const i = l?.rack?.indexOf(null) ?? -1;
    if (!l?.rack || i < 0) return false;
    l.rack[i] = w;
    this.showRack(l);
    return true;
  }

  /** Draws the rack's weapons in their slots, standing against the bar. */
  private showRack(l: Live) {
    const holder = l.pivot.children[0]; // the model
    if (!l.rack || !holder) return;
    l.rack.forEach((w, i) => {
      const was = l.rackShown[i];
      if (was && was.userData.weapon === w) return;
      if (was) was.removeFromParent();
      l.rackShown[i] = null;
      if (!w) return;
      const o = heldModel(w);
      if (!o) return;
      o.userData.weapon = w;
      // Slots between the rack's posts (which are at x ±0.22), standing in
      // front of its bar, leaning back. A sword stands on its point, a spear
      // on its butt.
      const x = (i - 1) * 0.12;
      if (w === "sword") {
        o.position.set(x, 0.36, 0.07);
        o.rotation.set(-0.12, 0, Math.PI);
      } else {
        o.position.set(x, 0.0, 0.1);
        o.rotation.set(-0.12, 0, 0);
      }
      holder.add(o);
      l.rackShown[i] = o;
    });
  }

  /** What's in every rack, for the check (shots.mjs). */
  racks(): { key: string; rack: (Weapon | null)[] }[] {
    return [...this.live.values()].flatMap((l) => (l.rack ? [{ key: l.key, rack: [...l.rack] }] : []));
  }

  /** Robot arms (DECISIONS.md 102): where each stands. */
  arms(): { key: string; x: number; y: number; z: number }[] {
    return [...this.live.values()].flatMap((l) =>
      l.kind === "arm" ? [{ key: l.key, x: l.piece.x, y: l.piece.y, z: l.piece.z }] : [],
    );
  }

  /**
   * How a robot arm reaches `target` (a world point) with the middle of its
   * claws: its base turned toward it, the two hinges bent (elbow up). Null
   * if it has no such arm. Out of reach, it reaches as far as it can.
   */
  armSolve(key: string, target: THREE.Vector3): ArmPose | null {
    const l = this.live.get(key);
    if (l?.kind !== "arm") return null;
    const model = l.pivot.children[0]!;
    model.updateWorldMatrix(true, false);
    const p = model.worldToLocal(target.clone());
    // Model units: the first hinge 0.6 up, 0.9 to the second, 1.55 from
    // there to the middle of the claws; both hinges turn about their z.
    const L1 = 0.9,
      L2 = 1.55;
    const r = Math.hypot(p.x, p.z);
    const h = p.y - 0.6;
    const D = Math.min(L1 + L2 - 1e-3, Math.max(L2 - L1 + 1e-3, Math.hypot(r, h)));
    const a = Math.atan2(r, h);
    const b = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
    const b1 = a - b;
    const ex = L1 * Math.sin(b1),
      ey = L1 * Math.cos(b1);
    // Where the target is along the reach (clamped), for the second link.
    const tx = Math.sin(a) * D,
      ty = Math.cos(a) * D;
    const b2 = Math.atan2(tx - ex, ty - ey) - b1;
    return { yaw: Math.atan2(-p.z, p.x), b1, b2, grip: 0 };
  }

  /** Sets a robot arm's joints (and its claws: 0 open … 1 shut). */
  armPose(key: string, pose: ArmPose) {
    const l = this.live.get(key);
    if (l?.kind !== "arm") return;
    const part = (n: string) => l.parts.get(n);
    part("element-a")?.node.rotation.set(0, pose.yaw, 0);
    part("element-b")?.node.rotation.set(0, 0, -pose.b1);
    part("element-d")?.node.rotation.set(0, 0, -pose.b2);
    const ca = part("claw-a"),
      cb = part("claw-b");
    if (ca) ca.node.position.x = ca.p.x - pose.grip * 0.08;
    if (cb) cb.node.position.x = cb.p.x + pose.grip * 0.08;
  }

  /** The middle of a robot arm's claws, in the world (where it holds what it carries). */
  armGrab(key: string): THREE.Vector3 | null {
    const f = this.live.get(key)?.parts.get("element-f")?.node;
    if (!f) return null;
    f.updateWorldMatrix(true, false);
    return f.localToWorld(new THREE.Vector3(0, 0.85, 0));
  }

  /** A two-player table's two end cells (beside it, left and right of its front). */
  ends(l: Live): [{ x: number; z: number }, { x: number; z: number }] {
    const f = this.front(l);
    const sx = f.x - l.piece.x,
      sz = f.z - l.piece.z;
    return [
      { x: l.piece.x - sz, z: l.piece.z + sx },
      { x: l.piece.x + sz, z: l.piece.z - sx },
    ];
  }

  /** What a live machine is, by its key. */
  machineOf(key: string): Machine | undefined {
    const l = this.live.get(key);
    return l ? MACHINES[l.item.id] : undefined;
  }

  /** The figure's clip while using it, if it has one of its own. */
  poseOf(key: string): string | null {
    const l = this.live.get(key);
    return (l && MACHINES[l.item.id]?.pose) ?? null;
  }

  /** How long it's used, seconds. */
  useTime(key: string): [number, number] | null {
    const l = this.live.get(key);
    return (l && MACHINES[l.item.id]?.time) ?? null;
  }

  /** Sounds due from TVs since last asked (what's on: tv.ts), for creatures.ts to play. */
  private sounds: { key: string; sound: string; tv?: boolean }[] = [];
  /** Shots fired since the last call (creatures.ts flies them). */
  takeShots(): Fired[] {
    const out = this.fired;
    this.fired = [];
    return out;
  }

  private fired: Fired[] = [];

  /** The ballista or cannon fires: its shot leaves the muzzle, the way it points. */
  private fireShot(l: Live, fire: NonNullable<Machine["fire"]>) {
    l.shot = true;
    l.reload = 2.5;
    const model = l.pivot.children[0]!;
    model.updateWorldMatrix(true, false);
    const dir = new THREE.Vector3(...fire.dir).transformDirection(model.matrixWorld);
    dir.y = 0;
    dir.normalize();
    // The ballista's own bolt flies off (a copy, where the bolt lies); the
    // one on the machine is hidden till it's reloaded.
    let copy: THREE.Object3D | null = null;
    const bolt = fire.kind === "bolt" ? l.parts.get("arrow")?.node : undefined;
    if (bolt) {
      bolt.updateWorldMatrix(true, false);
      copy = bolt.clone();
      bolt.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
      bolt.visible = false;
    }
    const from = copy ? copy.position.clone() : model.localToWorld(new THREE.Vector3(...fire.from));
    const [w, , d] = footprint(l.item, l.piece.rot);
    this.fired.push({
      key: l.key,
      kind: fire.kind,
      from,
      dir,
      model: copy,
      cells: { x0: l.piece.x, x1: l.piece.x + w, z0: l.piece.z, z1: l.piece.z + d, y: l.piece.y },
    });
    this.sounds.push({ key: l.key, sound: fire.kind === "bolt" ? "twang" : "boom" });
  }

  takeSounds(): { key: string; sound: string; tv?: boolean }[] {
    const out = this.sounds;
    this.sounds = [];
    return out;
  }

  /** Where a machine is (its middle), for its sound. */
  where(key: string): THREE.Vector3 | null {
    const l = this.live.get(key);
    return l ? l.prep.box.getCenter(new THREE.Vector3()).applyMatrix4(l.root.matrix) : null;
  }

  dispose() {
    this.gen++;
    this.scene.scene.remove(this.root);
    for (const l of this.live.values()) {
      for (const m of l.glow) m.dispose();
      l.lights?.geometry.dispose();
    }
    this.live.clear();
  }
}

export type LiveProp = Live;

const UP = new THREE.Vector3(0, 1, 0);
const V = new THREE.Vector3();
const N = new THREE.Vector3();
const Q = new THREE.Quaternion();
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** A stable 0..1 from a string (where each tree's lights go, each prop's phase). */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** The middle of a wall piece's edge, in world x and z. */
function edgeMiddle(p: Piece): [number, number] {
  const e = p.edge ?? wallEdge(p.rot);
  const off = { n: [0.5, 0], e: [1, 0.5], s: [0.5, 1], w: [0, 0.5] }[e];
  return [p.x + off[0]!, p.z + off[1]!];
}

let haloMap: THREE.Texture | null = null;
/** A soft additive glow around something bright. */
/** A campfire's wood and fire: logs (always), flames, a light, a glow and smoke puffs (while burning). */
interface Fire {
  group: THREE.Group;
  flames: THREE.Group;
  flameParts: THREE.Mesh[];
  light: THREE.PointLight;
  halo: THREE.Sprite;
  smoke: THREE.Sprite[];
}

function makeFire(): Fire {
  const group = new THREE.Group();
  // Logs ("ved"): four, leaning in a little pyramid in the stone ring.
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.9 });
  const end = new THREE.MeshStandardMaterial({ color: 0xc89a62, roughness: 0.9 });
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.3), [wood, wood, wood, wood, end, end]);
    const a = (i * Math.PI) / 2 + 0.4;
    log.position.set(Math.sin(a) * 0.07, 0.06, Math.cos(a) * 0.07);
    log.rotation.set(0, a, 0);
    log.rotateX(0.45);
    log.castShadow = true;
    group.add(log);
  }
  const flames = new THREE.Group();
  const flameParts: THREE.Mesh[] = [];
  // A low red-orange bed, three orange tongues leaning out, a yellow core.
  for (const [c, w, h, x, z, lean] of [
    [0xf0471a, 0.16, 0.07, 0, 0, 0],
    [0xff7a1a, 0.06, 0.2, 0.035, 0.02, 0.25],
    [0xff8c1a, 0.055, 0.24, -0.035, 0.025, -0.2],
    [0xff7a1a, 0.06, 0.17, 0, -0.04, 0.2],
    [0xffd24a, 0.05, 0.14, 0, 0, 0],
  ] as const) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, w),
      new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.92 }),
    );
    m.geometry.translate(0, h / 2, 0);
    m.position.set(x, 0.07, z);
    // Turned a quarter-diagonal and leaning out, so it reads as flames, not a block.
    m.rotation.set(z ? lean : 0, Math.PI / 4, x ? -lean : 0);
    flames.add(m);
    flameParts.push(m);
  }
  flames.visible = false;
  group.add(flames);
  const light = new THREE.PointLight(0xff9a3c, 0, 4.5, 1.6);
  light.position.set(0, 0.4, 0);
  group.add(light);
  const glow = halo(0xff9a3c, 1.6);
  glow.position.set(0, 0.25, 0);
  (glow.material as THREE.SpriteMaterial).opacity = 0;
  group.add(glow);
  smokeMap ??= glowTexture();
  const smoke: THREE.Sprite[] = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: smokeMap,
        color: 0x9a9a9a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    group.add(s);
    smoke.push(s);
  }
  return { group, flames, flameParts, light, halo: glow, smoke };
}

let smokeMap: THREE.Texture | null = null;

/** Sparks off the anvil (model space, on its face at about 0.34 up): a few flying out from each strike. */
const SPARKS = 10;
function makeSparks(): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  // Each spark's way out (fixed): up and out every which way.
  const dirs = new Float32Array(SPARKS * 3);
  for (let i = 0; i < SPARKS; i++) {
    const a = (i / SPARKS) * Math.PI * 2 + Math.random() * 0.5;
    const out = 0.5 + Math.random() * 0.6;
    dirs.set([Math.cos(a) * out, 0.9 + Math.random() * 0.8, Math.sin(a) * out], i * 3);
  }
  g.userData.dirs = dirs;
  const p = new THREE.Points(
    g,
    new THREE.PointsMaterial({ color: 0xffd060, size: 0.06, transparent: true, depthWrite: false }),
  );
  p.visible = false;
  p.frustumCulled = false;
  return p;
}

function sparkStep(p: THREE.Points, t: number) {
  const LIFE = 0.3;
  p.visible = t < LIFE;
  if (!p.visible) return;
  const pos = p.geometry.getAttribute("position") as THREE.BufferAttribute;
  const dirs = p.geometry.userData.dirs as Float32Array;
  for (let i = 0; i < SPARKS; i++)
    pos.setXYZ(
      i,
      dirs[i * 3]! * t * 0.5,
      0.34 + dirs[i * 3 + 1]! * t * 0.5 - 2 * t * t,
      dirs[i * 3 + 2]! * t * 0.5,
    );
  pos.needsUpdate = true;
  (p.material as THREE.PointsMaterial).opacity = 1 - t / LIFE;
}

function disposeFire(f: Fire) {
  f.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const x of mats) (x as THREE.Material).dispose();
  });
}

function halo(colour: number, size: number): THREE.Sprite {
  haloMap ??= glowTexture();
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloMap,
      color: colour,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  s.scale.setScalar(size);
  s.raycast = () => {};
  return s;
}

const LIGHT_COLOURS = [0xff5a4f, 0xffd447, 0x58b8ff, 0xfff6de, 0x7cff7a];

/** Little lights on the tree's cone, in the pivot's space (around the model's middle). */
function treeLights(box: THREE.Box3, centre: THREE.Vector3, seed: number): THREE.Points {
  let s = Math.floor(seed * 1e6) + 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const size = box.getSize(new THREE.Vector3());
  const n = 22;
  const pos = new Float32Array(n * 3);
  const base = new Float32Array(n * 3);
  const phase = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // Up the cone from a fifth of the height to near the top, on its surface.
    const f = 0.18 + 0.7 * ((i + rnd() * 0.8) / n);
    const r = (Math.min(size.x, size.z) / 2) * (1 - f) * 0.98;
    const a = i * 2.4 + rnd() * 0.6;
    pos.set([Math.sin(a) * r, box.min.y + size.y * f - centre.y, Math.cos(a) * r], i * 3);
    const c = new THREE.Color(LIGHT_COLOURS[i % LIGHT_COLOURS.length]!);
    base.set([c.r, c.g, c.b], i * 3);
    phase[i] = rnd() * 6.28;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(base.slice(), 3));
  g.userData = { base, phase };
  haloMap ??= glowTexture();
  const p = new THREE.Points(
    g,
    new THREE.PointsMaterial({
      map: haloMap,
      size: 0.45,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  p.raycast = () => {};
  return p;
}

/** Each light fades up and down on its own beat. */
function twinkle(lights: THREE.Points, t: number) {
  const g = lights.geometry;
  const { base, phase } = g.userData as { base: Float32Array; phase: Float32Array };
  const col = g.getAttribute("color") as THREE.BufferAttribute;
  for (let i = 0; i < phase.length; i++) {
    const k = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.4 + phase[i]!));
    col.setXYZ(i, base[i * 3]! * k, base[i * 3 + 1]! * k, base[i * 3 + 2]! * k);
  }
  col.needsUpdate = true;
}
