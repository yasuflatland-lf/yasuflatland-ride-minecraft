"""Left lamps: the round headlight lens and the fender lamp bar with its amber corner and side marker in the
headlights bone (lit pass), and the headlight's chrome ring in the fixed pass on the body."""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import suv_plate_palette as P
from suv_plate_fender import NOSE_AX, NOSE_Z
from suv_plate_shape import dir24

HEAD = (-10.05, 21.7, -42.95)  # frozen lens centre
LENS_R = 1.95
RING_R = 2.3
RES = 6  # a 4 px lens needs this to show its DRL ring, bezel and projector bar cleanly

# Fender lamp bar: two rows of LED cells behind a clear lens, amber at the outer end.
BAR = {"ax0": 14.75, "ax1": 20.15, "y0": 20.8, "y1": 22.3, "amber": 19.2}


def disc(c, r, dz):
    return [(c[0] + r * cs, c[1] + r * sn, c[2] + dz) for cs, sn in map(dir24, range(24))]


def lens_paint(p):
    dx = p[0] - HEAD[0]
    dy = p[1] - HEAD[1]
    r = math.hypot(dx, dy)
    if r > LENS_R:
        return None
    if r > 1.5:
        return P.LENS_DARK if r > 1.82 else P.LED  # DRL ring
    if abs(dy) < 0.22 and abs(dx) < 0.95:
        return P.LED if abs(dy) < 0.1 else P.LED_DIM  # projector bar
    if math.hypot(dx, dy + 0.72) < 0.32:
        return P.LENS_CLEAR  # low beam
    return P.LENS_DARK


def ring_paint(p):
    r = math.hypot(p[0] - HEAD[0], p[1] - HEAD[1])
    if r < LENS_R - 0.05:
        return None
    return P.CHROME_DARK if r < 2.02 else P.CHROME


def bar_paint(p):
    ax = -p[0]
    y = p[1]
    if ax > BAR["amber"]:
        return P.AMBER if ax > BAR["amber"] + 0.12 else P.AMBER_DIM
    if abs(y - (BAR["y0"] + BAR["y1"]) / 2) < 0.1:
        return P.LENS_DARK
    cell = math.floor((ax - BAR["ax0"]) * 2.5)
    edge = (ax - BAR["ax0"]) * 2.5 - cell
    if edge < 0.25:
        return P.LED_DIM
    return P.LED if y > (BAR["y0"] + BAR["y1"]) / 2 else P.LENS_CLEAR


def marker_paint(p):
    return P.AMBER_DIM if p[2] > NOSE_Z + 1.15 else P.AMBER


def build_lamps(kit):
    kit.area("headlight_l")
    kit.group("headlights")
    kit.pass_("lit")
    kit.flat(disc(HEAD, LENS_R + 0.05, 0), lens_paint, res=RES, region="lamp.head")
    zb = NOSE_Z - 0.06
    kit.flat(
        [
            (-BAR["ax0"], BAR["y0"], zb),
            (-BAR["ax1"], BAR["y0"], zb),
            (-BAR["ax1"], BAR["y1"], zb),
            (-BAR["ax0"], BAR["y1"], zb),
        ],
        bar_paint, res=3, region="lamp.fender",
    )
    xs = -(NOSE_AX + 0.06)
    kit.flat(
        [
            (xs, BAR["y0"], NOSE_Z),
            (xs, BAR["y0"], NOSE_Z + 1.35),
            (xs, BAR["y1"], NOSE_Z + 1.35),
            (xs, BAR["y1"], NOSE_Z),
        ],
        marker_paint, res=3, region="lamp.marker",
    )
    kit.group("body")
    kit.pass_("fixed")
    kit.flat(disc(HEAD, RING_R, -0.06), ring_paint, res=RES, region="lamp.ring")
