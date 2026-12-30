"""Rounded stone blocks, slopes and steps (DECISIONS.md 46).

Kenney's Platformer Kit (CC0) has rounded grass and snow blocks but no stone.
Its models colour themselves from one palette image; this script:

1. Copies the palette twice and repaints the two swatches the grass block
   uses (green top, brown sides) as light stone and dark rock.
2. Writes new GLBs next to the game's other platformer models, pointing at
   those palettes:
     block-stone / block-rock   the rounded grass block
     slope-stone / slope-rock   the narrow large slope, squeezed to 1x1x1
     steps-rock / steps-grass / steps-snow
                                two low blocks, a half-deep one on top at the back
     arch-rock                  two narrow pillars and a thin top: a walk-through arch
   Slopes and steps rise towards +Z (south), as the catalogue's uphill "s".

Run from learning-games/:  python scripts/make_stone_blocks.py
Needs the raw kit in ../kenney_raw/kenney_platformer-kit and Pillow.
"""

import json
import struct
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT.parent / "kenney_raw" / "kenney_platformer-kit" / "Models" / "GLB format"
OUT = ROOT / "public" / "models" / "platformer"

# Palette swatches the grass block samples (x range, y range), and the stone
# colours they become (light end, dark end), sRGB.
TOP = (480, 512, 256, 384)
SIDE = (224, 256, 256, 384)
LOOKS = {
    "stone": {"top": ((214, 219, 226), (168, 175, 186)), "side": ((160, 166, 177), (112, 118, 131))},
    "rock": {"top": ((196, 188, 176), (156, 148, 138)), "side": ((150, 140, 130), (108, 100, 94))},
}


def palette(look: str) -> str:
    img = Image.open(SRC / "Textures" / "colormap.png").convert("RGBA")
    px = img.load()
    for part, (x0, x1, y0, y1) in (("top", TOP), ("side", SIDE)):
        light, dark = LOOKS[look][part]
        # Smooth: each row's average brightness (the swatch's own shading,
        # without its dithering noise, which stretched to visible stripes).
        rows = [sum(sum(px[x, y][:3]) for x in range(x0, x1)) / (x1 - x0) for y in range(y0, y1)]
        lo, hi = min(rows), max(rows)
        for y in range(y0, y1):
            t = (rows[y - y0] - lo) / max(1, hi - lo)
            c = tuple(round(d + (l - d) * t) for l, d in zip(light, dark)) + (255,)
            for x in range(x0, x1):
                px[x, y] = c
    name = f"colormap-{look}.png"
    (OUT / "Textures").mkdir(parents=True, exist_ok=True)
    img.save(OUT / "Textures" / name)
    return name


def read_glb(path: Path):
    b = path.read_bytes()
    jl = struct.unpack_from("<I", b, 12)[0]
    doc = json.loads(b[20 : 20 + jl])
    bl = struct.unpack_from("<I", b, 20 + jl)[0]
    return doc, b[28 + jl : 28 + jl + bl]


def write_glb(path: Path, doc, bin_: bytes):
    j = json.dumps(doc, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    bin_ += b"\0" * (-len(bin_) % 4)
    total = 12 + 8 + len(j) + 8 + len(bin_)
    out = struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(j), 0x4E4F534A) + j
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    path.write_bytes(out)


def make(name: str, parts, texture: str):
    """parts: (source model, translation, rotation quaternion, scale), merged into one GLB."""
    doc, bin_ = None, b""
    for src, t, r, s in parts:
        d, b = read_glb(SRC / f"{src}.glb")
        if doc is None:
            doc = d
            doc["nodes"], doc["scenes"][0]["nodes"] = [], []
            bin_ = b
            meshes_base = 0
        else:
            bin_ += b"\0" * (-len(bin_) % 4)
            views, accs, meshes_base = len(doc["bufferViews"]), len(doc["accessors"]), len(doc["meshes"])
            for v in d["bufferViews"]:
                v["byteOffset"] = v.get("byteOffset", 0) + len(bin_)
                doc["bufferViews"].append(v)
            for a in d["accessors"]:
                a["bufferView"] += views
                doc["accessors"].append(a)
            for m in d["meshes"]:
                for p in m["primitives"]:
                    p["attributes"] = {k: i + accs for k, i in p["attributes"].items()}
                    if "indices" in p:
                        p["indices"] += accs
                    p["material"] = 0  # same palette material
                doc["meshes"].append(m)
            bin_ += b
        node = {"mesh": meshes_base, "name": f"{name}-{len(doc['nodes'])}"}
        if t != (0, 0, 0):
            node["translation"] = list(t)
        if r != (0, 0, 0, 1):
            node["rotation"] = list(r)
        if s != (1, 1, 1):
            node["scale"] = list(s)
        doc["scenes"][0]["nodes"].append(len(doc["nodes"]))
        doc["nodes"].append(node)
    doc["buffers"] = [{"byteLength": len(bin_) + (-len(bin_) % 4)}]
    doc["images"] = [{"uri": f"Textures/{texture}", "name": texture[:-4]}]
    doc["scenes"][0]["name"] = name
    write_glb(OUT / f"{name}.glb", doc, bin_)
    print(f"{name}.glb")


I = ((0, 0, 0), (0, 0, 0, 1), (1, 1, 1))
TURN = (0, 1, 0, 0)  # half a turn about Y: the slope's high end from -Z to +Z
# The narrow slope is 0.77 high and 2 long: squeeze it into one cell.
SLOPE = ((0, 0, 0), TURN, (1, 1 / 0.77, 0.5))

if __name__ == "__main__":
    tex = {look: palette(look) for look in LOOKS}
    for look in LOOKS:
        make(f"block-{look}", [("block-grass", *I)], tex[look])
        make(f"slope-{look}", [("block-grass-large-slope-narrow", *SLOPE)], tex[look])
    # Steps: a full low block, and a low block half as deep on top at the back (+Z).
    steps = [
        ("block-grass-low", *I),
        ("block-grass-low", (0, 0.5, 0.27), (0, 0, 0, 1), (1, 1, 0.5)),
    ]
    make("steps-rock", steps, tex["rock"])
    # The same steps in grass: the game's own palette, whose grass green
    # matches the ground (scripts/recolour_platformer_grass.py).
    make("steps-grass", steps, "colormap.png")
    # And in snow: the kit's own low snow block, in its own palette.
    make(
        "steps-snow",
        [
            ("block-snow-low", *I),
            ("block-snow-low", (0, 0.5, 0.27), (0, 0, 0, 1), (1, 1, 0.5)),
        ],
        "colormap.png",
    )
    # Arch (the rock cave's replacement): two narrow pillars and a thin top
    # block, rounded like the rest. The opening runs north-south (the item's
    # "through"), 0.72 high and 0.44 wide; like the platformer door arch, the
    # whole cell counts as open ("clearance": 1).
    make(
        "arch-rock",
        [
            ("block-grass", (-0.36, 0, 0), (0, 0, 0, 1), (0.28, 0.72, 1)),
            ("block-grass", (0.36, 0, 0), (0, 0, 0, 1), (0.28, 0.72, 1)),
            ("block-grass-low", (0, 0.72, 0), (0, 0, 0, 1), (1, 0.56, 1)),
        ],
        tex["rock"],
    )
