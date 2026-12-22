"""Generate the 16x16 Ride Toolbox item icon.

Run: python3 -I tools/gen_toolbox_icon.py packs/yasu_ride_rp [--item-preview PATH] [--check]
"""

import sys
from pathlib import Path

# Isolated mode (-I) omits the script directory from the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

texture_io = load_tool("texture_io")

PALETTE = {
    ".": (0, 0, 0, 0),
    "o": (51, 26, 33, 255),  # Outline and lid seam
    "h": (104, 111, 122, 255),  # Handle
    "l": (249, 119, 102, 255),  # Lid highlight
    "r": (211, 57, 62, 255),  # Red enamel
    "s": (153, 34, 48, 255),  # Body shadow
    "m": (239, 232, 210, 255),  # Latch highlight
    "d": (140, 123, 115, 255),  # Latch shadow
}

PIXELS = (
    "................",
    "................",
    "......oooo......",
    ".....ohhhho.....",
    ".....oh..ho.....",
    "..oooooooooooo..",
    ".ollllllllllllo.",
    ".olrrrrrrrrrrso.",
    ".oooooommoooooo.",
    ".olrrrrddrrrrso.",
    ".olrrrrrrrrrrso.",
    ".olrrrrrrrrrrso.",
    ".osssssssssssso.",
    "..oooooooooooo..",
    "................",
    "................",
)

RP = Path(sys.argv[1])
out = texture_io.Outputs("--check" in sys.argv[2:])


def icon(x, y):
    return PALETTE[PIXELS[y][x]]


out.png(RP / "textures/items/yasu_ride/toolbox.png", 16, 16, icon)
if "--item-preview" in sys.argv[2:]:
    preview = Path(sys.argv[sys.argv.index("--item-preview") + 1])
    out.png(preview, 64, 64, lambda x, y: icon(x // 4, y // 4))
out.finish("Toolbox icon is out of date with tools/gen_toolbox_icon.py. Run `pnpm generate`:")
