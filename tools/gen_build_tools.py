"""Generate the 16x16 build tool icons and the Structure Placer preview (ADR 0178).

Run: python3 -I tools/gen_build_tools.py packs/yasu_ride_rp docs/images/items/building-tools [--check]
--check writes nothing and exits 1 listing every stale output.
"""

import sys
from pathlib import Path

# Isolated mode (-I) omits the script directory from the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

texture_io = load_tool("texture_io")

RP = Path(sys.argv[1])
DOCS = Path(sys.argv[2])
out = texture_io.Outputs("--check" in sys.argv[3:])
ITEM_TEXTURES = RP / "textures/items/yasu_build"

COLORS = {
    ".": (0, 0, 0, 0),
    "Y": (250, 190, 20, 255),  # crane yellow
    "D": (190, 130, 10, 255),  # crane shade
    "K": (50, 50, 50, 255),  # hook and counterweight
    "K0": (0, 0, 0, 255),
}

SELECTION_WAND = [
    "................",
    "......Y.........",
    "...YYYYYYYYYYYY.",
    "...YDYDYDYDYDYD.",
    "...KY.Y.......D.",
    "..KKY.Y.......K.",
    "......Y.......K.",
    "......YD........",
    "......DY........",
    "......YD........",
    "......DY........",
    "......YD........",
    "......DY........",
    "....YYYYYY......",
    "....DDDDDD......",
    "................",
]

ROTATE_GLYPH = [
    "...######...",
    "..########..",
    ".###....###.",
    ".##....#####",
    ".##.....####",
    ".........###",
    "###.........",
    "####.....##.",
    "#####....##.",
    ".###....###.",
    "..########..",
    "...######...",
]
PLACE_GLYPH = [
    "########....",
    "########....",
    "##....##....",
    "##.#########",
    "##.#########",
    "##.##.....##",
    "#####..#..##",
    "#####.###.##",
    "...##..#..##",
    "...##.....##",
    "...#########",
    "...#########",
]
STRUCTURE_PLACER_GLYPH = [
    "......##......",
    ".....####.##..",
    "....##..####..",
    "...##....###..",
    "..##......##..",
    ".##........##.",
    "##..........##",
    ".##......###..",
    ".##.....##.##.",
    ".##....##...##",
    ".##....#.#.#.#",
    ".##....###.###",
    ".#####..##.##.",
    ".#####...###..",
]
UNDO_GLYPH = [
    "...##.......",
    "..###.......",
    ".####.......",
    "##########..",
    "###########.",
    ".####....###",
    "..###.....##",
    "...##.....##",
    "..........##",
    ".........###",
    "....#######.",
    "....######..",
]
SPAWN_GLASS_GLYPH = [
    ".############.",
    "##############",
    "###........###",
    "##....##....##",
    "##....##....##",
    "####..##..####",
    "##....##....##",
    "##.##.##.##.##",
    "##..######..##",
    "##...####...##",
    "##....##....##",
    "###........###",
    "##############",
    ".############.",
]


def glyph_tile(glyph):
    size = len(glyph)
    assert 0 < size <= 16 and all(len(row) == size for row in glyph)
    offset = (16 - size) // 2
    rows = [["Y"] * 16 for _ in range(16)]
    for y, row in enumerate(glyph, start=offset):
        for x, pixel in enumerate(row, start=offset):
            if pixel == "#":
                rows[y][x] = "K0"
    return rows


for name, rows in (("selection_wand", SELECTION_WAND),
                   ("paste_rotate", glyph_tile(ROTATE_GLYPH)),
                   ("paste_place", glyph_tile(PLACE_GLYPH)),
                   ("structure_placer", glyph_tile(STRUCTURE_PLACER_GLYPH)),
                   ("build_undo", glyph_tile(UNDO_GLYPH)),
                   ("spawn_glass", glyph_tile(SPAWN_GLASS_GLYPH))):
    assert len(rows) == 16 and all(len(row) == 16 for row in rows), name
    out.png(ITEM_TEXTURES / f"{name}.png", 16, 16, lambda x, y: COLORS[rows[y][x]])

rows = glyph_tile(STRUCTURE_PLACER_GLYPH)
out.png(DOCS / "structure_placer.png", 64, 64, lambda x, y: COLORS[rows[y // 4][x // 4]])

out.finish("Build tool outputs are out of date with tools/gen_build_tools.py. Run `pnpm model` and commit the result:")
