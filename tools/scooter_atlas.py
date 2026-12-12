"""Scooter material regions with deferred, audited atlas coordinates."""

import sys
from enum import Enum
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

region_atlas = load_tool("region_atlas")
render_atlas = region_atlas.render_atlas
audit = region_atlas.audit

PAINT_IVORY = (222, 215, 200)
PAINT_EDGE_FACTOR = 0.82
CHROME_STOPS = ((0.0, (250, 252, 253)), (0.25, (170, 183, 190)),
                (0.48, (65, 78, 88)), (0.55, (245, 248, 250)),
                (0.8, (127, 143, 153)), (1.0, (230, 236, 239)))
RUBBER_DARK = (21, 21, 21)
RUBBER = (28, 28, 28)
WHITEWALL = (233, 232, 227)
LEATHER = (169, 109, 52)
LEATHER_SEAM = (118, 72, 32)
HEAD_LENS = (255, 242, 209)
GLOW_RGB = (80, 170, 255)
TAIL_LENS = (138, 15, 18)
AMBER_LENS = (232, 151, 36)
PLATE = (237, 231, 210)
CLEAR = (0, 0, 0, 0)
REGION_TEXELS = 16
SMALL_TEXELS = 4
SEAM_PERIOD_TEXELS = 8
GUTTER_TEXELS = 2
MAX_SIDE_TEXELS = 2048
LIT_REGIONS = ("head_lens", "lens_head", "lens_tail", "lens_tail_glow", "lens_amber", "glow")


def is_lit_region(name):
    # Lamp skin panels are cut from a source lens region and keep its name as a prefix.
    return name in LIT_REGIONS or name.rpartition("_panel_")[0] in LIT_REGIONS


FACE_NAMES = ("north", "south", "east", "west", "up", "down")


class Material(Enum):
    PAINT = "paint"
    CHROME = "chrome"
    RUBBER = "rubber"
    WHITEWALL = "whitewall"
    LEATHER = "leather"
    LENS = "lens"
    PLATE = "plate"
    CUTOUT = "cutout"


Region = region_atlas.Region
RegionRegistry = region_atlas.RegionRegistry


REGISTRY = RegionRegistry()


def register(name, width, height, material, pixel):
    return REGISTRY.register(Region(name, width, height, material, pixel))


def paint_pixel(width, height):
    def pixel(u, v):
        edge = abs((v + 0.5) / height * 2 - 1)
        factor = 1 - (1 - PAINT_EDGE_FACTOR) * edge * edge
        return tuple(round(c * factor) for c in PAINT_IVORY) + (255,)
    return pixel


def register_paint(name, width, height):
    return register(name, width, height, Material.PAINT, paint_pixel(width, height))


def _solid(color):
    return lambda u, v: (*color, 255)


def _chrome(u, v):
    position = (v + 0.5) / REGION_TEXELS
    for (a, ca), (b, cb) in zip(CHROME_STOPS, CHROME_STOPS[1:]):
        if a <= position <= b:
            return tuple(round(x + (y - x) * (position - a) / (b - a))
                         for x, y in zip(ca, cb)) + (255,)
    return (*CHROME_STOPS[-1][1], 255)


register_paint("paint", REGION_TEXELS, REGION_TEXELS)
register("chrome", REGION_TEXELS, REGION_TEXELS, Material.CHROME, _chrome)
register("rubber", SMALL_TEXELS, SMALL_TEXELS, Material.RUBBER, _solid(RUBBER))
register("whitewall", SMALL_TEXELS, SMALL_TEXELS, Material.WHITEWALL, _solid(WHITEWALL))
register("seat_leather", REGION_TEXELS, REGION_TEXELS, Material.LEATHER,
         lambda u, v: (*(LEATHER_SEAM if v % SEAM_PERIOD_TEXELS == 0 else LEATHER), 255))
for name, color in (("lens_head", HEAD_LENS), ("lens_tail", TAIL_LENS), ("lens_tail_glow", TAIL_LENS), ("lens_amber", AMBER_LENS)):
    register(name, SMALL_TEXELS, SMALL_TEXELS, Material.LENS, _solid(color))
register("glow", SMALL_TEXELS, SMALL_TEXELS, Material.LENS, _solid(GLOW_RGB))
register("plate", SMALL_TEXELS, SMALL_TEXELS, Material.PLATE, _solid(PLATE))
register("clear", SMALL_TEXELS, SMALL_TEXELS, Material.CUTOUT, lambda u, v: CLEAR)


def face(region, u=0, v=0, w=None, h=None):
    registered = REGISTRY._regions[region]
    return region_atlas.RegionFace({"uv": [u, v], "uv_size": [registered.width if w is None else w,
                                                 registered.height if h is None else h]}, region)


def faces(region, u=0, v=0, w=None, h=None):
    return {name: face(region, u, v, w, h) for name in FACE_NAMES}
