// Wandering characters, creatures and vehicles (DESIGN.md §10.5). Grid-based:
// each mover goes cell to cell, smoothly interpolated, idles 1–5 s, and stays
// within a few cells of where it was placed. Only the placement is saved.

import * as THREE from "three";
import type { Item } from "../catalog/schema";
import type { World } from "../storage/schema";
import { loadPrepared, pieceMatrix, type Prepared } from "./models";
import { airFree, reachable, type Movement } from "./movement";
import type { HubScene } from "./scene";
import { WorldIndex, type Cell } from "./world";

const SPEED: Record<Movement, number> = { walk: 1.3, hop: 1.6, fly: 1.6, drive: 2.6, sail: 1.0, swim: 1.2 };
const RADIUS = 5;
const key = (c: Cell) => `${c.x},${c.y},${c.z}`;

interface Mover {
  pieceKey: string;
  item: Item;
  prep: Prepared;
  group: THREE.Group;
  home: Cell;
  at: Cell;
  path: Cell[];
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  idle: number;
  yaw: number;
  phase: number;
}

export class Creatures {
  private movers = new Map<string, Mover>();
  private index: WorldIndex | null = null;
  private reserved = new Set<string>();
  private root = new THREE.Group();

  constructor(
    private scene: HubScene,
    private lookup: (id: string) => Item | undefined,
  ) {
    scene.scene.add(this.root);
    scene.onTick = (dt) => this.tick(dt);
    scene.skipItem = (item) => !!item.movement;
    scene.extraPickables = () => [...this.movers.values()].map((m) => m.group);
  }

  /** Matches movers to the world's pieces: keeps existing ones, adds new, drops removed. */
  async sync(world: World) {
    this.index = new WorldIndex(world, this.lookup);
    const seen = new Set<string>();
    await Promise.all(
      world.pieces.map(async (p, i) => {
        const item = this.lookup(p.item);
        if (!item?.movement) return;
        const pk = `${p.item}@${p.x},${p.y},${p.z}`;
        seen.add(pk);
        const old = this.movers.get(pk);
        if (old) {
          old.group.userData.piece = i;
          return;
        }
        const prep = await loadPrepared(item).catch(() => null);
        if (!prep) return;
        const group = new THREE.Group();
        for (const part of prep.parts) {
          const m = new THREE.Mesh(part.geometry, part.material);
          m.applyMatrix4(part.local);
          m.castShadow = true;
          group.add(m);
        }
        group.userData.piece = i;
        const home = { x: p.x, y: p.y, z: p.z };
        const pos = this.cellPos(prep, home);
        const mover: Mover = {
          pieceKey: pk, item, prep, group, home, at: home, path: [], from: pos.clone(), to: pos.clone(), t: 1,
          idle: Math.random() * 2, yaw: (-p.rot * Math.PI) / 2, phase: Math.random() * 6,
        };
        this.place(mover, pos, 0);
        this.root.add(group);
        this.movers.set(pk, mover);
      }),
    );
    for (const [pk, m] of this.movers)
      if (!seen.has(pk)) {
        this.root.remove(m.group);
        this.movers.delete(pk);
      }
    this.reserved = new Set([...this.movers.values()].map((m) => key(m.at)));
    this.scene.render();
  }

  /** Model origin for standing in cell c (centred, on the floor). */
  private cellPos(prep: Prepared, c: Cell): THREE.Vector3 {
    const m = pieceMatrix(prep, { x: c.x, y: c.y, z: c.z, rot: 0 });
    return new THREE.Vector3().setFromMatrixPosition(m);
  }

  private place(m: Mover, pos: THREE.Vector3, hop: number) {
    // Turn around the model's centre, not its origin.
    const c = m.prep.box.getCenter(new THREE.Vector3());
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), m.yaw);
    const offset = c.clone().sub(c.clone().applyQuaternion(q));
    m.group.position.copy(pos).add(offset);
    m.group.position.y += hop;
    m.group.quaternion.copy(q);
  }

  private plan(m: Mover) {
    const index = this.index;
    if (!index || !m.item.movement) return;
    if (m.item.movement === "fly") {
      for (let tries = 0; tries < 8; tries++) {
        const c = {
          x: m.home.x + Math.round((Math.random() * 2 - 1) * RADIUS),
          y: Math.max(1, Math.min(index.world.size.y - 1, m.home.y + 1 + Math.floor(Math.random() * 3))),
          z: m.home.z + Math.round((Math.random() * 2 - 1) * RADIUS),
        };
        if (airFree(index, c) && !this.reserved.has(key(c))) {
          m.path = [c];
          return;
        }
      }
      return;
    }
    const options = [...reachable(index, m.at, m.item.movement, RADIUS).entries()].filter(([k, path]) => path.length && !this.reserved.has(k) && Math.abs(path.at(-1)!.x - m.home.x) <= RADIUS && Math.abs(path.at(-1)!.z - m.home.z) <= RADIUS);
    if (options.length) m.path = [...options[Math.floor(Math.random() * options.length)]![1]];
  }

  private tick(dt: number): boolean {
    if (!this.movers.size) return false;
    for (const m of this.movers.values()) {
      if (m.t < 1) {
        const dist = Math.max(0.5, m.from.distanceTo(m.to));
        m.t = Math.min(1, m.t + (dt * SPEED[m.item.movement!]) / dist);
        const pos = m.from.clone().lerp(m.to, m.t);
        let hop = 0;
        if (m.item.movement === "hop") hop = Math.sin(m.t * Math.PI) * 0.25;
        if (m.item.movement === "fly" || m.item.movement === "swim") hop = Math.sin(performance.now() / 300 + m.phase) * 0.06;
        this.place(m, pos, hop);
        continue;
      }
      if (m.idle > 0) {
        m.idle -= dt;
        if (m.item.movement === "fly") this.place(m, m.to, Math.sin(performance.now() / 300 + m.phase) * 0.06);
        continue;
      }
      if (!m.path.length) {
        this.plan(m);
        if (!m.path.length) {
          m.idle = 1 + Math.random() * 4;
          continue;
        }
      }
      const next = m.path.shift()!;
      if (this.reserved.has(key(next))) {
        // Someone is there: wait and replan (movers never share a cell).
        m.path = [];
        m.idle = 0.5 + Math.random();
        continue;
      }
      this.reserved.delete(key(m.at));
      this.reserved.add(key(next));
      m.from = this.cellPos(m.prep, m.at);
      m.to = this.cellPos(m.prep, next);
      if (this.isSlope(m.at) || this.isSlope(next)) m.to.y = (m.from.y + m.to.y) / 2 + (next.y - m.at.y) * 0.5;
      const dir = m.to.clone().sub(m.from);
      if (dir.x || dir.z) m.yaw = Math.atan2(dir.x, dir.z);
      m.at = next;
      m.t = 0;
      if (!m.path.length) m.idle = 1 + Math.random() * 4;
    }
    return true;
  }

  private isSlope(c: Cell) {
    return this.index?.pieceAt(c.x, c.y, c.z, "volume")?.item.shape === "slope";
  }

  dispose() {
    this.scene.scene.remove(this.root);
    this.scene.onTick = null;
  }
}
