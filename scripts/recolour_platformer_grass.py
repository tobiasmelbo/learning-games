"""Grass green of the Platformer Kit's palette, matched to the ground grass.

Kenney's Platformer Kit (CC0) colours its models from one palette image.
Its grass (the rounded grass blocks, grass hills and other grass-topped
pieces) is a cool teal green that clashes with the game's ground grass
(0x6cb948 in src/hub/terrain.ts). This repaints the two grass swatches with
that green, keeping each pixel's own shading (its brightness relative to
the swatch's brightest), and writes the game's palette copy.

Run from learning-games/:  python scripts/recolour_platformer_grass.py
Needs the raw kit in ../kenney_raw/kenney_platformer-kit and Pillow.
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT.parent / "kenney_raw" / "kenney_platformer-kit" / "Models" / "GLB format" / "Textures"
OUT = ROOT / "public" / "models" / "platformer" / "Textures"

# Grass swatches (x0, x1, y0, y1): flat and shaded.
SWATCHES = [(448, 480, 256, 384), (480, 512, 256, 384)]
# The brightest grass pixel becomes this; the rest keep their relative shade.
# A touch lighter than the ground's 0x6cb948, since block tops sit higher
# and the kit's top rows are its lightest.
TARGET = (114, 190, 76)


def lum(c):
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def main():
    img = Image.open(SRC / "colormap.png").convert("RGBA")
    px = img.load()
    top = max(lum(px[x, y]) for x0, x1, y0, y1 in SWATCHES for x in range(x0, x1) for y in range(y0, y1))
    for x0, x1, y0, y1 in SWATCHES:
        for y in range(y0, y1):
            for x in range(x0, x1):
                r, g, b, a = px[x, y]
                k = lum((r, g, b)) / top
                px[x, y] = tuple(min(255, round(v * k)) for v in TARGET) + (a,)
    img.save(OUT / "colormap.png")
    # The stone and rock palettes (make_stone_blocks.py) copy the raw palette
    # and repaint these same swatches, so they need no change.
    print("wrote", OUT / "colormap.png")


if __name__ == "__main__":
    main()
