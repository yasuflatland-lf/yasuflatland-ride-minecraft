"""Body shell in the prototype frame. Each pair shares the left side's art."""

import math
from copy import copy
from functools import partial

import suv_plate_palette as P
from plate_edges import edge_bar
from plate_kit import cross, js_round, length, mul, norm, sub
from suv_plate_dims import (
    CABIN_FLOOR_Y, FRONT_DOOR, QUARTER_CUT, REAR_ARCH, REAR_DOOR, ROOF_LINING_DROP,
    ROOF_RAIL_DROP, SCREEN_APERTURE, SPARE_Y, SPARE_Z, TYRE_R, glass_x, hood_y, quarter_x, roof, screen_z,
)
from suv_plate_fender import NOSE_Z, build_fender, hood_wall
from suv_plate_shape import atan2a, curve_normals, dir24

C = P.PAINT
ALLOCATION = 420
ROOF_ROLL_X = 15.22
# ADR 0167 counts only cubes rotated about multiple axes, before pass splitting.
ASSEMBLIES = {
    "body_front_fender": 94,
    "body_rear_arch": 83,
    "body_tub": 10,
    "body_pillars": 25,
    "body_returns": 19,
    "body_top": 2,
    "body_windscreen": 8,
    "body_undertray": 3,
    "body_gate": 0,
    "body_spare": 84,
}


def plate(kit, name, points, colour, pass_="paint", **options):
    paint = colour if callable(colour) else lambda p: colour
    options.setdefault("res", 1.5 if pass_ == "paint" else 2.5)
    kit.flat(points, paint, pass_=pass_, region="body." + name, **options)


def box(kit, assembly, a, b, colour):
    region = assembly + ".solid." + "_".join(map(str, colour))
    kit.assembly(assembly).pass_("fixed").region(region).box(a, b, colour)


def side(x, zy):
    return [(x(y, z) if callable(x) else x, y, z) for z, y in zy]


def span(w, y, z):
    return [(-w, y, z), (w, y, z)]


def bridge(a, b):
    return [a[0], a[1], b[1], b[0]]


def rear(z, x0, x1, y0, y1):
    return [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]


def quarter(kit):
    add = partial(plate, kit.assembly("body_rear_arch"))
    rows = []
    for (z, y), (dz, dy) in zip(REAR_ARCH, curve_normals(REAR_ARCH)):
        def edge(x, d):
            return (x, y + d * dy, z + d * dz)

        rows.append([edge(-11, 0), edge(-19.96, 0), edge(-20.14, 0.43), edge(-19.82, 1.15),
                     edge(-19.23, 1.52), edge(quarter_x(y, z + dz * 1.65), 1.65)])
    bands = [P.LINER, P.FLARE_BLACK, C["lower"], C["roll"], C["top"]]
    for i, (a, b) in enumerate(zip(rows, rows[1:]), 1):
        for j, colour in enumerate(bands):
            add(f"arch.{i}.{j}", [a[j], b[j], b[j+1], a[j+1]], colour, "fixed" if j < 2 else "paint", res=3)
    for i in (0, len(rows) - 1):
        row = rows[i]
        _, y, z = row[1]
        add(f"cap.{i}", [*row[1:], (quarter_x(y, z), y, z)], P.FLARE_BLACK, "fixed")
    add("well", [(-11, 12, 19.35), *(r[0] for r in rows), (-11, 12, 40.3)], P.LINER, "fixed")

    kit.assembly("body_tub")
    outline = [*side(quarter_x, [*QUARTER_CUT, (42, 26.8), (42, 15.6)]),
               *(r[-1] for r in reversed(rows)), *side(quarter_x, [(17.2, 12.4), (16.6, 12.4)])]
    add("quarter", outline, lambda p: C["crease"] if p[1] > 26.38 or (p[2] < 23 and p[1] > 23.6)
        else C["side"], axis=(0, 1, 0), res=3)
    end = quarter_x(0, 42)
    add("corner", [(end, 15.6, 42), (end, 26.8, 42), (-16.1, 26.8, 43.2), (-16.1, 15.6, 43.2)], C["roll"])
    add("belt", [(quarter_x(0, 22.91), 26.8, 22.91), (end, 26.8, 42), (-16.1, 26.8, 43.2),
                 (-16, 26.8, 42.8), (glass_x(26.8), 26.8, 22.91)], C["roll"])
    add("sill", side(-17.92, [(-15.6, 12.4), (16.6, 12.4), QUARTER_CUT[0], (-15.6, 14.05)]),
        lambda p: C["seam"] if p[1] > 13.8 else C["lower"], res=3, margin=0)
    box(kit, "body_tub", (-19.35, 11.05, -19.05), (-17.6, 12.4, 18.75), P.FLARE_BLACK)
    add("railTop", bridge([(-19.35, 12.49, -19.05), (-17.94, 12.49, -19.05)],
                          [(-19.35, 12.49, 18.75), (-17.94, 12.49, 18.75)]),
        lambda p: P.SEAL if abs(math.fmod(p[2], 2)) < 0.28 else P.HINGE, "fixed")
    add("jamb", side(-17.9, [FRONT_DOOR[1], (5.2, 14.05), (5.2, 26.8), (4.9, 26.8)]),
        P.SEAL, "fixed", margin=0)


def frame(add, name, outer, inner, colour, **options):
    for i in range(4):
        j = (i + 1) % 4
        add(f"{name}.{i}", [outer[i], outer[j], inner[j], inner[i]], colour, thick=0.12 + i * 0.024, **options)


def perpendicular_width(a, b, offset):
    # Dimensions are measured along a model axis, but edge_bar measures
    # across the strip at right angles to its long edge.
    return length(cross(norm(sub(b, a)), offset))


def pillars(kit):
    add = partial(plate, kit.assembly("body_pillars"))
    base, top = 26.8, 37.9
    # Split the rake across two overlapping strips so their square ends
    # tuck under the roof rail without projecting above the roof.
    depth = FRONT_DOOR[-1][0] - screen_z(base)
    for i, (start, end) in enumerate(((0, 1.22), (1.14, depth))):
        a, b = [(glass_x(y), y, screen_z(y) + start) for y in (base, top)]
        edge_bar(kit, a, b, (0, 0, 1), perpendicular_width(a, b, (0, 0, end - start)),
                 lambda p: C["seam"] if p[2] > screen_z(p[1]) + 1.75 else C["side"],
                 extend=(0, 0.16), res=3, thick=0.18 - i * 0.03, pass_="paint", region=f"body.a.{i}")
    add("b", side(glass_x, [(4.9, base), (5.2, base), (REAR_DOOR[0][0], 38.1), (4.9, 38.1)]),
        P.SEAL, "fixed", margin=0, thick=0.18)
    pane = side(glass_x, [(24.2, 28.35), (40.55, 28.35), (40.55, 37.05), (24.2, 36.74)])
    outer = side(glass_x, [QUARTER_CUT[-1], (42.8, base), (42.8, 38.8), (22.91, 38.35)])
    frame(add, "quarterFrame", outer, pane, C["side"], res=3)

    def seal(p):
        _, y, z = p
        if z < 24.6 or z > 40.15 or y < 28.78 or y > 36.34 + (z - 24.2) * 0.019:
            return P.SEAL

    add("quarterSeal", pane, seal, "fixed", thick=0.23, res=3)
    add("quarterGlass", [(x + 0.14, y, z) for x, y, z in pane], P.GLASS, "glass")
    add("rearPost", [outer[1], outer[2], (-14.5, 38.8, 42.8), (-14.5, base, 42.8)], C["lower"])

    def eave(z, drop=0.64):
        y = roof(z) - drop
        return (glass_x(y), y, z)

    def strip(a, b):
        return [a(-10.8), a(42.7), b(42.7), b(-10.8)]

    def roll(z):
        return (-ROOF_ROLL_X, roof(z) - 0.19, z)

    add("roofRoll", strip(lambda z: (-14.23, roof(z), z), roll), C["roll"])
    add("roofEdge", strip(roll, eave), C["side"])
    add("rail", strip(eave, lambda z: eave(z, ROOF_RAIL_DROP)), C["crease"], thick=0.09)


def windscreen(kit, top):
    kit = copy(kit).assembly("body_windscreen")
    outer = bridge(span(-glass_x(26.8), 26.8, screen_z(26.8)), top)
    inner = [(x, y, screen_z(y)) for x, y in SCREEN_APERTURE]
    up = (0, 1, screen_z(28) - screen_z(27))
    for i, inward in enumerate((up, (-1, 0, 0), mul(up, -1), (1, 0, 0))):
        j = (i + 1) % 4
        a, b = outer[i], outer[j]
        c, d = inner[i], inner[j]
        # The sides taper slightly faster at the aperture. Run the paint
        # under the thicker seal, which defines the visible inner edge.
        width = max(perpendicular_width(a, b, sub(c, a)), perpendicular_width(a, b, sub(d, b)))
        edge_bar(kit, a, b, inward, width + 0.09, lambda p: C["roll"],
                 extend=(-0.16, -0.16) if i == 0 else (0.03, 0.03), thick=0.12 + i * 0.024, res=1.5,
                 pass_="paint", region=f"body.screenFrame.{i}")
        edge_bar(kit, c, d, inward, 0.39 * perpendicular_width(c, d, inward), lambda p: P.SEAL,
                 extend=(0, 0) if i == 0 else (0.03, 0.03), thick=0.24 if i % 2 else 0.27, res=3,
                 pass_="fixed", region=f"body.rubber.{i}")

    for i, (left, right, pivot) in enumerate(((-13.6, 0, -7), (0, 13.8, 7))):
        def blade(x):
            y = 28.85 + 0.053 * (x - pivot) - 0.2
            return (x, y, screen_z(y) - 0.23)

        a, b = blade(left), blade(right)
        edge_bar(kit, a, b, up, 0.4 * perpendicular_width(a, b, up), lambda p: P.HINGE,
                 thick=0.08, res=3, pass_="fixed", region=f"body.wiper.{i}")

    plate(kit, "screen", [(x, y, z + 0.14) for x, y, z in inner], P.GLASS, "glass")


def upper(kit):
    add = partial(plate, kit.assembly("body_top"))

    def hood(z):
        return span(hood_wall(z), hood_y(z), z)

    def bonnet(p):
        x, _, z = p
        if abs(z + 22.3) < 0.29 or abs(x) > hood_wall(z) - 0.42:
            return C["seam"]
        return C["roll"] if abs(x) > hood_wall(z) - 1.4 else C["top"]

    def vents(p):
        x, _, z = p
        if 1.6 <= abs(x) <= 11.6 and -21.2 <= z <= -19.3 and abs(x - js_round(x)) <= 0.32:
            return P.VENT

    add("hood", bridge(hood(NOSE_Z), hood(-15.6)), bonnet, res=3, axis=(1, 0, 0), thick=0.16)
    add("cowl", bridge(span(17.14, 26.8, screen_z(26.8)), span(17.07, 27.04, -15.6)), C["roll"])
    add("vents", bridge(span(12, hood_y(-21.6) + 0.13, -21.6), span(12, hood_y(-18.9) + 0.13, -18.9)),
        vents, "fixed", res=3)

    top = span(-glass_x(37.9), 37.9, screen_z(37.9))
    windscreen(kit, top)

    def crown(z):
        return span(14.23, roof(z), z)

    def ribs(p):
        x, _, z = p
        if abs(z - 5) < 0.31 or (z < 5 and abs(x) < 0.31):
            return C["crease"]
        rib = abs(x - 4.8 * js_round(x / 4.8))
        return C["side"] if 6 < z < 41 and rib < 0.6 else C["top"]

    def lining(z):
        return span(14.35, roof(z) - ROOF_LINING_DROP, z)

    # Carry the header out to the roof roll so the tapered ends cover the rails.
    add("header", bridge(top, span(ROOF_ROLL_X, roof(-10.8), -10.8)), C["roll"])
    add("roof", bridge(crown(-10.8), crown(42.7)), ribs, axis=(1, 0, 0))
    add("lining", bridge(lining(-9.15), lining(40.94)), P.HINGE, "fixed")
    add("backRoll", bridge(crown(42.7), span(15.54, 38.8, 42.8)), C["roll"])
    add("hatchHeader", rear(42.82, -14.5, 14.5, 37.85, 38.8), P.SEAL, "fixed")
    add("hatchBase", rear(42.84, -14.5, 14.5, 26.8, 27.65), P.HINGE, "fixed")


def lower(kit):
    add = partial(plate, kit.assembly("body_undertray"))

    def deck(w, y, a, b):
        return bridge(span(w, y, a), span(w, y, b))

    y = CABIN_FLOOR_Y
    add("floor", [*span(17.88, y, -20.4), (17.88, y, 17.6), (11, y, 20.8), (-11, y, 20.8),
                  (-17.88, y, 17.6)], P.LINER, "fixed")
    add("bulkhead", rear(-20.4, -15.2, 15.2, 14.4, 26.3), P.LINER, "fixed")
    add("rise", rear(20.8, -11, 11, y, 18.34), P.LINER, "fixed")
    add("cargo", deck(11, 18.34, 20.8, 42.6), P.LINER, "fixed")

    def skid(p):
        x, _, z = p
        a = abs(x)
        if a > 12.8 and abs(math.fmod(z, 4)) < 0.4:
            return P.BOLT
        if a > 12 or abs(z + 1) < 0.4 or abs(z - 20) < 0.4:
            return P.SEAL
        if a < 8 and abs(math.fmod(x, 3)) < 0.5:
            return P.HINGE
        return P.LINER if -1 < z < 20 else P.HOUSING

    add("skid", deck(13.6, 10.01, -22, 39), skid, "fixed")
    add("guard", bridge(span(8.8, 10.01, -22), span(8.8, 13.5, -44)), skid, "fixed")
    add("diffuser", bridge(span(13.6, 10.01, 39), span(13.6, 12.2, 43.2)), skid, "fixed")

    def fuel(p):
        _, y, z = p
        r = math.hypot(y - 23, z - 40)
        if r > 1.72:
            return None
        if r > 1.45:
            return P.SEAL
        return P.HUB if abs(y - 23) < 0.25 else P.HINGE

    def gate(p):
        x, y, _ = p
        if abs(x) > 10.47 or y < 15.45 or y > 26.36:
            return C["seam"]
        if abs(x) > 9.9 or y < 16 or y > 25.8:
            return C["roll"]
        return C["side"]

    kit.assembly("body_gate")
    add("tailBack", rear(42.6, -10.9, 10.9, 14.28, 26.8), P.LINER, "fixed")
    # Only the left quarter has a filler in cameras 04 and 14.
    filler = [(38.2, 21.2), (41.8, 21.2), (41.8, 24.8), (38.2, 24.8)]
    add("fuel", side(lambda y, z: quarter_x(y, z) - 0.13, filler), fuel, "fixed", res=3)
    add("tailgate", rear(43.4, -10.9, 10.9, 15, 26.8), gate, res=3)
    box(kit, "body_gate", (-4.6, 18.2, 43.48), (4.6, 26.6, 46.25), P.SEAL)
    box(kit, "body_gate", (-9.21, 11.74, 42.86), (9.21, 14.28, 46.61), P.HANDLE)
    add("gateLip", bridge(span(16.1, 15.6, 43.2), span(16.1, 14.28, 45.5)), P.HINGE, "fixed")
    add("rearBelt", bridge(span(16.1, 26.8, 42.8), span(16.1, 26.8, 43.4)), C["roll"], thick=0.16)


def returns(kit):
    add = partial(plate, kit.assembly("body_returns"))
    add("cargoWall", side(-11, [(20.8, 18.34), (40.3, 18.34), (40.3, 23.05), (20.8, 23.05)]),
        P.LINER, "fixed", thick=0.18)
    add("cargoShelf", [(-11, 23.05, 20.8), (-11, 23.05, 40.3), (-17.4, 23.05, 40.3),
                       (-17.8, 23.05, 22.91)], P.DOOR_CARD_DARK, "fixed")
    a = (-11, CABIN_FLOOR_Y, 20.8)
    b = (-17.88, CABIN_FLOOR_Y, 17.6)
    c = (-17.88, 18.34, 19.65)
    d = (-11, 18.34, 20.8)
    add("wellFrontOuter", [a, b, c], P.LINER, "fixed")
    add("wellFrontInner", [a, c, d], P.LINER, "fixed")
    add("rearApron", rear(40.3, -17.4, -11, 12.4, 23.05), P.LINER, "fixed")
    add("cargoCorner", [(-11, 18.34, 40.3), (-17.4, 18.34, 40.3), (-16.1, 18.34, 42.6),
                        (-11, 18.34, 42.6)], P.LINER, "fixed", thick=0.16)
    add("engineSide", side(-14.32, [(-42, 16), (-31.5, 10.5), (-20.4, 10.5), (-20.4, 25.3), (-42, 24.7)]),
        P.LINER, "fixed")
    add("frame", side(-10.89, [(-41.7, 9), (-22, 10.01), (39, 10.01), (42.65, 12.2),
                              (42.65, 14.4), (-41.7, 14.4)]), P.HINGE, "fixed")
    add("rearStep", [(-16.1, 15.6, 43.2), (-9.21, 15.6, 43.2), (-9.21, 15.6, 45.5),
                     (-16.1, 15.6, 45.5)], P.HINGE, "fixed", thick=0.16)
    add("rearReturn", rear(43.17, -16.1, -10.9, 14.28, 15.6), P.SEAL, "fixed")
    box(kit, "body_returns", (-11, 8.75, -41.7), (-9.25, 12.3, 42.65), P.LINER)
    add("innerSill", side(-17.6, [(-18.95, 11.05), (18.75, 11.05), (18.75, CABIN_FLOOR_Y),
                                  (-18.95, CABIN_FLOOR_Y)]), P.HINGE, "fixed")
    add("rocker", [(-17.6, 11.05, -18.95), (-17.6, 11.05, 18.75), (-13.6, 10.01, 18.75),
                   (-13.6, 10.01, -18.95)], P.LINER, "fixed")
    add("lampBelow", rear(43.2, -16.1, -10.9, 15.6, 20.83), C["lower"])
    add("lampAbove", rear(43.2, -16.1, -10.9, 25.3, 26.8), C["side"])
    add("bumper", [(-18.8, 12.4, 40.3), (-18.8, 15.6, 40.3), (-18.8, 15.6, 45.5),
                   (-18.8, 12.4, 45.5)], P.SEAL, "fixed")
    add("bumperEnd", rear(45.5, -18.8, -9.21, 12.4, 15.6),
        lambda p: P.HOUSING if p[1] > 15 else P.FLARE_BLACK, "fixed")
    add("bumperTop", [(-18.8, 15.6, 40.3), (-16.1, 15.6, 40.3), (-16.1, 15.6, 45.5),
                      (-18.8, 15.6, 45.5)], P.HINGE, "fixed")
    add("bumperBase", [(-18.8, 12.4, 40.5), (-9.21, 12.4, 40.5), (-9.21, 12.4, 45.5),
                       (-18.8, 12.4, 45.5)], P.SEAL, "fixed")


def ring(radius, z):
    return [(radius * c, SPARE_Y + radius * s, z) for c, s in map(dir24, range(24))]


def tread(origin, axis):
    def paint(p):
        x, y, z = p
        u = ((x - origin[0]) * axis[0] + (y - origin[1]) * axis[1]) / (TYRE_R * (axis[0] ** 2 + axis[1] ** 2))
        row = math.floor((z - 46.1) / 1.05)
        # JS remainder keeps the dividend's sign at the leading bleed texels.
        f = math.fmod(u * 2 + 2 + 0.48 * math.fmod(row, 2) + 0.17 * (z - SPARE_Z), 1)
        return P.TYRE_DEEP if f < 0.29 or abs(z - SPARE_Z) < 0.17 else P.TYRE
    return paint


def radial(p):
    x, y, _ = p
    return math.hypot(x, y - SPARE_Y), atan2a(y - SPARE_Y, x) / math.pi


def sidewall(p):
    r, a = radial(p)
    if r < 4.5:
        return None
    if r < 5.35:
        return P.BOLT if 4.8 < r < 5.2 and abs(a * 12 - js_round(a * 12)) < 0.19 else P.BEADLOCK
    if r > 7.35 and abs(a * 24 - js_round(a * 24)) < 0.18:
        return P.TYRE_DEEP
    return P.TYRE_HI if r < 5.65 or 6.95 < r < 7.14 else P.TYRE


def wheel_face(p):
    r, a = radial(p)
    fork = abs(a * 2.5 - js_round(a * 2.5))
    if r < 0.66:
        return P.SEAL
    if r < 1.48:
        return P.BOLT if fork < 0.16 else P.HUB
    if r > 4.24:
        return P.RIM_HI
    dist = abs(fork - (r - 1.48) * 0.065)
    return P.RIM_HI if dist < 0.055 else P.RIM if dist < 0.11 else P.RIM_DEEP


def spare(kit):
    add = partial(plate, kit.assembly("body_spare"), pass_="fixed")
    rings = [ring(8.12, 46.1), ring(TYRE_R, 47.05), ring(TYRE_R, 51.45), ring(8.12, 52.4)]
    for i in range(24):
        j = (i + 1) % 24
        c, s = dir24(i)
        d, t = dir24(j)
        axis = (d - c, t - s, 0)
        for n, (a, b) in enumerate(zip(rings, rings[1:])):
            add(f"tyre.{n}", [a[i], a[j], b[j], b[i]], tread(a[i], axis), axis=axis, res=3, margin=0.07)
    add("tyreBack", rings[0], P.TYRE_DEEP)
    add("sidewall", rings[3], sidewall, axis=(1, 0, 0), res=3)
    lip, seat = ring(4.52, 52.4), ring(4.52, 51.7)
    for i in range(0, 24, 2):
        j = (i + 2) % 24
        add("barrel", [lip[i], lip[j], seat[j], seat[i]], P.RIM_DARK)
    add("wheelFace", ring(4.85, 51.7), wheel_face, axis=(1, 0, 0), res=3)


def build(kit) -> None:
    for half in (kit, kit.mirrored()):
        build_fender(half.assembly("body_front_fender"))
        quarter(half)
        pillars(half)
        returns(half)
    upper(kit)
    lower(kit)
    spare(kit)
