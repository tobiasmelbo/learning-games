"""Models built from boxes, written as glTF binaries (scripts/make_extras.py).

A Builder collects named nodes, each a set of boxes in flat colours, and
writes them as one .glb, or adds them to an existing model (a hat on a
figure's head bone). The same blocky look as the Kenney kits.
"""

import json
import struct
from pathlib import Path

ARRAY, ELEMENTS = 34962, 34963
FLOAT, USHORT = 5126, 5123


def read_glb(path: Path):
    b = path.read_bytes()
    jl = struct.unpack_from("<I", b, 12)[0]
    doc = json.loads(b[20 : 20 + jl])
    bl = struct.unpack_from("<I", b, 20 + jl)[0]
    return doc, bytearray(b[28 + jl : 28 + jl + bl])


def write_glb(path: Path, doc, bin_: bytes):
    bin_ = bytes(bin_)
    doc["buffers"] = [{"byteLength": len(bin_)}]
    j = json.dumps(doc, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    bin_ += b"\0" * (-len(bin_) % 4)
    total = 12 + 8 + len(j) + 8 + len(bin_)
    out = struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(j), 0x4E4F534A) + j
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(out)
    print(path)


def box_faces(x0, x1, y0, y1, z0, z1):
    return [
        ((1, 0, 0), [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)]),
        ((-1, 0, 0), [(x0, y0, z1), (x0, y1, z1), (x0, y1, z0), (x0, y0, z0)]),
        ((0, 1, 0), [(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)]),
        ((0, -1, 0), [(x0, y0, z1), (x0, y0, z0), (x1, y0, z0), (x1, y0, z1)]),
        ((0, 0, 1), [(x1, y0, z1), (x1, y1, z1), (x0, y1, z1), (x0, y0, z1)]),
        ((0, 0, -1), [(x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0)]),
    ]


class Builder:
    """Adds box nodes to `doc` (a new one, or a loaded model's) and its binary."""

    def __init__(self, doc=None, bin_: bytearray | None = None, name="model"):
        self.doc = doc or {
            "asset": {"version": "2.0", "generator": "boxmodel.py"},
            "scene": 0,
            "scenes": [{"name": name, "nodes": []}],
            "nodes": [],
            "meshes": [],
            "materials": [],
            "accessors": [],
            "bufferViews": [],
        }
        for k in ("nodes", "meshes", "materials", "accessors", "bufferViews"):
            self.doc.setdefault(k, [])
        self.bin = bin_ if bin_ is not None else bytearray()
        self.mats: dict[str, int] = {}

    def material(self, name, rgba, emissive=False, metal=0.0, rough=0.75):
        if name not in self.mats:
            m = {
                "name": name,
                "pbrMetallicRoughness": {"baseColorFactor": rgba, "metallicFactor": metal, "roughnessFactor": rough},
            }
            if emissive:
                m["emissiveFactor"] = rgba[:3]
            self.doc["materials"].append(m)
            self.mats[name] = len(self.doc["materials"]) - 1
        return self.mats[name]

    def _view(self, data: bytes, target: int) -> int:
        self.bin.extend(b"\0" * (-len(self.bin) % 4))
        off = len(self.bin)
        self.bin.extend(data)
        self.doc["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(self.doc["bufferViews"]) - 1

    def _accessor(self, view, ctype, count, typ, **extra) -> int:
        self.doc["accessors"].append({"bufferView": view, "componentType": ctype, "count": count, "type": typ, **extra})
        return len(self.doc["accessors"]) - 1

    def _primitive(self, boxes, mat: int):
        pos, nor, idx = [], [], []
        for b in boxes:
            for n, quad in box_faces(*b):
                base = len(pos)
                pos += quad
                nor += [n] * 4
                idx += [base, base + 1, base + 2, base, base + 2, base + 3]
        flat = lambda vs: b"".join(struct.pack("<3f", *v) for v in vs)
        p = self._accessor(
            self._view(flat(pos), ARRAY),
            FLOAT,
            len(pos),
            "VEC3",
            min=[min(v[i] for v in pos) for i in range(3)],
            max=[max(v[i] for v in pos) for i in range(3)],
        )
        n = self._accessor(self._view(flat(nor), ARRAY), FLOAT, len(nor), "VEC3")
        i = self._accessor(self._view(struct.pack(f"<{len(idx)}H", *idx), ELEMENTS), USHORT, len(idx), "SCALAR")
        return {"attributes": {"POSITION": p, "NORMAL": n}, "indices": i, "material": mat}

    def node(self, name, parts, translation=None, rotation=None) -> int:
        """parts: (material index, x0, x1, y0, y1, z0, z1) boxes. Returns the node's index (not in a scene yet)."""
        by_mat: dict[int, list] = {}
        for mat, *b in parts:
            by_mat.setdefault(mat, []).append(b)
        self.doc["meshes"].append({"name": name, "primitives": [self._primitive(bs, m) for m, bs in by_mat.items()]})
        n = {"name": name, "mesh": len(self.doc["meshes"]) - 1}
        if translation:
            n["translation"] = translation
        if rotation:
            n["rotation"] = rotation
        self.doc["nodes"].append(n)
        return len(self.doc["nodes"]) - 1

    def group(self, name, children, translation=None, rotation=None) -> int:
        n = {"name": name, "children": children}
        if translation:
            n["translation"] = translation
        if rotation:
            n["rotation"] = rotation
        self.doc["nodes"].append(n)
        return len(self.doc["nodes"]) - 1

    def write(self, path: Path, roots: list[int] | None = None):
        if roots is not None:
            self.doc["scenes"][self.doc.get("scene", 0)]["nodes"] = roots
        write_glb(path, self.doc, self.bin)
