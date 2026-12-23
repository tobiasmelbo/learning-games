// Road marks (DESIGN.md §10.8): while building, every road tile shows which
// way it runs: a line from its middle to each side it opens to. Blue where
// the next tile's road meets it, orange with a bar where the road just ends
// (cars turn around there). The placement preview of a road tile shows its
// own lines and how they join, before it's placed. Conveyors get a yellow
// arrow on the belt, the way it carries things (also on the preview).

import * as THREE from "three";
import type { Item } from "../catalog/schema";
import type { Piece, World } from "../storage/schema";
import { STEP, roadMarks } from "./movement";
import { WorldIndex, beltDir } from "./world";

const LINKED = new THREE.Color(0x35c8ff);
const OPEN = new THREE.Color(0xff8a2a);
const BELT = new THREE.Color(0xffd23f);
const HALF = 0.045; // half a line's width
const LIFT = 0.05; // above the road surface

export class RoadMarks {
  readonly mesh = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }),
  );

  constructor(private lookup: (id: string) => Item | undefined) {
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  /** Rebuilds the marks for `world`, with `extra` (the placement preview) as if placed. */
  update(world: World, extra?: Piece) {
    const index = new WorldIndex(extra ? { ...world, pieces: [...world.pieces, extra] } : world, this.lookup);
    const pos: number[] = [];
    const col: number[] = [];
    // A flat rectangle from (x0,z0) to (x1,z1).
    const rect = (x0: number, z0: number, x1: number, z1: number, y: number, c: THREE.Color) => {
      const [ax, bx] = x0 < x1 ? [x0, x1] : [x1, x0];
      const [az, bz] = z0 < z1 ? [z0, z1] : [z1, z0];
      pos.push(ax, y, az, ax, y, bz, bx, y, bz, ax, y, az, bx, y, bz, bx, y, az);
      for (let i = 0; i < 6; i++) col.push(c.r, c.g, c.b);
    };
    for (const { cell, exits } of roadMarks(index)) {
      const cx = cell.x + 0.5,
        cz = cell.z + 0.5,
        y = cell.y + LIFT;
      const all = exits.every((e) => e.linked);
      rect(cx - HALF * 1.6, cz - HALF * 1.6, cx + HALF * 1.6, cz + HALF * 1.6, y, all ? LINKED : OPEN);
      for (const { d, linked } of exits) {
        const [dx, dz] = STEP[d];
        const c = linked ? LINKED : OPEN;
        const len = linked ? 0.5 : 0.4;
        // Along the line: from the middle to the edge; across: HALF either side.
        rect(cx - dz * HALF, cz - dx * HALF, cx + dx * len + dz * HALF, cz + dz * len + dx * HALF, y, c);
        // A dead end: a bar across the end.
        if (!linked)
          rect(
            cx + dx * (len - HALF * 2) - dz * 0.16,
            cz + dz * (len - HALF * 2) - dx * 0.16,
            cx + dx * len + dz * 0.16,
            cz + dz * len + dx * 0.16,
            y,
            c,
          );
      }
    }
    // Conveyors: a shaft and a head pointing the way the belt runs.
    for (const p of index.world.pieces) {
      const item = this.lookup(p.item);
      const d = item?.top ? beltDir(item, p.rot) : null;
      if (!d) continue;
      const [dx, dz] = STEP[d];
      const cx = p.x + 0.5,
        cz = p.z + 0.5,
        y = p.y + item!.top! + 0.02;
      rect(
        cx - dx * 0.3 - dz * 0.06,
        cz - dz * 0.3 - dx * 0.06,
        cx + dx * 0.06 + dz * 0.06,
        cz + dz * 0.06 + dx * 0.06,
        y,
        BELT,
      );
      pos.push(
        cx + dx * 0.36,
        y,
        cz + dz * 0.36,
        cx + dx * 0.04 - dz * 0.2,
        y,
        cz + dz * 0.04 - dx * 0.2,
        cx + dx * 0.04 + dz * 0.2,
        y,
        cz + dz * 0.04 + dx * 0.2,
      );
      for (let i = 0; i < 3; i++) col.push(BELT.r, BELT.g, BELT.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
  }

  set visible(on: boolean) {
    this.mesh.visible = on;
  }
}
