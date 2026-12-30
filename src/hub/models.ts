// GLB loading, caching and placement (DESIGN.md §6.2, §10.7).
//
// A model is scaled by its kit scale, turned by the piece's rotation, then its
// bounding box is centred on the footprint with its lowest point on the floor
// of the bottom cell. Walls are centred on their cell edge instead.

import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { itemScale, modelUrl } from "../catalog";
import type { Item } from "../catalog/schema";
import type { Piece } from "../storage/schema";
import { footprint, wallEdge } from "./world";
import { WATER_Y } from "./terrain";

/** How far a lily pad's bottom sits below the still water: its top clears it by 0.008. */
const LILY_SINK = 0.012;

export interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  /** Part transform inside the scaled model. */
  local: THREE.Matrix4;
}

export interface Prepared {
  item: Item;
  parts: Part[];
  /** Bounds of the scaled, unrotated model. */
  box: THREE.Box3;
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<Prepared>>();
const gltfs = new Map<string, Promise<GLTF>>();

/**
 * Greens that fit the game's grass (DECISIONS.md 47): the nature kit's
 * leaves and grass are a blue-ish teal. Keyed by kit, then material name;
 * colours are sRGB. Deciduous leaves a fresh green a little darker than the
 * ground, so trees stand out on it; pines the deep green of the castle
 * kit's fir ("Lite grantre").
 */
const RECOLOUR: Record<string, Record<string, number>> = {
  nature: { leafsGreen: 0x52a33f, leafsDark: 0x2f8c55, grass: 0x5fae42 },
  racing: { grass: 0x58a446 },
  // The furniture kit is pale (DECISIONS.md 93): a warm honey wood, crisp
  // sheets, darker metal. Fabrics differ per piece (RECOLOUR_ITEM).
  furniture: {
    wood: 0xc9772f,
    carpetWhite: 0xfff6e8,
    metal: 0x8d9aa6,
    metalDark: 0x3a4250,
    plant: 0x36b84a,
    woodDark: 0xc4562e,
    lamp: 0xffcf3a,
  },
};

/**
 * Per item, after the kit's. Mars roads use the city roads' tiles (the
 * racing kit) in Mars colours: a dark rust-brown surface with pale dust kerbs.
 */
const MARS_ROAD = { road: 0x7a4532, grey: 0xe2b48f };
const RECOLOUR_ITEM: Record<string, Record<string, number>> = {
  // Furniture in colours that pop: each piece its own bright fabric.
  "home.sofa": { carpet: 0xe8452f },
  "home.armchair": { carpet: 0x1fa59b },
  "home.bed": { carpet: 0x2f7de1 },
  "home.bed_double": { carpet: 0x8e4fd6 },
  "home.rug_round": { carpet: 0xf0a020, carpetDarker: 0xd2452f },
  "home.tv": { metalDark: 0xe23b3b, metal: 0x1d2330 }, // a red frame round a dark screen
  "home.fridge": { metalLight: 0x8fe0c8, metalMedium: 0x46b496 },
  "home.stove": { wood: 0xd9413a, carpetWhite: 0xf2efe8 }, // a red retro stove
  "home.bookcase": { wood: 0xa64b22 },
  "home.table_round": { wood: 0xd9822b },
  "home.bathtub": { metalLight: 0x9fd8f5, metalDark: 0x2f9fd8 },
  "space.road_straight": MARS_ROAD,
  "space.road_corner": MARS_ROAD,
  "space.road_cross": MARS_ROAD,
};

function recolour(root: THREE.Object3D, item: Item) {
  const map = { ...RECOLOUR[item.kit], ...RECOLOUR_ITEM[item.id] };
  if (!Object.keys(map).length) return;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const hex = (map as Record<string, number>)[mat.name];
      if (hex !== undefined && "color" in mat) (mat as THREE.MeshStandardMaterial).color.setHex(hex);
    }
  });
}

/** The item's GLB, loaded once, its scene scaled by the kit scale (shared: clone before adding to a scene). */
export function loadGltf(item: Item): Promise<GLTF> {
  let p = gltfs.get(item.id);
  if (!p) {
    p = loader.loadAsync(modelUrl(item)).then((gltf) => {
      recolour(gltf.scene, item);
      gltf.scene.scale.setScalar(itemScale(item));
      gltf.scene.updateMatrixWorld(true);
      return gltf;
    });
    p.catch(() => gltfs.delete(item.id));
    gltfs.set(item.id, p);
  }
  return p;
}

export function loadPrepared(item: Item): Promise<Prepared> {
  let p = cache.get(item.id);
  if (!p) {
    p = loadGltf(item).then((gltf) => {
      const root = gltf.scene;
      const parts: Part[] = [];
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        // Some kits (nature) mark every material fully metallic; with no
        // environment map that renders dark and dull, so treat them as matte.
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          const std = mat as THREE.MeshStandardMaterial;
          if (std.isMeshStandardMaterial && !std.metalnessMap) std.metalness = 0;
        }
        // Road and path tiles bring their own strip of grass along the edges.
        // On painted ground (§10.8) that's the wrong green, and on sand or
        // snow the wrong ground: drop it, the terrain shows through instead.
        if (item.terrain && !Array.isArray(m.material) && /^grass/i.test(m.material.name)) return;
        parts.push({ geometry: m.geometry, material: m.material, local: m.matrixWorld.clone() });
      });
      return { item, parts: mergeParts(bakeFlatColours(parts)), box: new THREE.Box3().setFromObject(root) };
    });
    p.catch(() => cache.delete(item.id));
    cache.set(item.id, p);
  }
  return p;
}

const MAPS = [
  "map",
  "emissiveMap",
  "normalMap",
  "bumpMap",
  "roughnessMap",
  "metalnessMap",
  "aoMap",
  "alphaMap",
  "lightMap",
  "displacementMap",
] as const;

function plain(m: THREE.Material | THREE.Material[]): m is THREE.MeshStandardMaterial {
  const s = m as THREE.MeshStandardMaterial;
  return (
    !Array.isArray(m) &&
    !!s.isMeshStandardMaterial &&
    !s.transparent &&
    s.opacity === 1 &&
    !s.vertexColors &&
    MAPS.every((k) => !s[k])
  );
}

/**
 * Some kits (furniture, racing) colour a model with one plain material per
 * colour: a stove has five, and each is a draw of its own, twice with
 * shadows. Bakes those colours into the geometry (a `color` attribute)
 * under one shared white material with vertex colours, so mergeParts makes
 * them a single draw (DECISIONS.md 67). Only parts whose materials differ
 * in colour alone are joined; textured, see-through or already
 * vertex-coloured parts stay as they are.
 */
export function bakeFlatColours(parts: Part[]): Part[] {
  const out: Part[] = [];
  const groups = new Map<string, Part[]>();
  for (const p of parts) {
    if (!plain(p.material) || p.geometry.getAttribute("color")) {
      out.push(p);
      continue;
    }
    const s = p.material;
    const key = [
      s.metalness,
      s.roughness,
      s.emissive.getHex(),
      s.emissiveIntensity,
      s.side,
      s.flatShading,
    ].join();
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  for (const list of groups.values()) {
    if (new Set(list.map((p) => p.material)).size < 2) {
      out.push(...list);
      continue;
    }
    const shared = (list[0]!.material as THREE.MeshStandardMaterial).clone();
    shared.name = "baked";
    shared.color.set(0xffffff);
    shared.vertexColors = true;
    for (const p of list) {
      const { r, g, b } = (p.material as THREE.MeshStandardMaterial).color;
      const geometry = p.geometry.clone();
      // A plain material reads no UVs; dropping them lets more parts merge.
      for (const name of Object.keys(geometry.attributes))
        if (name !== "position" && name !== "normal") geometry.deleteAttribute(name);
      const n = geometry.getAttribute("position").count;
      const colour = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) colour.set([r, g, b], i * 3);
      geometry.setAttribute("color", new THREE.BufferAttribute(colour, 3));
      out.push({ geometry, material: shared, local: p.local });
    }
  }
  return out;
}

/**
 * Merges parts that share a material into one geometry (§10.7 draw calls):
 * each part is one draw per instance batch, and one more for shadows. Parts
 * that can't be merged (multi-material, different attributes) stay as they are.
 */
export function mergeParts(parts: Part[]): Part[] {
  const out: Part[] = [];
  const byMaterial = new Map<THREE.Material, Part[]>();
  for (const p of parts) {
    if (Array.isArray(p.material)) out.push(p);
    else byMaterial.set(p.material, [...(byMaterial.get(p.material) ?? []), p]);
  }
  for (const [material, list] of byMaterial) {
    if (list.length < 2) {
      out.push(...list);
      continue;
    }
    // Mirrored parts would flip their winding when baked in; keep them apart.
    const flat = list.filter((p) => p.local.determinant() > 0);
    const keep = list.filter((p) => p.local.determinant() <= 0);
    const key = (g: THREE.BufferGeometry) => `${Object.keys(g.attributes).sort().join()}|${g.index ? 1 : 0}`;
    const sets = new Map<string, Part[]>();
    for (const p of flat) sets.set(key(p.geometry), [...(sets.get(key(p.geometry)) ?? []), p]);
    for (const set of sets.values()) {
      const merged =
        set.length > 1 ? mergeGeometries(set.map((p) => p.geometry.clone().applyMatrix4(p.local))) : null;
      if (merged) out.push({ geometry: merged, material, local: new THREE.Matrix4() });
      else out.push(...set);
    }
    out.push(...keep);
  }
  return out;
}

const Y = new THREE.Vector3(0, 1, 0);

/**
 * World matrix of a placed piece's model root. Cell (x,y,z) spans
 * [x,x+1]×[y,y+1]×[z,z+1]. `drop`: how far below its cell's floor it stands
 * (on a table lower than its cell, see tableDrop).
 */
export function pieceMatrix(
  prep: Prepared,
  piece: Pick<Piece, "x" | "y" | "z" | "rot" | "edge">,
  drop = 0,
): THREE.Matrix4 {
  const { item, box } = prep;
  const q = new THREE.Quaternion().setFromAxisAngle(Y, (-piece.rot * Math.PI) / 2 + facingYaw(item));
  const c = box.getCenter(new THREE.Vector3());
  // A model whose box is off its middle (a wreath on one face of a wall): its own middle.
  if (item.centre) {
    const s = itemScale(item);
    c.x = item.centre[0] * s;
    c.z = item.centre[1] * s;
  }
  c.applyQuaternion(q);
  let target: THREE.Vector3;
  if (item.shape === "wall") {
    const e = piece.edge ?? wallEdge(piece.rot);
    const off = { n: [0.5, 0], e: [1, 0.5], s: [0.5, 1], w: [0, 0.5] }[e];
    target = new THREE.Vector3(piece.x + off[0]!, 0, piece.z + off[1]!);
  } else {
    const [w, , d] = footprint(item, piece.rot);
    target = new THREE.Vector3(piece.x + w / 2, 0, piece.z + d / 2);
  }
  // "fill": stretched up to the cells' full height (pieces stack flush on it).
  const sy = item.fill ? item.size[1] / Math.max(0.01, box.max.y - box.min.y) : 1;
  const lift = item.lift ?? 0;
  const pos = new THREE.Vector3(target.x - c.x, piece.y - box.min.y * sy - drop + lift, target.z - c.z);
  // A lily or a buoy floats on the water, which sits a little below level 0.
  // A lily pad lies on top instead: its flat top (0.02 above its bottom)
  // just clears the surface, and it rides the swell (props.ts), so the water
  // never laps over it.
  if (item.water && piece.y === 0) pos.y += WATER_Y - (item.id === "nature.lily" ? LILY_SINK : 0.03);
  // A road tile bigger than its cell (the city crossing's arms reach half a
  // cell into the next tiles) sits a hair higher, so it doesn't flicker
  // against the road it overlaps.
  if (item.exits) {
    const [w, , d] = footprint(item, piece.rot);
    const size = box.getSize(new THREE.Vector3());
    if (Math.max(size.x, size.z) > Math.max(w, d) + 0.05) pos.y += 0.004;
  }
  return new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, sy, 1));
}

/**
 * How far a piece standing on a table is drawn below its cell's floor: the
 * gap between the table's top and the cell's top (a round table is 0.37
 * high, so what stands on it is drawn 0.63 lower).
 */
export function tableDrop(table: Prepared): number {
  return Math.max(0, table.item.size[1] - (table.box.max.y - table.box.min.y));
}

/** Extra turn so the model's front points along +Z (catalog `forward`). */
export const facingYaw = (item: Item): number => (item.forward === "-z" ? Math.PI : 0);
