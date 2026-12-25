"""Generate the 16x16 Ride Toolbox item icon.

Run: python3 -I tools/gen_toolbox_icon.py packs/yasu_ride_rp [--item-preview PATH] [--check]
"""

import sys
from collections.abc import Sequence
from pathlib import Path

# Isolated mode (-I) omits the script directory from the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

generator_cli = load_tool("generator_cli")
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


def icon(x, y):
    return PALETTE[PIXELS[y][x]]


def main(argv: Sequence[str]) -> None:
    args = generator_cli.parse_args(argv, __doc__)
    outputs = texture_io.Outputs(args.check)
    rp = args.resource_pack
    outputs.png(rp / "textures/items/yasu_ride/toolbox.png", 16, 16, icon)
    generator_cli.write_item_preview(outputs, args, icon)
    outputs.finish("Toolbox icon is out of date with tools/gen_toolbox_icon.py. Run `pnpm generate`:")


if __name__ == "__main__":
    main(sys.argv[1:])
