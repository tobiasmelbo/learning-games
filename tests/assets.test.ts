import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { USED_CLIPS } from "../src/hub/animated";
// @ts-expect-error: plain JS build scripts
import { KEEP, readGlb, slimGlb } from "../scripts/slim-models.mjs";
// @ts-expect-error: plain JS build scripts
import { thumbHashes } from "../scripts/thumbs.mjs";

const ROOT = path.resolve(__dirname, "..");
const walk = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const models = walk(path.join(ROOT, "public/models")).filter((f) => f.endsWith(".glb"));
const rel = (f: string) => path.relative(ROOT, f).replace(/\\/g, "/");

interface Gltf {
  asset?: { generator?: string };
  accessors?: {
    bufferView?: number;
    byteOffset?: number;
    count: number;
    type: string;
    componentType: number;
  }[];
  bufferViews?: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  buffers?: { byteLength: number }[];
}
const COMPONENTS: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

describe("slim models (DESIGN.md §10.7)", () => {
  it("keep the clips the game can play, as animated.ts lists them", () => {
    expect([...KEEP].sort()).toEqual([...new Set(USED_CLIPS)].sort());
  });

  it("have nothing left to drop: run npm run slim-models when this fails", () => {
    const fat = models.filter((f) => slimGlb(fs.readFileSync(f)) !== null).map(rel);
    expect(fat).toEqual([]);
  });

  it("are whole: every accessor's data lies inside its buffer view and the buffer", () => {
    const broken: string[] = [];
    for (const f of models) {
      const { json, bin } = readGlb(fs.readFileSync(f)) as { json: Gltf; bin: Buffer };
      const views = json.bufferViews ?? [];
      for (const v of views)
        if ((v.byteOffset ?? 0) + v.byteLength > bin.length) broken.push(`${rel(f)}: view past the buffer`);
      for (const a of json.accessors ?? []) {
        if (a.bufferView === undefined) continue;
        const v = views[a.bufferView];
        if (!v) {
          broken.push(`${rel(f)}: no view ${a.bufferView}`);
          continue;
        }
        const size = COMPONENTS[a.type]! * BYTES[a.componentType]!;
        const end = (a.byteOffset ?? 0) + (a.count - 1) * (v.byteStride ?? size) + size;
        if (end > v.byteLength) broken.push(`${rel(f)}: accessor past its view`);
      }
      if ((json.buffers?.[0]?.byteLength ?? 0) > bin.length)
        broken.push(`${rel(f)}: buffer longer than its chunk`);
    }
    expect(broken).toEqual([]);
  });
});

describe("castle pieces made to fit (DECISIONS.md 124)", () => {
  // Copying the kit's file over one of these (the picker once did) undoes
  // the fit: run python scripts/make_castle.py when this fails.
  it("are the ones scripts/make_castle.py made", () => {
    const kit = [
      "wall",
      "wall-narrow-stairs",
      "tower-square-base",
      "tower-square-mid",
      "tower-square-mid-windows",
      "tower-square-mid-door",
      "tower-square-arch",
      "castle-gate",
      "bridge-straight",
    ].filter((n) => {
      const { json } = readGlb(fs.readFileSync(path.join(ROOT, `public/models/castle/${n}.glb`))) as {
        json: Gltf;
      };
      return json.asset?.generator !== "make_castle.py";
    });
    expect(kit).toEqual([]);
  });
});

describe("ready-made item pictures (DESIGN.md §9.2)", () => {
  const manifest = path.join(ROOT, "data/thumbs.json");
  const listed: Record<string, string> = fs.existsSync(manifest)
    ? (JSON.parse(fs.readFileSync(manifest, "utf8")) as { items: Record<string, string> }).items
    : {};

  it("are current: each was drawn from the item, model and code as they are now (npm run thumbs)", () => {
    const now = thumbHashes() as Record<string, string>;
    const stale = Object.keys(listed).filter((id) => now[id] !== listed[id]);
    expect(stale).toEqual([]);
  });

  it("each listed has its file", () => {
    const missing = Object.keys(listed).filter(
      (id) => !fs.existsSync(path.join(ROOT, "public/thumbs", `${id}.webp`)),
    );
    expect(missing).toEqual([]);
  });
});
