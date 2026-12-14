// GLB loading, caching and placement (DESIGN.md §6.2, §10.7).
//
// A model is scaled by its kit scale, turned by the piece's rotation, then its
// bounding box is centred on the footprint with its lowest point on the floor
// of the bottom cell. Walls are centred on their cell edge instead.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { kitScale, modelUrl } from "../catalog";
import type { Item } from "../catalog/schema";
import type { Piece } from "../storage/schema";
import { footprint, wallEdge } from "./world";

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

export function loadPrepared(item: Item): Promise<Prepared> {
  let p = cache.get(item.id);
  if (!p) {
    p = loader.loadAsync(modelUrl(item)).then((gltf) => {
      const root = gltf.scene;
      root.scale.setScalar(kitScale(item.kit));
      root.updateMatrixWorld(true);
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
        parts.push({ geometry: m.geometry, material: m.material, local: m.matrixWorld.clone() });
      });
      return { item, parts, box: new THREE.Box3().setFromObject(root) };
    });
    p.catch(() => cache.delete(item.id));
    cache.set(item.id, p);
  }
  return p;
}

const Y = new THREE.Vector3(0, 1, 0);

/** World matrix of a placed piece's model root. Cell (x,y,z) spans [x,x+1]×[y,y+1]×[z,z+1]. */
export function pieceMatrix(prep: Prepared, piece: Pick<Piece, "x" | "y" | "z" | "rot" | "edge">): THREE.Matrix4 {
  const { item, box } = prep;
  const q = new THREE.Quaternion().setFromAxisAngle(Y, (-piece.rot * Math.PI) / 2);
  const c = box.getCenter(new THREE.Vector3()).applyQuaternion(q);
  let target: THREE.Vector3;
  if (item.shape === "wall") {
    const e = piece.edge ?? wallEdge(piece.rot);
    const off = { n: [0.5, 0], e: [1, 0.5], s: [0.5, 1], w: [0, 0.5] }[e];
    target = new THREE.Vector3(piece.x + off[0]!, 0, piece.z + off[1]!);
  } else {
    const [w, , d] = footprint(item, piece.rot);
    target = new THREE.Vector3(piece.x + w / 2, 0, piece.z + d / 2);
  }
  const pos = new THREE.Vector3(target.x - c.x, piece.y - box.min.y, target.z - c.z);
  return new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1));
}
