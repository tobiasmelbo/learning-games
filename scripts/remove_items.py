"""Take items out of the catalog (DECISIONS.md 83, 90, 91).

    python scripts/remove_items.py old.id=new.id [old.id=new.id ...]

For each removed item: its catalog entry, its names in every locale, its
picture and the picture's hash, its review entry and its pick go; its model
file too, unless another item uses it. src/storage/replaced.ts gets
`old.id: new.id`, so saves keep the piece as the replacement. Writes LF.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load(p: Path):
    return json.loads(p.read_text(encoding="utf8"))


def save(p: Path, data):
    p.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf8", newline="\n")


def main(pairs: list[tuple[str, str]]):
    gone = [a for a, _ in pairs]
    items_p = ROOT / "data/items.json"
    doc = load(items_p)
    items = doc if isinstance(doc, list) else doc["items"]
    ids = {i["id"] for i in items}
    for old, new in pairs:
        assert old in ids, f"no item {old}"
        assert new in ids and new not in gone, f"replacement {new} isn't a kept item"
    models = {i["model"] for i in items if i["id"] in gone}
    items[:] = [i for i in items if i["id"] not in gone]
    save(items_p, doc)
    for m in models:
        if not any(i["model"] == m for i in items):
            (ROOT / "public" / m).unlink(missing_ok=True)

    for loc in (ROOT / "src/i18n/locales").glob("*.json"):
        d = load(loc)
        for old in gone:
            fam, name = old.split(".", 1)
            d["items"].get(fam, {}).pop(name, None)
        save(loc, d)

    thumbs_p = ROOT / "data/thumbs.json"
    t = load(thumbs_p)

    def drop(o):
        if isinstance(o, dict):
            for g in gone:
                o.pop(g, None)
            for v in o.values():
                drop(v)

    drop(t)
    save(thumbs_p, t)
    for g in gone:
        for ext in ("webp", "png"):
            (ROOT / f"public/thumbs/{g}.{ext}").unlink(missing_ok=True)

    review_p = ROOT / "data/review.json"
    if review_p.exists():
        r = load(review_p)

        def dropl(o):
            if isinstance(o, dict):
                for k, v in o.items():
                    if isinstance(v, list):
                        o[k] = [x for x in v if x not in gone]
                    else:
                        dropl(v)

        dropl(r)
        save(review_p, r)

    # Picks: the [model, id, ...] entry, on one line or spread over several.
    for f in (ROOT / "scripts/picker/picks").glob("*.mjs"):
        s = f.read_text(encoding="utf8")
        before = s
        for g in gone:
            q = re.escape(f'"{g}"')
            s = re.sub(r'\n  \["[^"\n]*", ' + q + r",[^\n]*\],(?=\n)", "", s)
            s = re.sub(r'\n  \[\n    "[^"\n]*",\n    ' + q + r",\n(?:    [^\n]*\n)*?  \],(?=\n)", "", s)
        if s != before:
            f.write_text(s, encoding="utf8", newline="\n")

    rp = ROOT / "src/storage/replaced.ts"
    s = rp.read_text(encoding="utf8")
    lines = "".join(f'  "{old}": "{new}",\n' for old, new in pairs)
    s = s.replace("\n};\n\nconst swap", "\n" + lines.rstrip("\n") + "\n};\n\nconst swap", 1)
    rp.write_text(s, encoding="utf8", newline="\n")

    # What still names them (scripts, tests): for a person to look at.
    for g in gone:
        for p in list((ROOT / "src").rglob("*.ts*")) + list((ROOT / "scripts").rglob("*.*")) + list(
            (ROOT / "tests").rglob("*.ts")
        ):
            if p.name == "replaced.ts" or p.suffix not in (".ts", ".tsx", ".mjs", ".py", ".json"):
                continue
            if f'"{g}"' in p.read_text(encoding="utf8", errors="ignore"):
                print(f"still named: {g} in {p.relative_to(ROOT)}")


if __name__ == "__main__":
    main([tuple(a.split("=", 1)) for a in sys.argv[1:]])  # type: ignore[misc]
