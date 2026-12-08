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
    "screen": (22, 58, 104),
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


# Hull colors follow paint variant order (ADR 0031). Variant 0 (khaki on the SUV)
# is black here so newly placed boats start black (ADR 0051). The explicit black
# variant shares the default's color texture and uniform clear coat.
HULL_PAINTS = {
    "khaki": (20, 20, 22),
    "green": (62, 96, 56),
    "red": (128, 22, 26),
    "white": (222, 222, 216),
    "light_gray": (156, 156, 152),
    "gray": (92, 94, 98),
    "black": (20, 20, 22),
    "orange": (190, 92, 28),
    "yellow": (214, 178, 44),
    "lime": (112, 160, 42),
    "cyan": (30, 118, 124),
    "light_blue": (92, 150, 204),
    "blue": (34, 70, 170),
    "purple": (94, 46, 128),
    "magenta": (160, 52, 140),
    "pink": (214, 132, 162),
}
