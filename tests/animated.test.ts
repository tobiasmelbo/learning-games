import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Animator, chooseClip, madeClips, rigify, type Doing } from "../src/hub/animated";

const doing = (d: Partial<Doing> = {}): Doing => ({
  movement: "walk",
  onGround: true,
  vy: 0,
  v: 0,
  talking: false,
  idleVariant: null,
  ...d,
});
const all = () => true;

describe("choosing a clip", () => {
  it("figures stand, walk, sprint, jump up and fall", () => {
    expect(chooseClip("figure", doing(), all).clip).toBe("idle");
    expect(chooseClip("figure", doing({ v: 1 }), all).clip).toBe("walk");
    expect(chooseClip("figure", doing({ v: 2 }), all).clip).toBe("sprint");
    expect(chooseClip("figure", doing({ onGround: false, vy: 3 }), all).clip).toBe("jump");
    expect(chooseClip("figure", doing({ onGround: false, vy: -1 }), all).clip).toBe("fall");
    expect(chooseClip("figure", doing({ talking: true, v: 1 }), all).clip).toBe("emote-yes");
  });
  it("walk speed follows ground speed, within limits", () => {
    expect(chooseClip("figure", doing({ v: 1.1 }), all).speed).toBeCloseTo(1);
    expect(chooseClip("figure", doing({ v: 0.2 }), all).speed).toBe(0.6);
  });
  it("pets eat or dance when idle, and fliers never stand still", () => {
    expect(chooseClip("pet", doing({ idleVariant: "eat" }), all).clip).toBe("eat");
    expect(chooseClip("pet", doing({ idleVariant: "eat" }), (n) => n !== "eat").clip).toBe("idle");
    expect(chooseClip("pet", doing({ movement: "fly" }), all).clip).toBe("walk");
    expect(chooseClip("pet", doing({ v: 2 }), all).clip).toBe("run");
    // Hoppers are in the air most of the time: still "walking".
    expect(chooseClip("figure", doing({ movement: "hop", onGround: false, v: 1 }), all).clip).toBe("walk");
  });
});

describe("rigify", () => {
  /** Two boxes, the second a child part that a clip turns. */
  function model() {
    const mat = new THREE.MeshBasicMaterial();
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    body.name = "body";
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat);
    head.name = "head";
    head.position.set(0, 1, 0);
    body.add(head);
    root.add(body);
    root.scale.setScalar(2);
    root.updateMatrixWorld(true);
    return root;
  }

  it("makes one skinned mesh with a bone per part, in the same place", () => {
    const src = model();
    const box = new THREE.Box3().setFromObject(src);
    const out = rigify(src)!;
    const meshes: THREE.Object3D[] = [];
    out.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o));
    expect(meshes).toHaveLength(1);
    const skinned = meshes[0] as THREE.SkinnedMesh;
    expect(skinned.isSkinnedMesh).toBe(true);
    expect(skinned.skeleton.bones.map((b) => b.name)).toEqual(["body", "head"]);
    out.updateMatrixWorld(true);
    skinned.computeBoundingBox();
    const after = skinned.boundingBox!.clone().applyMatrix4(skinned.matrixWorld);
    expect(after.min.distanceTo(box.min)).toBeLessThan(1e-5);
    expect(after.max.distanceTo(box.max)).toBeLessThan(1e-5);
  });

  it("clips still drive the parts (bones found by name)", () => {
    const out = rigify(model())!;
    const turn = new THREE.QuaternionKeyframeTrack(
      "head.quaternion",
      [0, 1],
      [
        0,
        0,
        0,
        1,
        ...new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2).toArray(),
      ],
    );
    const mixer = new THREE.AnimationMixer(out);
    mixer.clipAction(new THREE.AnimationClip("turn", 1, [turn])).play();
    mixer.update(0.5); // halfway (at 1 a looping clip is back at its start)
    const head = out.getObjectByName("head")!;
    expect(head.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(Math.PI / 4, 3);
  });

  it("leaves skinned or single-part models alone", () => {
    const one = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
    expect(rigify(one)).toBe(null);
  });

  it("parts with different materials: one group (one draw) per material", () => {
    const two = model();
    const red = new THREE.MeshBasicMaterial();
    (two.getObjectByName("head") as THREE.Mesh).material = red;
    const mesh = rigify(two)!.getObjectByName("rigified") as THREE.SkinnedMesh;
    expect(Array.isArray(mesh.material)).toBe(true);
    expect((mesh.material as THREE.Material[]).length).toBe(2);
    expect(mesh.geometry.groups.length).toBe(2);
  });
});

describe("made clips (models without any)", () => {
  const box = (name: string, y: number, x = 0) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.3, 0.1).translate(0, -0.15, 0),
      new THREE.MeshBasicMaterial(),
    );
    m.name = name;
    m.position.set(x, y, 0);
    return m;
  };
  const figure = () => {
    const scene = new THREE.Group();
    const root = new THREE.Group();
    root.name = "astro";
    root.add(
      box("armLeft", 0.5, -0.13),
      box("armRight", 0.5, 0.13),
      box("legLeft", 0.2, -0.1),
      box("legRight", 0.2, 0.1),
    );
    scene.add(root);
    return scene;
  };

  it("a figure built from parts gets the figure clips and swings its legs in turn", () => {
    const scene = figure();
    const made = madeClips(scene, false)!;
    expect(made.rig).toBe("figure");
    expect(made.clips.map((c) => c.name)).toEqual(["idle", "walk", "sprint", "jump", "fall", "emote-yes"]);
    const anim = new Animator({ rig: made.rig, template: scene, clips: made.clips });
    anim.play("walk", 1, 0);
    anim.update(0.175); // a quarter step: legs at their widest
    const l = anim.object.getObjectByName("legLeft")!.rotation.x;
    const r = anim.object.getObjectByName("legRight")!.rotation.x;
    expect(Math.abs(l)).toBeGreaterThan(0.4);
    expect(l).toBeCloseTo(-r, 5);
  });

  it("a one-piece figure waddles; a one-piece animal gets the pet clips", () => {
    const one = () => {
      const scene = new THREE.Group();
      scene.add(box("body", 0.3));
      return scene;
    };
    const fig = madeClips(one(), false)!;
    expect(fig.rig).toBe("figure");
    const anim = new Animator({ rig: fig.rig, template: one(), clips: fig.clips });
    anim.play("walk", 1, 0);
    anim.update(0.15);
    expect(Math.abs(anim.object.getObjectByName("body")!.rotation.z)).toBeGreaterThan(0.1);
    expect(madeClips(one(), true)!.clips.map((c) => c.name)).toEqual([
      "idle",
      "walk",
      "run",
      "gesture-positive",
    ]);
  });

  it("nothing to move: no clips", () => {
    expect(madeClips(new THREE.Group(), false)).toBeNull();
  });
});
