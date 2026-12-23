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
import { pickLine, voiceOf } from "./chatter";
import { t } from "../i18n";
import { WorldSound, type Emitter } from "../audio/world";
import { LANE, STEP, driveRoute, lanePoint, reachable, type Movement, type RouteStep } from "./movement";
import { Collision, GRAVITY, STEP as STEP_UP, freeAir, tryGround, type Body } from "./physics";
import type { HubScene } from "./scene";
import { WorldIndex, footprint, type Cell, type Dir } from "./world";

/** Top speed, cells per second. */
const SPEED: Record<Movement, number> = { walk: 1.1, hop: 1.3, fly: 1.6, drive: 2.4, sail: 0.9, swim: 1.0 };
/** Turning speed, radians per second. */
const TURN: Record<Movement, number> = { walk: 6, hop: 6, fly: 3, drive: 2.2, sail: 1.2, swim: 3 };
const ACCEL = 3;
/** How fast a conveyor carries what stands on it, cells per second (walking is 1.1). */
const BELT_SPEED = 0.6;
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
  partner: Mover | null;
  /** Its home cell marker and the line from there to where it is (shown while building). */
  home3d: THREE.Group;
  /** Its speech bubble: text, seconds until it shows, seconds it stays. */
  say: { text: string; delay: number; left: number; el: HTMLDivElement | null } | null;
}

const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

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
  /** What they sound like, heard from the camera (§10.10). */
  readonly sound: WorldSound;
  /** The first sync is done: movers added after it were just placed. */
  private synced = false;

  constructor(
    private scene: HubScene,
    private lookup: (id: string) => Item | undefined,
  ) {
    this.sound = new WorldSound(scene.camera);
    scene.scene.add(this.root);
    this.homes.visible = false;
    scene.scene.add(this.homes);
    scene.onTick = (dt) => this.tick(dt);
    scene.skipItem = (item) => !!item.movement;
    scene.extraPickables = () => [
      ...[...this.movers.values()].map((m) => m.group),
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
          partner: null,
          say: null,
          home3d: homeMarker(item, p.rot, { x: p.x, y: p.y, z: p.z }, i),
        };
        this.homes.add(mover.home3d);
        this.place(mover, 0, 0);
        this.root.add(group);
        this.movers.set(pk, mover);
        fresh.push(mover);
      }),
    );
    if (gen !== this.gen) return;
    // Just placed: it says hello, so you hear what it sounds like (not a
    // whole world's worth at once, as when another world opens).
    if (this.synced && fresh.length <= 2) for (const m of fresh) this.sound.talk(this.emitter(m), "Hello!");
    this.synced = true;
    for (const [pk, m] of this.movers)
      if (!seen.has(pk)) {
        m.anim?.dispose();
        this.homes.remove(m.home3d);
        disposeMarker(m.home3d);
        m.say?.el?.remove();
        for (const o of this.movers.values()) if (o.partner === m) o.partner = null;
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
    if (!this.movers.size || !this.col) {
      this.sound.update([], dt);
      return false;
    }
    // Small fixed-ish steps keep collisions honest after a slow frame.
    const steps = Math.min(4, Math.ceil(dt / 0.034));
    for (let i = 0; i < steps; i++) {
      for (const m of this.movers.values()) this.step(m, dt / steps);
      this.separate();
    }
    const now = performance.now();
    for (const m of this.movers.values()) {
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
    if (m.talk > 0) {
      m.talk -= dt;
      const p = m.partner;
      if (p) {
        const diff = wrap(Math.atan2(p.body.x - b.x, p.body.z - b.z) - m.yaw);
        if (mv !== "drive" && mv !== "sail") m.yaw = wrap(m.yaw + clamp(diff, -TURN[mv] * dt, TURN[mv] * dt));
      }
      if (m.talk <= 0) m.partner = null;
    } else if (m.idle > 0) m.idle -= dt;
    else {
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
          if (!m.goal.length) m.idle = 1 + Math.random() * 4;
        } else {
          if (flat > 0.05) {
            const diff = wrap(Math.atan2(dx, dz) - m.yaw);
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
          } else if ((m.stuck += dt) > STUCK) {
            m.goal = [];
            m.tail = null;
            m.idle = 0.5 + Math.random();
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
        // A hopper lands: thump (animals) or boing (figures).
        if (mv === "hop" && m.vy < -1.5) this.sound.step(this.emitter(m));
        m.vy = 0;
        m.onGround = true;
      } else b.y = ny;
    }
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
      },
      anim.has,
    );
    anim.play(clip, speed);
    anim.update(dt);
  }

  /** Movers bump into each other: push overlapping pairs apart, if there is room. */
  private separate() {
    const list = [...this.movers.values()];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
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
    let up = 0;
    for (const m of this.movers.values()) if (m.say) up++;
    if (up + 2 > MAX_BUBBLES) return;
    const lines = (role: string) => t(`hub.chatter.${role}`);
    for (const [m, other, reply] of [
      [a, b, false],
      [b, a, true],
    ] as const) {
      m.talk = TALK;
      m.cooldown = COOLDOWN + Math.random() * 6;
      m.partner = other;
      m.v = 0;
      m.say = {
        text: pickLine(voiceOf(m.item), lines, Math.random, reply),
        delay: reply ? REPLY_DELAY : 0,
        left: TALK - (reply ? REPLY_DELAY : 0),
        el: null,
      };
    }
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
      this.sound.talk(this.emitter(m), s.text);
    }
    s.left -= dt;
    if (s.left <= 0) {
      s.el.remove();
      m.say = null;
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
    s.el.style.opacity = String(Math.min(1, (TALK - s.left) * 5, s.left * 3));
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
    const q = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      m.yaw + extraYaw + facingYaw(m.item),
    );
    const offset = c.clone().sub(c.clone().applyQuaternion(q));
    const b = m.body;
    // Boats ride the water surface, fish swim just under it (water sits below level 0, §10.8).
    if (b.y < 0.01 && (m.movement === "sail" || m.movement === "swim"))
      lift += m.movement === "sail" ? WATER_Y - 0.08 : WATER_Y - 0.12;
    m.group.position.set(b.x - c.x, m.shownY - m.prep.box.min.y + lift, b.z - c.z).add(offset);
    m.group.quaternion.copy(q);
  }

  /** Dev/test: where every mover is and what it is doing. */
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
      clip: m.anim?.clip ?? null,
      talk: m.talk,
      say: m.say && m.say.delay <= 0 ? m.say.text : null,
    }));
  }

  dispose() {
    this.gen++;
    for (const m of this.movers.values()) {
      m.anim?.dispose();
      m.say?.el?.remove();
      disposeMarker(m.home3d);
    }
    this.scene.scene.remove(this.homes);
    this.scene.scene.remove(this.root);
    this.scene.onTick = null;
    this.sound.dispose();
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
