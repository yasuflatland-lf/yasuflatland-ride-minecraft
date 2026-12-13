"""Opaque projector chords and rear pods behind alpha-tested fixed trim."""

from math import floor, hypot

import suv_plate_dims as D
import suv_plate_palette as P
from suv_plate_fender import NOSE_AX, NOSE_Z

(X, Y, Z), RADIUS = D.HEADLIGHT_OPENING
RED = (170, 30, 30)  # Shipped SUV tail swatch.


def plate(kit, name, pts, paint, res=2.5, bone="body", thick=0.12):
    kit.group(bone)
    kit.flat(pts, paint if callable(paint) else lambda p: paint,
             pass_="fixed" if bone == "body" else "lit", region="lamps." + name,
             thick=thick, res=res, margin=0, bleed=0)


def face(x0, x1, y0, y1, z):
    return [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]


def join(a, b, i):
    j = (i + 1) % 4
    return [a[i], a[j], b[j], b[i]]


def projector(p):
    dx, dy = p[0] - X, p[1] - Y
    r = hypot(dx, dy)
    u, v = abs(dx), abs(dy)
    if r > 1.76:
        return (60, 64, 70)
    if r >= 1.4:
        return (255, 255, 255)
    if hypot(max(0, u - 0.4), max(0, v - 0.1)) < 0.2:
        return P.LED if v < 0.18 else P.LENS_CLEAR
    if v < 0.18:
        return P.LED_DIM
    if u < 0.12 or abs(u - 0.66) < 0.1:
        return (60, 64, 70)
    return (88, 94, 102)


def bezel(p):
    r = hypot(p[0] - X, p[1] - Y)
    if r < 1.87 or r > RADIUS:
        return None
    return P.LENS_DARK if r < 2.02 else P.CHROME


def bar_paint(p):
    x, y, _ = p
    if x < D.BAR_AMBER:
        return P.AMBER
    if abs(y - D.BAR_Y) < 0.1:
        return P.LENS_DARK
    if floor((-x + D.BAR_INNER) * 5) % 2:
        return P.LED_DIM
    return P.LED if y > D.BAR_Y else P.LENS_CLEAR


def front(kit):
    kit.assembly("lamps_head")
    # Opaque chords extend under the bezel so the emissive material never samples a cut-out.
    for i, (w, y0, y1) in enumerate(zip(D.BEAM_WIDTHS, D.BEAM_ROWS, D.BEAM_ROWS[1:])):
        plate(kit, f"beam{i}", face(X - w, X + w, Y + y0, Y + y1, Z), projector, res=6, bone="headlights")
    plate(kit, "bezel", face(X - RADIUS, X + RADIUS, Y - RADIUS, Y + RADIUS,
                             Z - D.LAMP_OFFSET), bezel, res=6)

    kit.assembly("lamps_fender")
    bounds = (-NOSE_AX - D.LAMP_OFFSET, D.BAR_INNER,
              D.BAR_Y - D.BAR_HALF_HEIGHT, D.BAR_Y + D.BAR_HALF_HEIGHT)
    bar = face(*bounds, NOSE_Z - D.LAMP_OFFSET)
    plate(kit, "bar", bar, bar_paint, res=3, bone="headlights")
    plate(kit, "marker", join(bar, face(*bounds, NOSE_Z + D.MARKER_DEPTH), 3),
          lambda p: P.AMBER_DIM if p[2] > NOSE_Z + 1.15 else P.AMBER, res=3, bone="headlights")


def reflector(p):
    u, v = p[0] - D.TAIL_CENTRE[0], abs(p[1] - D.TAIL_CENTRE[1])
    frame = 1.75 + 0.18 * min(1, v)
    if v > 1.78 or abs(u) > frame:
        return None
    if u < -frame + 0.34 or u > frame - 0.2 or v > 1.56:
        return (211, 26, 28)
    if abs(u) < 0.68 and v < 0.32:
        return P.CHROME if p[1] > D.TAIL_CENTRE[1] else P.LED
    if v < 0.56:
        return (25, 21, 24)
    # Alternating rows expose the red lens through the fixed mask.
    row = floor(v * 26 / 4.18)
    if row % 2 == 0 and abs(u) < frame - 0.48:
        return None
    return (31, 10, 14)


def side_trim(p):
    _, y, z = p
    if z < 43.48:
        return P.HOUSING
    if y < 22.08 or y > 24.23:
        return (197, 24, 26)
    if y < 22.4 and z > 44.32:
        return RED
    return P.CHROME_DARK if y > 23.86 else P.LENS_DARK


def rear(kit):
    kit.assembly("lamps_tail")
    back, rim, lens = face(*D.TAIL_BACK), face(*D.TAIL_RIM), face(*D.TAIL_LENS)
    plate(kit, "back", back, P.LAMP_BUCKET, thick=0.08)
    for i in range(4):
        plate(kit, f"shell{i}", join(back, rim, i), side_trim if i == 3 else P.HOUSING)
        plate(kit, f"edge{i}", join(rim, lens, i), RED, bone="tail_lights")
    plate(kit, "tail", lens, RED, bone="tail_lights")
    mask = face(*D.TAIL_LENS[:4], D.TAIL_LENS[4] + D.LAMP_OFFSET)
    plate(kit, "reflector", mask, reflector, res=6)
    plate(kit, "pad", D.TAIL_PAD, side_trim)
