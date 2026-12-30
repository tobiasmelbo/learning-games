"""Where props and blocks are stood on (DECISIONS.md 91, step 2).

    python scripts/model_tops.py [--dry]

Movers collide with a prop or block as a box from its cell's floor to its
top. That was the top of its cells; for a low model (a sofa 0.46 high, a
bed 0.37) it was an invisible box far above it. This measures each model
and writes `top`, its height in cells, to the items whose model is lower
than their cells. Run again after adding or rescaling models.
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from glb_bounds import load  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
# Lower than its cells by more than this: given its own top.
SLACK = 0.06


def main(dry: bool):
    p = ROOT / "data/items.json"
    doc = json.loads(p.read_text(encoding="utf8"))
    items = doc if isinstance(doc, list) else doc["items"]
    kits = json.loads((ROOT / "data/kits.json").read_text(encoding="utf8"))["kits"]
    changed = []
    for it in items:
        if it["shape"] not in ("prop", "block") or it.get("fill") or it.get("movement"):
            continue
        pts = load(str(ROOT / "public" / it["model"]))
        scale = kits.get(it["kit"], {}).get("scale", 1) * it.get("scale", 1)
        height = float(pts[:, 1].max() - pts[:, 1].min()) * scale
        cells = it["size"][1]
        top = round(height, 2) if height < cells - SLACK else None
        if it.get("top") != top:
            changed.append((it["id"], it.get("top"), top))
            if top is None:
                it.pop("top", None)
            else:
                it["top"] = top
    for c in changed:
        print(f"{c[0]:32s} {c[1]} -> {c[2]}")
    print(f"{len(changed)} changed")
    if not dry:
        p.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    main("--dry" in sys.argv)
