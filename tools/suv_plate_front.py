"""Front plates in the prototype frame, with shared art for mirrored fittings."""

from math import floor, hypot

import suv_plate_dims as D
import suv_plate_palette as P
from suv_plate_fender import NOSE_Z, hood_wall
from suv_plate_shape import dir24

ALLOCATION = 180
ASSEMBLIES = {
    "front_grille": 88,
    "front_scoop": 16,
    "front_bumper": 15,
    "front_skid": 0,
    "front_winch": 0,
    "front_fog": 10,
    "front_tow": 4,
}
C = P.PAINT
HEAD, RADIUS = D.HEADLIGHT_OPENING
Z = D.GRILLE_Z
X_AXIS = (1, 0, 0)


def plate(kit, name, points, colour, pass_="fixed", **options):
    paint = colour if callable(colour) else lambda p: colour
    options.setdefault("res", 1.5 if pass_ == "paint" else 2.5)
    kit.flat(points, paint, pass_=pass_, region="front." + name, **options)


def solid(kit, assembly, colour):
    region = assembly + ".solid." + "_".join(map(str, colour))
    return kit.assembly(assembly).pass_("fixed").region(region)


def face(z, left, right, low, high):
    return [(left, low, z), (right, low, z), (right, high, z), (left, high, z)]


def row(w, y, z):
    return [(-w, y, z), (w, y, z)]


def join(a, b):
    return [a[0], a[1], b[1], b[0]]


TOP = row(hood_wall(NOSE_Z), D.hood_y(NOSE_Z), NOSE_Z)
BROW = row(*D.GRILLE_BROW)
CHIN = row(*D.GRILLE_CHIN)
FOOT = row(*D.GRILLE_FOOT)


def slots(p):
    x, y, _ = p
    # Eight five-column frames and seven opaque webs keep the openings separate.
    column = floor((x + D.GRILLE_HALF) * 47 / (2 * D.GRILLE_HALF)) % 6
    line = floor((y - D.GRILLE_BOTTOM) * 22 / 7.04)
    end = line in (0, 21)
    edge = column in (0, 4)
    if column == 5 or (end and edge):
        return P.LINER
    if not end and not edge:
        return None
    return P.RIM_HI if y > 21.8 else P.VENT_TRIM


def grille(k):
    k.assembly("front_grille")
    plate(k, "brow", join(TOP, BROW), C["roll"], "paint")
    plate(k, "chin", join(CHIN, FOOT), C["shadow"], "paint", margin=0)
    plate(k, "mesh", face(D.GRILLE_MESH_Z, -7.75, 7.75, D.GRILLE_BOTTOM, D.GRILLE_TOP),
          lambda p: P.SEAL if (floor(p[0] * 3) + floor(p[1] * 3)) % 2 else (10, 12, 15))
    plate(k, "slots", face(Z, -D.GRILLE_HALF, D.GRILLE_HALF, D.GRILLE_BOTTOM, D.GRILLE_TOP),
          slots, res=3, axis=X_AXIS, margin=0)
    plate(k, "upperRail", join(BROW, row(*D.GRILLE_EDGE[0], Z)), C["side"], "paint", thick=0.09)
    plate(k, "lowerRail", join(CHIN, row(*D.GRILLE_EDGE[-1], Z)), C["lower"], "paint",
          axis=X_AXIS, margin=0, thick=0.09)


def distance(p):
    return hypot(p[0] - HEAD[0], p[1] - HEAD[1])


def ring(r, z):
    scale = r / dir24(1)[0]
    return [(HEAD[0] + x * scale, HEAD[1] + y * scale, z)
            for x, y in map(dir24, range(1, 24, 2))]


def surround(k):
    k.assembly("front_grille")
    outer = [BROW[0], *((-x, y, Z) for x, y in D.GRILLE_EDGE), CHIN[0]]
    back = [TOP[0], *((-x, y, D.GRILLE_BACK_Z) for x, y in D.GRILLE_RETURN), FOOT[0]]
    for i in range(len(outer) - 1):
        a, b, c, d = outer[i], outer[i+1], back[i+1], back[i]
        if 0 < i < 5:
            plate(k, f"return{i}", [a, b, c, d], C["lower"], "paint",
                  axis=(-0.65, 0, 2.48), res=3, margin=0)
            continue
        plate(k, f"returnA{i}", [a, b, c], C["lower"], "paint")
        plate(k, f"returnB{i}", [a, c, d], C["lower"], "paint")

    def inside(y):
        return (-D.GRILLE_HALF, y, Z)

    a, b = D.CHEEK_SEAM
    upper = [inside(a[1]), inside(D.GRILLE_TOP), *outer[1:4], a]
    grid = dict(res=3, axis=X_AXIS, margin=0)
    plate(k, "socket", upper, lambda p: C["side"] if distance(p) >= RADIUS and p[0] < a[0] else None,
          "paint", **grid, thick=0.08)
    plate(k, "recess", upper, lambda p: None if distance(p) < RADIUS or p[0] < a[0] else P.LAMP_BUCKET,
          **grid, thick=0.15)
    k.quad(inside(a[1]), a, b, inside(b[1]), lambda p: P.LAMP_BUCKET,
           **grid, pass_="fixed", region="front.innerCheek", thick=0.1)
    plate(k, "cheek", [a, *outer[3:6], b], C["side"], "paint", axis=(1.1, -1.3, 0),
          res=3, margin=0, thick=0.17)
    plate(k, "lowerLip", [outer[5], inside(D.GRILLE_BOTTOM), inside(b[1]), b],
          C["lower"], "paint", **grid, thick=0.12)

    # Mask the lens corners near the lens plane to prevent parallax at oblique angles.
    plate(k, "cornerFill", face(*D.LENS_MASK), lambda p: None if distance(p) < RADIUS else P.SEAL, **grid)
    sleeve, mouth, crest, lip = [ring(*section) for section in D.BEZEL]
    for i in range(12):
        j = (i + 1) % 12
        for name, start, end, colour in (("bore", sleeve, mouth, P.SEAL),
                                         ("rim", mouth, crest, P.CHROME),
                                         ("roll", crest, lip, P.CHROME_DARK)):
            axis = (start[j][0] - start[i][0], start[j][1] - start[i][1], 0)
            plate(k, f"{name}{i}", [start[i], start[j], end[j], end[i]], colour, res=3, axis=axis, margin=0)


def inlet(p):
    x, y, _ = p
    if abs(x) > 5.85 or y < 25.77:
        return P.HOUSING
    return P.HUB if abs(abs(x) - 2.15) < 0.17 else P.SEAL


def scoop(k):
    k.assembly("front_scoop")
    sections = [row(*section) for section in D.SCOOP]
    for i in range(4):
        surface = join(sections[i], sections[i+1])
        if i == 1:
            plate(k, f"scoop{i}", surface, inlet)
        else:
            plate(k, f"scoop{i}", surface, lambda p: C["roll"] if abs(p[0]) > 5.95 else C["top"], "paint")
    for side in (k, k.mirrored()):
        foot = [(x if i in (0, 4) else x - D.SCOOP_FLARE, D.hood_y(z), z)
                for i, ((x, _, z), _) in enumerate(sections)]
        for i in range(4):
            a, b = sections[i][0], sections[i+1][0]
            plate(side, f"slopeA{i}", [a, b, foot[i+1]], C["side"], "paint")
            plate(side, f"slopeB{i}", [a, foot[i+1], foot[i]], C["side"], "paint")
        plate(side, "extractor", D.EXTRACTOR,
              lambda p: P.HOUSING if abs(p[0] + 10) > 0.68 or floor(p[2] * 3) % 3 == 0 else P.VENT)


def control(p):
    x, y, _ = p
    if abs(x) < 0.95 + (y - 16.4) * 0.4 / 1.1 and abs(y - 16.95) < 0.55:
        return (158, 34, 32)
    return P.HOUSING


def fairlead(p):
    x, y, _ = p
    d = hypot(max(0, abs(x) - 1.98), y - 14)
    if hypot(abs(x) - 3.5, y - 14) < 0.3 or d < 0.46:
        return P.SEAL
    return P.CHROME_DARK if d < 0.75 else P.HOUSING


def bumper(k):
    k.assembly("front_bumper")
    rows = [row(*section) for section in D.BUMPER]
    colours = (P.HOUSING, P.HUB, P.FLARE_BLACK, P.VENT, P.LINER)
    for i, colour in enumerate(colours):
        plate(k, f"bumper{i}", join(rows[i], rows[i+1]), colour)
    plate(k, "crossmember", join(rows[0], rows[5]), P.LINER)
    k.assembly("front_skid")
    skid = [row(*section) for section in D.SKID]
    for i in range(3):
        plate(k, f"skid{i}", join(skid[i], skid[i+1]),
              lambda p, i=i: P.VENT if i == 0 and p[1] > 11.45 - max(0, abs(p[0]) - 6) * 0.24 else P.FLARE_BLACK)

    solid(k, "front_winch", P.HOUSING).box(*D.WINCH_BASE, P.HOUSING)
    solid(k, "front_winch", P.FLARE_BLACK).box(*D.WINCH_CASE, P.FLARE_BLACK)
    plate(k, "control", face(*D.WINCH_CONTROL), control, res=6, margin=0)
    solid(k, "front_winch", P.HOUSING).box(*D.FAIRLEAD_BASE, P.HOUSING)
    plate(k, "fairlead", face(*D.FAIRLEAD), fairlead)
    solid(k, "front_winch", P.HUB).bar(*D.WINCH_BAR, P.HUB)


def wing_paint(p):
    x, y, _ = p
    edge = min(16.3 - y, y - 12 - max(0, -x - 15) * 0.6, 18.6 + x)
    if edge < 0.55:
        return P.HOUSING
    if edge < 0.95:
        return P.SEAL
    return P.VENT if (floor(x * 3) + floor(y * 3)) % 2 else P.LINER


def fog(p):
    x, y, _ = p
    d = hypot(x - D.FOG_CENTRE[0], y - D.FOG_CENTRE[1])
    if d < 0.5:
        return P.LED
    if d < 0.8:
        return P.LED_DIM
    if d < 0.98:
        return P.SEAL
    if d < 1.16:
        return P.CHROME_DARK
    return P.HOUSING if y > 15.2 else P.FLARE_BLACK


def wing(k):
    k.assembly("front_bumper")
    rim = [D.wing_front(x, y) for x, y in D.WING]
    back = [(-x, y, D.WING_BACK_Z) for x, y in D.WING]
    for i in range(len(rim)):
        j = (i + 1) % len(rim)
        plate(k, f"wingEdge{i}", [rim[i], rim[j], back[j], back[i]], P.HOUSING if i == 0 else P.FLARE_BLACK)
    plate(k, "wingBack", back, P.LINER)
    plate(k, "wing", rim, wing_paint)
    k.assembly("front_fog")
    pod = D.FOG_POD
    base = [D.wing_front(-x, y) for x, y, _ in pod]
    for i in range(4):
        j = (i + 1) % 4
        plate(k, f"pod{i}", [pod[i], pod[j], base[j], base[i]], P.HOUSING if i == 0 else P.VENT)
    plate(k, "fog", pod, fog, res=6, margin=0)
    hook = D.TOW_HOOK
    for i in range(3):
        width = 0.56 - i * 0.04
        solid(k, "front_tow", P.VENT_TRIM).bar(hook[i], hook[i+1], width, width, P.VENT_TRIM)


def build(kit) -> None:
    grille(kit)
    scoop(kit)
    bumper(kit)
    for side in (kit, kit.mirrored()):
        surround(side)
        wing(side)
