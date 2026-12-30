"""The banner on a stand (DECISIONS.md 83).

Kenney's Mini Dungeon banner (CC0) hangs on a wall: standing alone it floated.
This writes `banner-stand.glb` next to it: the banner, unchanged, hanging from
a crossbar between two posts with small feet, in dark wood. The posts are new
geometry (boxes) with a plain material of their own.

Run from learning-games/:  python scripts/make_banner_stand.py
"""

import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / "public" / "models" / "mini-dungeon"

# The banner spans x -0.3..0.3, y 0.23..0.875, z -0.525..-0.425.
Z = -0.475
POST = 0.035  # half thickness
BOXES = [
    # (x0, x1, y0, y1, z0, z1)
    (-0.38, -0.38 + 2 * POST, 0, 0.95, Z - POST, Z + POST),  # left post
    (0.38 - 2 * POST, 0.38, 0, 0.95, Z - POST, Z + POST),  # right post
    (-0.38, 0.38, 0.875, 0.875 + 2 * POST, Z - POST, Z + POST),  # crossbar
    (-0.40, -0.40 + 0.11, 0, 0.04, Z - 0.13, Z + 0.13),  # left foot
    (0.40 - 0.11, 0.40, 0, 0.04, Z - 0.13, Z + 0.13),  # right foot
]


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


def box_mesh(boxes):
    """Flat-shaded boxes: positions, normals, indices."""
    pos, nor, idx = [], [], []
    for x0, x1, y0, y1, z0, z1 in boxes:
        faces = [
            ((1, 0, 0), [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)]),
            ((-1, 0, 0), [(x0, y0, z1), (x0, y1, z1), (x0, y1, z0), (x0, y0, z0)]),
            ((0, 1, 0), [(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)]),
            ((0, -1, 0), [(x0, y0, z1), (x0, y0, z0), (x1, y0, z0), (x1, y0, z1)]),
            ((0, 0, 1), [(x1, y0, z1), (x1, y1, z1), (x0, y1, z1), (x0, y0, z1)]),
            ((0, 0, -1), [(x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0)]),
        ]
        for n, quad in faces:
            base = len(pos)
            pos += quad
            nor += [n] * 4
            idx += [base, base + 1, base + 2, base, base + 2, base + 3]
    return pos, nor, idx


def main():
    doc, bin_ = read_glb(DIR / "banner.glb")
    pos, nor, idx = box_mesh(BOXES)
    bin_ = bytearray(bin_)
    bin_ += b"\0" * (-len(bin_) % 4)

    def view(data: bytes, target: int) -> int:
        off = len(bin_)
        bin_.extend(data)
        bin_.extend(b"\0" * (-len(bin_) % 4))
        doc["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(doc["bufferViews"]) - 1

    def accessor(v: int, ctype: int, count: int, typ: str, **extra) -> int:
        doc["accessors"].append({"bufferView": v, "componentType": ctype, "count": count, "type": typ, **extra})
        return len(doc["accessors"]) - 1

    flat = lambda vs: b"".join(struct.pack("<3f", *v) for v in vs)
    p = accessor(
        view(flat(pos), 34962),
        5126,
        len(pos),
        "VEC3",
        min=[min(v[i] for v in pos) for i in range(3)],
        max=[max(v[i] for v in pos) for i in range(3)],
    )
    n = accessor(view(flat(nor), 34962), 5126, len(nor), "VEC3")
    i = accessor(view(struct.pack(f"<{len(idx)}H", *idx), 34963), 5123, len(idx), "SCALAR")
    doc["materials"].append(
        {
            "name": "standWood",
            "pbrMetallicRoughness": {"baseColorFactor": [0.32, 0.2, 0.12, 1], "metallicFactor": 0, "roughnessFactor": 0.85},
        }
    )
    doc["meshes"].append(
        {"name": "stand", "primitives": [{"attributes": {"POSITION": p, "NORMAL": n}, "indices": i, "material": len(doc["materials"]) - 1}]}
    )
    doc["nodes"].append({"name": "stand", "mesh": len(doc["meshes"]) - 1})
    doc["scenes"][doc.get("scene", 0)]["nodes"].append(len(doc["nodes"]) - 1)
    doc["buffers"] = [{"byteLength": len(bin_)}]
    # The banner's texture is next to it already (Textures/colormap.png).
    write_glb(DIR / "banner-stand.glb", doc, bytes(bin_))
    print("banner-stand.glb")


if __name__ == "__main__":
    main()
