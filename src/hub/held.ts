/**
 * Things held in a figure's hand or stood in a weapon rack (DECISIONS.md
 * 100): Kenney's mini-characters sword and spear, and the survival kit's
 * hammer for the anvil. Not catalog items: they belong to the rack and the
 * anvil. Loaded once; each use is a clone sharing geometry and materials
 * (never dispose a clone's).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export type Weapon = "sword" | "spear";
/** Weapons from racks, the smith's hammer, and an archer's bow and its arrows (DECISIONS.md 135). */
export type Held = Weapon | "hammer" | "bow" | "arrow";
export const WEAPONS: Weapon[] = ["sword", "spear"];

const FILES: Record<Held, { file: string; scale: number }> = {
  sword: { file: "models/mini-characters/weapon-sword.glb", scale: 1 },
  spear: { file: "models/mini-characters/weapon-spear.glb", scale: 1 },
  bow: { file: "models/mini-characters/weapon-bow.glb", scale: 1 },
  arrow: { file: "models/mini-characters/weapon-arrow.glb", scale: 1 },
  // The survival kit is drawn at twice its size (kits.json).
  hammer: { file: "models/survival/tool-hammer.glb", scale: 2 },
};

const templates = new Map<Held, THREE.Object3D>();
let loading: Promise<void> | null = null;

/** Starts loading (once); resolves when all are there. */
export function loadHeld(): Promise<void> {
  loading ??= (async () => {
    const loader = new GLTFLoader();
    await Promise.all(
      (Object.keys(FILES) as Held[]).map(async (k) => {
        try {
          const gltf = await loader.loadAsync(import.meta.env.BASE_URL + FILES[k].file);
          gltf.scene.scale.setScalar(FILES[k].scale);
          gltf.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) m.castShadow = true;
          });
          templates.set(k, gltf.scene);
        } catch {
          // Missing: it just isn't shown.
        }
      }),
    );
  })();
  return loading;
}

/** A copy to add to a scene, or null while it's loading. */
export function heldModel(kind: Held): THREE.Object3D | null {
  return templates.get(kind)?.clone() ?? null;
}

/**
 * Where a held thing sits on the figure's right arm bone ("arm-right" of the
 * mini-characters, whose arm reaches out along -x to the hand at about
 * -0.25): the grip in the fist, upright while the arm is held forward.
 */
export function gripOn(kind: Held, o: THREE.Object3D) {
  o.position.set(-0.25, 0, 0.01);
  o.rotation.set(0, 0, 0);
  // A spear is held near its middle; the hammer by the end of its handle.
  if (kind === "spear") o.position.y -= 0.28;
  // A bow by its middle, its curve out in front.
  if (kind === "bow") o.position.y -= 0.24;
  if (kind === "hammer") o.position.y -= 0.02;
}

/** The arm-right rotation of the figures' "holding-right" clip: the arm forward, holding. */
export const HOLD_ARM = new THREE.Quaternion(0, -0.5, 0, -0.866).normalize();
