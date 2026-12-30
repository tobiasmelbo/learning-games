"""Castle pieces the kit doesn't have as one model (DECISIONS.md 87).

- `castle-gate.glb`: the kit's stone bridge (its arch lines up with the
  castle wall once both are squeezed to one level) with the kit's wooden gate
  door in the middle of the arch, stretched to fill it. The door hangs from a
  node named "door" at its hinge, which the game swings open when someone
  comes through (src/hub/props.ts). Kenney's own doorway was too low for the
  game's figures once squeezed to one level (0.47).
- `wall-torch.glb`: a torch for the face of a wall, new geometry (boxes): an
  iron plate and bracket, a wooden handle, and a flame (a node named "flame",
  which flickers in the game). Its back is at z = 0, the wall's face; it
  reaches toward +z.

- The tower's middle pieces and arch are 0.93 wide in the kit, the tower
  base and tops 1.00: stacked, each middle sat in a step. Their copies here
  are widened to 1.00 (a scale on the root node), so a tower is straight.

Fitting the pieces together (DECISIONS.md 124). Our walls are the kit's
squeezed from 1.31 to one level, so their brown foot ends at 0.34, not the
kit's 0.45; these are made to match:
- `wall.glb`: turned a quarter, so a wall at the first turn runs east-west
  like the gate and the bridge, its light faces (with the bricks) north and
  south, toward the camera.
- `tower-square-base.glb` (Tårnfot): the wall's brown foot (0.34) with a
  tower middle above it, corner pillars and all, so the tower's walls and
  windows go on up from it, and its foot meets the wall's.
- `castle-gate.glb`: the bridge's arch, as thick as a wall, with the wall's
  light faces, brown foot and battlements, and the wooden door.
- `wall-narrow-stairs.glb` (Murtrapp): steps up east to the wall's walkway,
  as wide as the wall, in its colours (the kit's narrow-wall stairs were
  thinner than our walls and climbed along their own little wall).
- `bridge-straight.glb` (Steinbro): the same arch with the bridge's own deck
  and railing on top, its walkway about at the wall's.
- `tower-square-arch.glb`: widened, with the brown foot at its four corners.

Every model written here says so in its `asset.generator`, and the picker
(scripts/picker/server.mjs) doesn't copy the kit's file over it.

Run from learning-games/:  python scripts/make_castle.py
"""

import json
import math
import struct
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
RAW = next(
    p
    for p in [ROOT / "kenney_raw", ROOT.parent / "kenney_raw"]
    if p.exists()
) / "kenney_castle-kit" / "Models" / "GLB format"
OUT = ROOT / "public" / "models" / "castle"


def read_glb(path: Path):
    b = path.read_bytes()
    jl = struct.unpack_from("<I", b, 12)[0]
    doc = json.loads(b[20 : 20 + jl])
    bl = struct.unpack_from("<I", b, 20 + jl)[0]
    return doc, bytearray(b[28 + jl : 28 + jl + bl])


def write_glb(path: Path, doc, bin_: bytes):
    doc["asset"] = {**doc.get("asset", {}), "generator": "make_castle.py"}
    bin_ = bytes(bin_)
    doc["buffers"] = [{"byteLength": len(bin_)}]
    j = json.dumps(doc, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    bin_ += b"\0" * (-len(bin_) % 4)
    total = 12 + 8 + len(j) + 8 + len(bin_)
    out = struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(j), 0x4E4F534A) + j
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    path.write_bytes(out)
    print(path.relative_to(ROOT))


def append_mesh(doc, bin_: bytearray, other, other_bin: bytes, mesh: int) -> int:
    """Copies mesh `mesh` of `other` (with its accessors and data) into `doc`. Returns its index."""
    bin_ += b"\0" * (-len(bin_) % 4)
    view_map, acc_map = {}, {}

    def view(i):
        if i not in view_map:
            v = dict(other["bufferViews"][i])
            data = other_bin[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]]
            v["byteOffset"] = len(bin_)
            bin_.extend(data)
            bin_.extend(b"\0" * (-len(bin_) % 4))
            doc["bufferViews"].append(v)
            view_map[i] = len(doc["bufferViews"]) - 1
        return view_map[i]

    def acc(i):
        if i not in acc_map:
            a = dict(other["accessors"][i])
            a["bufferView"] = view(a["bufferView"])
            doc["accessors"].append(a)
            acc_map[i] = len(doc["accessors"]) - 1
        return acc_map[i]

    m = json.loads(json.dumps(other["meshes"][mesh]))
    for p in m["primitives"]:
        p["attributes"] = {k: acc(v) for k, v in p["attributes"].items()}
        if "indices" in p:
            p["indices"] = acc(p["indices"])
        p["material"] = 0  # both use the kit's one "colormap" material
    doc["meshes"].append(m)
    return len(doc["meshes"]) - 1


# --- triangle soups: kit pieces taken apart and put together again ---------

# Our walls are the kit's squeezed to one level (DECISIONS.md 87).
SQUEEZE = 1 / 1.31
# The kit's brown foot ends at 0.45 (two bands: 0–0.28, 0.28–0.45), on the
# wall and the tower base alike; squeezed, at these heights.
FOOT = 0.45 * SQUEEZE
FOOT_LOW = 0.28 * SQUEEZE


def accessor_array(doc, bin_, i):
    a = doc["accessors"][i]
    v = doc["bufferViews"][a["bufferView"]]
    ctype = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a["componentType"]]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
    size = np.dtype(ctype).itemsize * n
    stride = v.get("byteStride", size)
    start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    raw = np.frombuffer(bytes(bin_), np.uint8, count=stride * (a["count"] - 1) + size, offset=start)
    rows = np.lib.stride_tricks.as_strided(raw, (a["count"], size), (stride, 1))
    return np.frombuffer(rows.copy().tobytes(), ctype).reshape(a["count"], n).astype(
        np.float64 if ctype is np.float32 else np.int64
    )


class Soup:
    """Triangles, unindexed: positions, normals and texture places, (t, 3, 3/3/2)."""

    def __init__(self, pos, nor, uv):
        self.pos, self.nor, self.uv = pos, nor, uv

    @staticmethod
    def of(name: str) -> "Soup":
        """The kit model's triangles (its root nodes' translations applied)."""
        doc, bin_ = read_glb(RAW / name)
        parts = []
        for i in doc["scenes"][0]["nodes"]:
            n = doc["nodes"][i]
            if "mesh" not in n:
                continue
            t = np.array(n.get("translation", [0, 0, 0]))
            for p in doc["meshes"][n["mesh"]]["primitives"]:
                at = p["attributes"]
                pos = accessor_array(doc, bin_, at["POSITION"]) + t
                nor = accessor_array(doc, bin_, at["NORMAL"])
                uv = accessor_array(doc, bin_, at["TEXCOORD_0"])
                idx = accessor_array(doc, bin_, p["indices"]).reshape(-1, 3)
                parts.append(Soup(pos[idx], nor[idx], uv[idx]))
        return Soup.join(parts)

    @staticmethod
    def join(parts) -> "Soup":
        return Soup(*(np.concatenate([getattr(p, k) for p in parts]) for k in ("pos", "nor", "uv")))

    def where(self, keep) -> "Soup":
        return Soup(self.pos[keep], self.nor[keep], self.uv[keep])

    def scaled(self, sx, sy, sz, lift=0.0) -> "Soup":
        s = np.array([sx, sy, sz])
        nor = self.nor / s
        nor /= np.linalg.norm(nor, axis=-1, keepdims=True)
        return Soup(self.pos * s + [0, lift, 0], nor, self.uv)

    def turned(self) -> "Soup":
        """A quarter turn about y: +x goes to -z (as a node's rotation of 90°)."""
        def q(a):
            return np.stack([a[..., 2], a[..., 1], -a[..., 0]], axis=-1)
        return Soup(q(self.pos), q(self.nor), self.uv)


def colour_uv(name: str, y0: float, y1: float, normal) -> list:
    """The texture place of the kit model's face that has this normal and spans y0..y1 (the kit's heights)."""
    s = Soup.of(name)
    for k in range(len(s.pos)):
        ys = s.pos[k][:, 1]
        if abs(ys.min() - y0) < 1e-3 and abs(ys.max() - y1) < 1e-3 and np.allclose(s.nor[k][0], normal, atol=0.05):
            return list(s.uv[k].mean(0))
    raise ValueError(f"{name}: no face {normal} over {y0}..{y1}")


def hexa(corners, uv) -> Soup:
    """A six-sided block from its 8 corners (bottom 4 then top 4, each going round), in one colour."""
    b, t = corners[:4], corners[4:]
    quads = [b[::-1], t]
    for i in range(4):
        j = (i + 1) % 4
        quads.append([b[i], b[j], t[j], t[i]])
    pos, nor = [], []
    for q in quads:
        q = np.array(q, float)
        n = np.cross(q[1] - q[0], q[2] - q[0])
        if np.linalg.norm(n) < 1e-9:
            n = np.cross(q[2] - q[0], q[3] - q[0])
        n /= np.linalg.norm(n)
        for tri in ((0, 1, 2), (0, 2, 3)):
            pos.append(q[list(tri)])
            nor.append([n] * 3)
    pos = np.array(pos)
    # Faces outward: the block's middle is behind each one.
    mid = np.array(corners, float).mean(0)
    nor = np.array(nor)
    for k in range(len(pos)):
        if np.dot(nor[k][0], pos[k].mean(0) - mid) < 0:
            pos[k] = pos[k][::-1]
            nor[k] = -nor[k]
    return Soup(pos, nor, np.tile(np.array(uv, float), (len(pos), 3, 1)))


def box(x0, x1, y0, y1, z0, z1, uv, inset_top=0.0) -> Soup:
    """A block; `inset_top` slopes its sides in by that much toward the top (the wall's foot)."""
    i = inset_top
    return hexa(
        [
            (x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1),
            (x0 + i, y1, z0 + i), (x1 - i, y1, z0 + i), (x1 - i, y1, z1 - i), (x0 + i, y1, z1 - i),
        ],
        uv,
    )


def foot(x0, x1, z0, z1, slope_x=True, slope_z=True) -> Soup:
    """The wall's brown foot over that ground (its two bands), the upper band sloping in 0.035."""
    low = colour_uv("wall.glb", 0, 0.28, (0, 0, 1))
    high = colour_uv("wall.glb", 0.28, 0.45, (0, 0, 1))
    i = 0.035
    ix, iz = (i if slope_x else 0), (i if slope_z else 0)
    top = [
        (x0 + ix, FOOT, z0 + iz), (x1 - ix, FOOT, z0 + iz), (x1 - ix, FOOT, z1 - iz), (x0 + ix, FOOT, z1 - iz)
    ]
    return Soup.join(
        [
            box(x0, x1, 0, FOOT_LOW, z0, z1, low),
            hexa([(x0, FOOT_LOW, z0), (x1, FOOT_LOW, z0), (x1, FOOT_LOW, z1), (x0, FOOT_LOW, z1)] + top, high),
        ]
    )


def add_mesh(doc, bin_: bytearray, soup: Soup, name: str) -> int:
    """Adds the triangles as a mesh of the colormap material. Returns its index."""
    pos = soup.pos.reshape(-1, 3).astype(np.float32)
    nor = soup.nor.reshape(-1, 3).astype(np.float32)
    uv = soup.uv.reshape(-1, 2).astype(np.float32)
    attrs = {}
    for key, arr, typ in (("POSITION", pos, "VEC3"), ("NORMAL", nor, "VEC3"), ("TEXCOORD_0", uv, "VEC2")):
        bin_.extend(b"\0" * (-len(bin_) % 4))
        off = len(bin_)
        bin_.extend(arr.tobytes())
        doc["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": arr.nbytes, "target": 34962})
        acc = {"bufferView": len(doc["bufferViews"]) - 1, "componentType": 5126, "count": len(arr), "type": typ}
        if key == "POSITION":
            acc["min"] = [float(v) for v in arr.min(0)]
            acc["max"] = [float(v) for v in arr.max(0)]
        doc["accessors"].append(acc)
        attrs[key] = len(doc["accessors"]) - 1
    doc["meshes"].append({"name": name, "primitives": [{"attributes": attrs, "material": 0}]})
    return len(doc["meshes"]) - 1


def soup_glb(name: str, soup: Soup, scene_name: str):
    """A model of one mesh from triangles, with the kit's colormap material."""
    src, _ = read_glb(RAW / "wall.glb")
    doc = {
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"name": scene_name, "nodes": [0]}],
        "nodes": [{"name": scene_name, "mesh": 0}],
        "meshes": [],
        "accessors": [],
        "bufferViews": [],
        **{k: src[k] for k in ("materials", "textures", "images", "samplers", "extensionsUsed") if k in src},
    }
    bin_ = bytearray()
    add_mesh(doc, bin_, soup, scene_name)
    return doc, bin_


def widen_soup(s: Soup, w=1.0) -> Soup:
    """Scaled across to `w` wide (the kit's tower middles are 0.93)."""
    lo, hi = s.pos.reshape(-1, 3).min(0), s.pos.reshape(-1, 3).max(0)
    k = w / max(hi[0] - lo[0], hi[2] - lo[2])
    return s.scaled(k, 1, k)


# --- the wall, turned -------------------------------------------------------


def wall():
    doc, bin_ = read_glb(RAW / "wall.glb")
    q = math.sqrt(0.5)
    for i in doc["scenes"][0]["nodes"]:
        doc["nodes"][i]["rotation"] = [0, q, 0, q]
    write_glb(OUT / "wall.glb", doc, bin_)


# --- the stairs: the wall's own shape, stepping up to its walkway ----------

STEPS = 8
WALKWAY = 1.22 * SQUEEZE  # the wall's walkway, between its battlements


def stairs():
    """Up east (+x) from the ground to the wall's walkway, as wide as the wall:
    its foot, its light faces north and south, the walkway's colour on each
    tread (catalog: uphill e, no `fill`)."""
    wall = Soup.of("wall.glb")
    light = {
        1: colour_uv("wall.glb", 0.45, 1.01, (1, 0, 0)),
        -1: colour_uv("wall.glb", 0.45, 1.01, (-1, 0, 0)),
    }
    low = colour_uv("wall.glb", 0, 0.28, (0, 0, 1))
    band = colour_uv("wall.glb", 0.28, 0.45, (0, 0, 1))
    # The walkway's colour: the wall's top faces at 1.22.
    top = wall.where((abs(wall.pos[..., 1] - 1.22) < 1e-3).all(1) & (wall.nor[..., 1] > 0.9).all(1))
    tread_uv = list(top.uv[0].mean(0))
    parts = []
    w = 1 / STEPS
    for k in range(STEPS):
        x0, x1 = -0.5 + k * w, -0.5 + (k + 1) * w
        h = WALKWAY * (k + 1) / STEPS - 0.02
        if h <= FOOT:
            # Low steps: all foot, the full width.
            parts.append(box(x0, x1, 0, min(h, FOOT_LOW), -0.5, 0.5, low))
            if h > FOOT_LOW:
                parts.append(box(x0, x1, FOOT_LOW, h, -0.5, 0.5, band))
        else:
            parts.append(foot(x0, x1, -0.5, 0.5, slope_x=False))
            body = box(x0, x1, FOOT, h, -0.465, 0.465, light[1])
            # Each face its side's shade, as the wall's are.
            for t in range(len(body.uv)):
                if body.nor[t][0][2] < -0.9:
                    body.uv[t] = light[-1]
            parts.append(body)
        # The tread, the walkway's colour, its nose a little over the step below.
        parts.append(box(max(-0.5, x0 - 0.012), x1, h, h + 0.02, -0.5 if h <= FOOT else -0.465, 0.5 if h <= FOOT else 0.465, tread_uv))
    write_glb(OUT / "wall-narrow-stairs.glb", *soup_glb("wall-narrow-stairs", Soup.join(parts), "castle-stairs"))


# --- the tower base: the wall's foot, a tower middle above it ---------------


def tower_base():
    mid = widen_soup(Soup.of("tower-square-mid.glb"))
    # Down to the foot's top: the middle's bottom face is inside the foot.
    top = mid.pos.reshape(-1, 3)[:, 1].max()
    body = mid.scaled(1, (top - FOOT) / top, 1, lift=FOOT)
    soup = Soup.join([foot(-0.5, 0.5, -0.5, 0.5, slope_x=False, slope_z=False), body])
    write_glb(OUT / "tower-square-base.glb", *soup_glb("tower-square-base", soup, "tower-square-base"))


# --- the tower arch: widened, the foot at its corners -----------------------


def tower_arch():
    arch = widen_soup(Soup.of("tower-square-arch.glb"))
    # The arches are 0.51 wide in the kit (±0.255), widened ±0.274: the
    # corners from there out stand on a foot each.
    e = 0.255 / 0.93 + 0.005
    feet = [
        foot(x0, x1, z0, z1, slope_x=False, slope_z=False)
        for x0, x1 in ((-0.5, -e), (e, 0.5))
        for z0, z1 in ((-0.5, -e), (e, 0.5))
    ]
    soup = Soup.join([arch, *feet])
    write_glb(OUT / "tower-square-arch.glb", *soup_glb("tower-square-arch", soup, "tower-square-arch"))


# --- the castle gate ----------------------------------------------------------

DECK = 0.79  # the bridge's arch top in the kit: above it, its deck and railing
WALL_TOP = 1.01  # the wall's body top in the kit: above it, its battlements


def arch(deck: bool):
    """The bridge's arch in the wall's colours and thickness: up to its deck
    (the gate, battlements go on top), or with its deck and railing squeezed
    in above, their walkway about at the wall's (the stone bridge)."""
    bridge = Soup.of("bridge-straight.glb")
    body_top = WALL_TOP * SQUEEZE
    # As wide as a cell, as thick as the wall's body (the bridge's sides are
    # at ±0.414, the wall's faces at ±0.465; the deck's, ±0.465, at the
    # cell's edge), and its arch up to where the wall's battlements begin.
    sx, sy = 0.5 / 0.465, body_top / DECK
    sz_body, sz_deck = 0.465 / 0.414, 0.5 / 0.465
    top = bridge.pos[..., 1].max()
    pos = bridge.pos.copy()
    y = pos[..., 1]
    if deck:
        y[:] = np.where(y <= DECK, y * sy, body_top + (y - DECK) * (1 - body_top) / (top - DECK))
    else:
        y[:] = np.minimum(y, DECK) * sy
    upper = bridge.pos[..., 1].min(1) >= DECK - 1e-4
    pos[..., 0] *= sx
    pos[..., 2] *= np.where(upper, sz_deck, sz_body)[:, None]
    nor = bridge.nor.copy()
    body = Soup(pos, nor, bridge.uv.copy())
    if not deck:
        # The faces reaching above the deck end there; the deck and railing go.
        body = body.where(~upper)
    # Its faces north and south in the wall's light colour (the arch's inside
    # and the bridge's deck stay as they were).
    light = {
        1: colour_uv("wall.glb", 0.45, 1.01, (1, 0, 0)),
        -1: colour_uv("wall.glb", 0.45, 1.01, (-1, 0, 0)),
    }
    for k in range(len(body.uv)):
        nz = body.nor[k][0][2]
        if abs(nz) > 0.95 and abs(body.pos[k][:, 2]).min() > 0.46 and body.pos[k][:, 1].max() <= body_top + 1e-4:
            body.uv[k] = light[1 if nz > 0 else -1]
    # The brown foot on both piers, front and back (the arch's mouth is ±0.349
    # at the ground in the kit).
    e = 0.349 * sx
    feet = [
        foot(x0, x1, z0, z1, slope_x=False)
        for x0, x1 in ((-0.5, -e), (e, 0.5))
        for z0, z1 in ((-0.5, -0.44), (0.44, 0.5))
    ]
    return Soup.join([body, *feet]), sx, sy


def bridge():
    soup, _, _ = arch(deck=True)
    write_glb(OUT / "bridge-straight.glb", *soup_glb("bridge-straight", soup, "bridge-straight"))


def gate():
    body, sx, sy = arch(deck=False)
    # The wall's battlements on top, turned to run east-west like the gate.
    wall = Soup.of("wall.glb")
    cap = wall.where(wall.pos[..., 1].min(1) > WALL_TOP - 1e-4).turned().scaled(1, SQUEEZE, 1)
    doc, bin_ = soup_glb("castle-gate", Soup.join([body, cap]), "castle-gate")
    # Two doors meeting in the middle, each hung at its side of the arch from
    # a node named "door-l" / "door-r" (props.ts swings them out together).
    # The kit's door (thin along x, 0.66 wide along z, 0.91 high), turned a
    # quarter (its width along x) and stretched to fill the arch, cut down
    # its middle: the left half, and the same mirrored for the right.
    half = 0.44 * sx
    high = 0.8 * sy
    leaf = Soup.of("gate.glb")
    p = leaf.pos.copy()
    p[..., 2] = np.minimum(p[..., 2], 0)  # the left half (kit z < 0)
    left = Soup(p, leaf.nor.copy(), leaf.uv.copy())
    left = left.where(left.pos[..., 2].min(1) < -1e-4)
    k = 2 * half / 0.66
    lp = np.stack([left.pos[..., 2] * k + half, left.pos[..., 1] * high / 0.91, -left.pos[..., 0]], -1)
    ln = np.stack([left.nor[..., 2] / k, left.nor[..., 1] * 0.91 / high, -left.nor[..., 0]], -1)
    ln /= np.linalg.norm(ln, axis=-1, keepdims=True)
    # Left: from its hinge (x 0) to the middle (x half). Right: mirrored.
    l_mesh = add_mesh(doc, bin_, Soup(lp, ln, left.uv), "door-l")
    rp = lp * [-1, 1, 1]
    rn = ln * [-1, 1, 1]
    r_mesh = add_mesh(doc, bin_, Soup(rp[:, ::-1], rn[:, ::-1], left.uv[:, ::-1]), "door-r")
    doc["nodes"].append({"name": "door-l", "mesh": l_mesh, "translation": [-half, 0, 0]})
    doc["nodes"].append({"name": "door-r", "mesh": r_mesh, "translation": [half, 0, 0]})
    doc["scenes"][0]["nodes"] = [0, len(doc["nodes"]) - 2, len(doc["nodes"]) - 1]
    write_glb(OUT / "castle-gate.glb", doc, bin_)


# --- the torch -------------------------------------------------------------

IRON = [0.16, 0.16, 0.18, 1]
WOOD = [0.36, 0.22, 0.12, 1]
FLAME = [1.0, 0.55, 0.12, 1]
CORE = [1.0, 0.88, 0.35, 1]

# (material, x0, x1, y0, y1, z0, z1)
TORCH = [
    ("iron", -0.06, 0.06, 0.42, 0.62, 0.0, 0.025),  # plate on the wall
    ("iron", -0.02, 0.02, 0.5, 0.54, 0.0, 0.14),  # arm
    ("iron", -0.045, 0.045, 0.5, 0.54, 0.1, 0.19),  # ring the handle sits in
    ("wood", -0.028, 0.028, 0.44, 0.7, 0.117, 0.173),  # handle
    ("iron", -0.04, 0.04, 0.68, 0.72, 0.105, 0.185),  # cup
]
FLAMES = [
    ("flame", -0.045, 0.045, 0.72, 0.82, 0.1, 0.19),
    ("flame", -0.03, 0.03, 0.82, 0.89, 0.115, 0.175),
    ("core", -0.025, 0.025, 0.73, 0.84, 0.12, 0.17),
]


def box_mesh(boxes):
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


def torch():
    doc = {
        "asset": {"version": "2.0", "generator": "make_castle.py"},
        "scene": 0,
        "scenes": [{"name": "wall-torch", "nodes": []}],
        "nodes": [],
        "meshes": [],
        "materials": [],
        "accessors": [],
        "bufferViews": [],
    }
    bin_ = bytearray()
    mats = {}

    def material(name):
        if name not in mats:
            colour = {"iron": IRON, "wood": WOOD, "flame": FLAME, "core": CORE}[name]
            m = {
                "name": name,
                "pbrMetallicRoughness": {
                    "baseColorFactor": colour,
                    "metallicFactor": 0.4 if name == "iron" else 0,
                    "roughnessFactor": 0.7,
                },
            }
            if name in ("flame", "core"):
                m["emissiveFactor"] = colour[:3]
            doc["materials"].append(m)
            mats[name] = len(doc["materials"]) - 1
        return mats[name]

    def view(data: bytes, target: int) -> int:
        off = len(bin_)
        bin_.extend(data)
        bin_.extend(b"\0" * (-len(bin_) % 4))
        doc["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(doc["bufferViews"]) - 1

    def accessor(v, ctype, count, typ, **extra):
        doc["accessors"].append({"bufferView": v, "componentType": ctype, "count": count, "type": typ, **extra})
        return len(doc["accessors"]) - 1

    flat = lambda vs: b"".join(struct.pack("<3f", *v) for v in vs)

    def primitive(boxes, mat):
        pos, nor, idx = box_mesh(boxes)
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
        return {"attributes": {"POSITION": p, "NORMAL": n}, "indices": i, "material": material(mat)}

    def node(name, parts, translation=None):
        by_mat = {}
        for mat, *b in parts:
            by_mat.setdefault(mat, []).append(b)
        doc["meshes"].append({"name": name, "primitives": [primitive(bs, m) for m, bs in by_mat.items()]})
        n = {"name": name, "mesh": len(doc["meshes"]) - 1}
        if translation:
            n["translation"] = translation
        doc["nodes"].append(n)
        return len(doc["nodes"]) - 1

    body = node("torch", TORCH)
    # The flame about its own base, so it can flicker from there.
    fx, fy, fz = 0.0, 0.72, 0.145
    flame = node(
        "flame",
        [(m, x0 - fx, x1 - fx, y0 - fy, y1 - fy, z0 - fz, z1 - fz) for m, x0, x1, y0, y1, z0, z1 in FLAMES],
        [fx, fy, fz],
    )
    doc["scenes"][0]["nodes"] = [body, flame]
    write_glb(OUT / "wall-torch.glb", doc, bin_)


# --- tower middles as wide as the base ------------------------------------

WIDEN = [
    "tower-square-mid.glb",
    "tower-square-mid-windows.glb",
    "tower-square-mid-door.glb",
]


def widen():
    for name in WIDEN:
        doc, bin_ = read_glb(RAW / name)
        widen_doc(doc)
        write_glb(OUT / name, doc, bin_)


def widen_doc(doc):
    """Scales a piece 0.93 across to the full cell, as the walls are (a hinge's place too)."""
    lo, hi = bounds(doc)
    w = 1.0 / max(hi[0] - lo[0], hi[2] - lo[2])
    for i in doc["scenes"][0]["nodes"]:
        n = doc["nodes"][i]
        n["scale"] = [w, 1, w]
        if "translation" in n:
            t = n["translation"]
            n["translation"] = [t[0] * w, t[1], t[2] * w]


def bounds(doc):
    """Bounds of the meshes on the scene's root nodes (the kit's pieces are one node each)."""
    lo, hi = [9.0] * 3, [-9.0] * 3
    for i in doc["scenes"][0]["nodes"]:
        n = doc["nodes"][i]
        if "mesh" not in n:
            continue
        t = n.get("translation", [0, 0, 0])
        for p in doc["meshes"][n["mesh"]]["primitives"]:
            a = doc["accessors"][p["attributes"]["POSITION"]]
            for k in range(3):
                lo[k] = min(lo[k], a["min"][k] + t[k])
                hi[k] = max(hi[k], a["max"][k] + t[k])
    return lo, hi


if __name__ == "__main__":
    wall()
    stairs()
    tower_base()
    tower_arch()
    gate()
    bridge()
    torch()
    widen()
    # Without the tangents the kit's files carry (slim-models.mjs drops them).
    import subprocess

    subprocess.run(["node", str(ROOT / "scripts" / "slim-models.mjs")], check=True)
