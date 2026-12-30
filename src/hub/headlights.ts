// Headlights (DECISIONS.md 86): everything that drives (cars, trucks, karts,
// tractors, the rover) gets two lamps at its front and a pale fan of light on
// the ground ahead. They fade in with the night glows (scene.ts nightGlow)
// and are hidden by day. The materials are shared, so turning all of them up
// or down is two numbers a frame, and they cost no lights in the shader.

import * as THREE from "three";
import type { Item } from "../catalog/schema";
import { facingYaw, type Prepared } from "./models";
import { glowTexture } from "./scene";

let lampMat: THREE.SpriteMaterial | null = null;
let beamMat: THREE.MeshBasicMaterial | null = null;
let beamGeo: THREE.PlaneGeometry | null = null;
const all = new Set<THREE.Object3D>();
let shown = -1;

/** A fan of light: bright at the narrow end (the car), fading out ahead. */
function beamTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const g = c.getContext("2d")!;
  // y = 0 is the far end, 128 the car.
  const grad = g.createLinearGradient(0, 128, 0, 0);
  grad.addColorStop(0, "rgba(255,244,214,0.9)");
  grad.addColorStop(0.5, "rgba(255,244,214,0.35)");
  grad.addColorStop(1, "rgba(255,244,214,0)");
  g.fillStyle = grad;
  g.filter = "blur(4px)";
  g.beginPath();
  g.moveTo(20, 124);
  g.lineTo(44, 124);
  g.lineTo(62, 4);
  g.lineTo(2, 4);
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const noPick = () => {};

/** Puts headlights on a driving mover's model group (in its model space). */
export function addHeadlights(group: THREE.Group, prep: Prepared, item: Item): void {
  lampMat ??= new THREE.SpriteMaterial({
    map: glowTexture(),
    color: 0xfff2c8,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  beamMat ??= new THREE.MeshBasicMaterial({
    map: beamTexture(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // Lies on the ground: drawn over it without fighting it.
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  beamGeo ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const b = prep.box;
  const size = b.getSize(new THREE.Vector3());
  // The model's front: +z, or -z for a model built facing the other way.
  const dir = facingYaw(item) ? -1 : 1;
  const front = dir > 0 ? b.max.z : b.min.z;
  const lights = new THREE.Group();
  lights.name = "headlights";
  const lampY = b.min.y + size.y * 0.32;
  const lampSize = Math.max(0.18, size.x * 0.3);
  for (const side of [-1, 1]) {
    const s = new THREE.Sprite(lampMat);
    s.position.set(b.min.x + size.x * (0.5 + side * 0.3), lampY, front + dir * 0.02);
    s.scale.setScalar(lampSize);
    s.raycast = noPick;
    lights.add(s);
  }
  // The fan on the ground: as wide as the car where it starts, about two
  // cells long.
  const len = Math.max(1.6, size.z * 2.2);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.scale.set(size.x * 2.6, 1, len);
  // The texture's far end lies toward -z: turned round for a +z front.
  beam.rotation.y = dir > 0 ? Math.PI : 0;
  beam.position.set(b.min.x + size.x / 2, b.min.y + 0.015, front + (dir * len) / 2);
  beam.raycast = noPick;
  beam.renderOrder = 1;
  lights.add(beam);
  lights.visible = shown > 0.02;
  group.add(lights);
  all.add(lights);
}

/** Forgets a mover's headlights (it was taken away). */
export function removeHeadlights(group: THREE.Group): void {
  const l = group.getObjectByName("headlights");
  if (l) all.delete(l);
}

/** How bright every headlight is: 0 by day, 1 at night. */
export function setHeadlights(level: number): void {
  if (Math.abs(level - shown) < 0.005) return;
  shown = level;
  if (lampMat) lampMat.opacity = level;
  if (beamMat) beamMat.opacity = level * 0.5;
  for (const l of all) l.visible = level > 0.02;
}
