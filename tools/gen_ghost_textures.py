"""Generate original translucent ghost blocks (ADR 0275)."""

import sys
from pathlib import Path

# Isolated mode (-I) omits the script directory from the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

out = load_tool("texture_io").Outputs("--check" in sys.argv[2:])
root = Path(sys.argv[1]) / "textures/entity/yasu_build"


def edge(x, y):
    return x in (0, 15) or y in (0, 15)


def door(x, y, lower):
    if edge(x, y):
        return 92, 48, 20, 250
    if lower and x in (12, 13) and y in (2, 3):
        return 255, 225, 70, 255
    if 3 <= x <= 12 and (2 <= y <= 6 or 9 <= y <= 13):
        return 168, 88, 30, 250
    return 222, 132, 48, 245


def glass(x, y):
    if edge(x, y) or x in (7, 8) or y in (7, 8):
        return 250, 250, 250, 245
    return 70, 170, 235, 190


def block(color):
    border = tuple(round(channel * 0.6) for channel in color)
    return lambda x, y: (*border, 170) if edge(x, y) else (*color, 145)


colors = {
    **{dye.name: dye.rgb for dye in load_tool("dye_palette").DYES},
    "plant": (86, 174, 72),
    "wood": (176, 128, 76),
    "stone": (140, 140, 140),
    "brick": (170, 84, 66),
    "earth": (186, 134, 53),
    "water": (152, 211, 251),
    "common": (240, 240, 236),
}
out.png(root / "ghost_door_lower.png", 16, 16, lambda x, y: door(x, y, True))
out.png(root / "ghost_door_upper.png", 16, 16, lambda x, y: door(x, y, False))
out.png(root / "ghost_glass.png", 16, 16, glass)
for name, color in colors.items():
    out.png(root / f"ghost_{name}.png", 16, 16, block(color))
out.finish("Ghost textures are stale. Run `pnpm generate`:")
