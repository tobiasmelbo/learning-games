"""Pieces Kenney's kits don't have (DECISIONS.md 95), made here.

- `factory/solar-panel.glb`: a solar panel on a post, tilted to the sky.
  Dark blue cells in a silver frame. Boxes (scripts/boxmodel.py).
- `mini-characters/wizard-blue.glb`, `wizard-purple.glb`: wizards made from
  the mini-characters scientist. His coat becomes a robe and his hair grey,
  and he gets a white beard and a pointed hat with a gold band and star. The
  hat and beard hang from his head bone, so they move with his head. The kit
  colours by a texture of vertical colour strips: the coat's and hair's
  vertices are moved to two strips this character doesn't use, painted in
  the wizard's own copy of the texture (`Textures/wizard-*.png`).
- `mini-characters/griblo.glb`: Griblo the goblin wizard (from the author's
  game Griblo's Greed). The purple wizard, 80% as tall, with green skin and
  head (bald under the hat), a big nose, pointed ears and no beard.

Run from learning-games/:  python scripts/make_extras.py   then: npm run slim-models
"""

import math
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from boxmodel import Builder, read_glb  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "public" / "models"


def rgba(hex_: int, a=1.0):
    """sRGB hex to the linear colour glTF wants."""
    c = [((hex_ >> s) & 255) / 255 for s in (16, 8, 0)]
    return [round(v**2.2, 4) for v in c] + [a]


# --- the solar panel -------------------------------------------------------


def solar_panel():
    b = Builder(name="solar-panel")
    metal = b.material("metal", rgba(0xB8C2CC), metal=0.5, rough=0.4)
    dark = b.material("metalDark", rgba(0x4A5260), metal=0.4)
    cell = b.material("cell", rgba(0x1E3F8F), metal=0.3, rough=0.25)
    line = b.material("cellLine", rgba(0x8FB4E8), rough=0.3)
    # Post and foot.
    stand = b.node(
        "stand",
        [
            (dark, -0.2, 0.2, 0.0, 0.05, -0.2, 0.2),
            (metal, -0.045, 0.045, 0.05, 0.5, -0.045, 0.045),
        ],
    )
    # The panel, about its middle: 0.9 wide, 0.66 deep, in a frame; 4 x 3
    # cells with light lines between. Tilted back 30 degrees on the post.
    w, d, t = 0.45, 0.33, 0.03
    parts = [(metal, -w, w, -t, 0.0, -d, d)]
    cw, cd = (2 * w - 0.06) / 4, (2 * d - 0.06) / 3
    for i in range(4):
        for j in range(3):
            x0 = -w + 0.03 + i * cw
            z0 = -d + 0.03 + j * cd
            parts.append((cell, x0 + 0.008, x0 + cw - 0.008, 0.0, 0.012, z0 + 0.008, z0 + cd - 0.008))
    parts.append((line, -w + 0.03, w - 0.03, 0.0, 0.006, -d + 0.03, d - 0.03))
    a = math.radians(30) / 2
    # Tilted toward its front (+z), the way it's usually looked at.
    panel = b.node("panel", parts, translation=[0, 0.55, 0], rotation=[math.sin(a), 0, 0, math.cos(a)])
    b.write(MODELS / "factory" / "solar-panel.glb", [stand, panel])


# --- the wizards -----------------------------------------------------------

BASE = MODELS / "mini-characters" / "character-male-e.glb"
STRIP = 32  # texture strip width, pixels (of 512)
COAT, SHIRT, HAIR = 15, 1, 3  # the strips the scientist's coat, shirt and hair use
ROBE_TO, SHIRT_TO, HAIR_TO = 9, 13, 11  # strips he doesn't use: painted robe, lighter robe, grey
SKIN = [(3, 0x6FAE3C), (5, 0x5A9030)]  # the head's skin and hair strips, goblin greens
GOBLIN = 0x6FAE3C  # Griblo's green
# The head bone sits at y 0.343 (torso 0.176 + head 0.167); its top is 0.676.


def wizard(name: str, robe: int, out_png: str, goblin: bool = False):
    doc, bin_ = read_glb(BASE)
    for img in doc["images"]:
        img["uri"] = f"Textures/{out_png}"
    meshes = {m["name"]: m for m in doc["meshes"]}

    def shift(mesh: str, frm: int, to: int, top_half: bool | None):
        acc = doc["accessors"][meshes[mesh]["primitives"][0]["attributes"]["TEXCOORD_0"]]
        view = doc["bufferViews"][acc["bufferView"]]
        stride = view.get("byteStride", 8)
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        n = 0
        for k in range(acc["count"]):
            o = start + k * stride
            u, v = struct.unpack_from("<2f", bin_, o)
            if int((u % 1) * 512) // STRIP != frm:
                continue
            if top_half is not None and ((v % 1) < 0.5) != top_half:
                continue
            struct.pack_into("<f", bin_, o, u + (to - frm) * STRIP / 512)
            n += 1
        return n

    moved = (
        shift("body-mesh", COAT, ROBE_TO, None)
        + shift("body-mesh", SHIRT, SHIRT_TO, None)
        + shift("head-mesh", HAIR, HAIR_TO, True)
    )
    assert moved > 0

    # The texture: the kit's, with the two strips painted.
    tex = Image.open(MODELS / "mini-characters" / "Textures" / "colormap.png").convert("RGBA")
    px = np.array(tex).astype(float)

    def paint(frm: int, to: int, colour: int):
        src = px[:, frm * STRIP : (frm + 1) * STRIP, :3]
        lum = src.mean(axis=2, keepdims=True) / 255
        lum = lum / max(lum.max(), 1e-6)
        target = np.array([(colour >> s) & 255 for s in (16, 8, 0)], dtype=float)
        # Lighter at the light end, as the white coat strip shades.
        px[:, to * STRIP : (to + 1) * STRIP, :3] = np.clip(target * (0.55 + 0.6 * lum), 0, 255)

    paint(COAT, ROBE_TO, robe)
    lighter = sum(min(255, ((robe >> s) & 255) + 60) << s for s in (16, 8, 0))
    paint(SHIRT, SHIRT_TO, lighter)
    paint(HAIR, HAIR_TO, 0xD8D8DE)
    if goblin:
        # Skin and hair: the head's strips, rows 0.5–0.75 (the body uses
        # other rows of them), in this model's own texture. Hair a darker green.
        rows = slice(int(0.5 * 512), int(0.75 * 512))
        for strip, colour in SKIN:
            src = px[rows, strip * STRIP : (strip + 1) * STRIP, :3]
            lum = src.mean(axis=2, keepdims=True) / 255
            lum = lum / max(lum.max(), 1e-6)
            target = np.array([(colour >> s) & 255 for s in (16, 8, 0)], dtype=float)
            px[rows, strip * STRIP : (strip + 1) * STRIP, :3] = np.clip(target * (0.5 + 0.6 * lum), 0, 255)
    Image.fromarray(px.astype(np.uint8)).save(MODELS / "mini-characters" / "Textures" / out_png)

    # Hat and beard on the head bone (node "head"), in its frame.
    head = next(i for i, n in enumerate(doc["nodes"]) if n.get("name") == "head")
    b = Builder(doc, bin_)
    r = b.material(f"{name}-robe", rgba(robe))
    gold = b.material("gold", rgba(0xF2C230), metal=0.3, rough=0.4)
    white = b.material("beard", rgba(0xF4F4F4))
    top = 0.31  # just below the top of the head
    tiers = [(0.19, 0.0, 0.10, 0.0), (0.15, 0.10, 0.20, -0.02), (0.11, 0.20, 0.29, -0.05), (0.07, 0.29, 0.37, -0.09), (0.04, 0.37, 0.44, -0.14)]
    hat = [(r, -0.29, 0.29, top, top + 0.04, -0.29, 0.29)]
    for half, y0, y1, dz in tiers:
        hat.append((r, -half, half, top + 0.04 + y0, top + 0.04 + y1, -half + dz, half + dz))
    hat.append((gold, -0.195, 0.195, top + 0.04, top + 0.08, -0.195, 0.195))
    hat.append((gold, -0.035, 0.035, top + 0.16, top + 0.22, 0.12, 0.145))
    beard = [
        (white, -0.12, 0.12, -0.08, 0.06, 0.15, 0.21),
        (white, -0.07, 0.07, -0.15, -0.08, 0.15, 0.2),
    ]
    hat_node = b.node("wizard-hat", hat)
    if goblin:
        skin = b.material("goblin-skin", rgba(GOBLIN))
        dark = b.material("goblin-ear", rgba(0x4F7A2A))
        face = [
            # A big nose: a bridge and a round tip, hanging a little.
            (skin, -0.035, 0.035, 0.1, 0.17, 0.14, 0.22),
            (skin, -0.055, 0.055, 0.05, 0.12, 0.16, 0.27),
            # Pointed ears, out to the sides and a little up.
            (skin, 0.2, 0.28, 0.1, 0.2, -0.04, 0.04),
            (skin, 0.27, 0.35, 0.14, 0.22, -0.03, 0.02),
            (dark, 0.34, 0.4, 0.18, 0.24, -0.02, 0.01),
            (skin, -0.28, -0.2, 0.1, 0.2, -0.04, 0.04),
            (skin, -0.35, -0.27, 0.14, 0.22, -0.03, 0.02),
            (dark, -0.4, -0.34, 0.18, 0.24, -0.02, 0.01),
        ]
        extra = b.node("goblin-face", face)
        doc["nodes"][0]["scale"] = [0.8, 0.8, 0.8]
    else:
        extra = b.node("wizard-beard", beard)
    doc["nodes"][head].setdefault("children", []).extend([hat_node, extra])
    doc["scenes"][0]["name"] = name
    doc["nodes"][0]["name"] = name
    b.write(MODELS / "mini-characters" / f"{name}.glb")


if __name__ == "__main__":
    solar_panel()
    wizard("wizard-blue", 0x2F5FD0, "wizard-blue.png")
    wizard("wizard-purple", 0x7A3FC8, "wizard-purple.png")
    wizard("griblo", 0x7A3FC8, "griblo.png", goblin=True)
