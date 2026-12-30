import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { bakeFlatColours, mergeParts, type Part } from "../src/hub/models";

const part = (material: THREE.Material, x = 0): Part => ({
  geometry: new THREE.BoxGeometry(1, 1, 1),
  material,
  local: new THREE.Matrix4().makeTranslation(x, 0, 0),
});
const flat = (hex: number) => new THREE.MeshStandardMaterial({ color: hex });

describe("baking flat colours (DECISIONS.md 67)", () => {
  it("joins one-colour materials into a single draw, keeping each colour", () => {
    const red = flat(0xff0000),
      blue = flat(0x0000ff);
    const parts = mergeParts(bakeFlatColours([part(red), part(blue, 2), part(red, 4)]));
    expect(parts).toHaveLength(1);
    const p = parts[0]!;
    expect((p.material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    expect((p.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xffffff);
    const colour = p.geometry.getAttribute("color");
    const seen = new Set<string>();
    for (let i = 0; i < colour.count; i++)
      seen.add([colour.getX(i), colour.getY(i), colour.getZ(i)].map((v) => v.toFixed(2)).join());
    expect([...seen].sort()).toEqual(
      [red.color, blue.color].map((c) => [c.r, c.g, c.b].map((v) => v.toFixed(2)).join()).sort(),
    );
  });

  it("leaves textured, see-through and lone materials alone", () => {
    const textured = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5 });
    const lone = flat(0x00ff00);
    const parts = bakeFlatColours([part(textured), part(glass), part(lone)]);
    expect(parts.map((p) => p.material)).toEqual([textured, glass, lone]);
  });

  it("only joins materials that differ in colour alone", () => {
    const shiny = new THREE.MeshStandardMaterial({ color: 0xff0000, roughness: 0.1 });
    const matte = new THREE.MeshStandardMaterial({ color: 0x0000ff, roughness: 1 });
    expect(mergeParts(bakeFlatColours([part(shiny), part(matte)]))).toHaveLength(2);
  });
});
