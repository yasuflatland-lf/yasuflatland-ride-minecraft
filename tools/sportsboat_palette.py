"""Prototype materials and game paint variants."""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plate_kit import js_round

C = {
    "blue": (62, 112, 148),
    "blueLight": (82, 138, 176),
    "black": (19, 20, 23),
    "bottom": (14, 15, 17),
    "chrome": (190, 196, 204),
    "tower": (28, 29, 32),
    "canopy": (34, 35, 38),
    "seam": (58, 60, 64),
    "glass": (170, 205, 220, 70),
    "liner": (58, 66, 74),
    "tan": (172, 118, 74),
    "tanDark": (140, 94, 58),
    "char": (40, 41, 45),
    "floor": (164, 112, 70),
    "floorLine": (112, 76, 50),
    "gloss": (12, 13, 15),
    "white": (222, 224, 226),
    "grip": (30, 31, 34),
    "gray": (128, 132, 138),
    "led": (40, 110, 230),
    "groove": (30, 62, 86),
}
U = {
    "tan": (170, 113, 76),
    "tanSide": (146, 95, 63),
    "stitch": (128, 82, 54),
    "navy": (36, 42, 56),
    "coaming": (24, 27, 34),
    "hullBlue": C["blue"],
    "base": (30, 33, 42),
    "cockpit": (17, 18, 22),
    "chrome": (190, 196, 204),
    "floor": (172, 122, 84),
    "floorLine": (198, 152, 112),
}
HELM_C = {
    "gloss": (14, 15, 18),
    "panel": (30, 32, 37),
    "black": (22, 23, 26),
    "grip": (54, 57, 64),
    "rim": (42, 44, 50),
    "chrome": (186, 192, 200),
    "steel": (128, 134, 142),
    "white": (214, 217, 220),
    "wall": (170, 174, 180),
    "led": (44, 122, 240),
    "blue": (24, 66, 124),
    "bright": (96, 184, 255),
    "red": (190, 54, 48),
}
# Parts must use these exact RGB values so the exporter can identify paint, light and dark texels in order.
PROTOTYPE_PAINT = (C["blue"], C["blueLight"], C["groove"])


def paint_shades(base):
    light = tuple(js_round(c + (255 - c) * 0.12) for c in base)
    dark = tuple(js_round(c * 0.55) for c in base)
    return (base, light, dark)


def deck_mat(p):
    def mod(value, period):
        return math.fmod(math.fmod(value, period) + period, period)

    x, z = p[0] / 1.7, p[2] / 1.9
    height = math.sqrt(3)
    a = (mod(x, 1) - 0.5, mod(z, height) - height / 2)
    b = (mod(x - 0.5, 1) - 0.5, mod(z - height / 2, height) - height / 2)
    gx, gz = a if math.hypot(*a) < math.hypot(*b) else b
    inside = 0.5 - max(abs(gx), abs(gx) * 0.5 + abs(gz) * height / 2)
    return U["floorLine"] if inside < 0.07 else U["floor"]


# Bake both black slots to preserve the highlight that black dye would darken (ADR 0076).
BAKED_HULL = (20, 20, 22)
TINT_SHADES = ((207, 207, 207), (234, 234, 234), (114, 114, 114))
