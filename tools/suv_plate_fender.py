"""Front-left fender: deck, nose with the lamp housing, the flare swept along the tyre arch (black lip,
body-colour band and rolled top), the wheel well liner and the rear panel with the vent.

The arch (side elevation of the opening edge) is the frozen export's, smoothed into a dense polyline. The
flare is swept along it in a few spans; each facet of a span is one plate whose outline follows the dense
curve, so the lip and the band edges stay smooth curves instead of rows of small rotated plates.
Left side is -x; `ax` below is |x|.
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import suv_plate_palette as P
from plate_kit import lerp, seg_dist
from suv_plate_shape import curve_normals, curve_y, mix, monotone_curve, nearest_index, plane_error

S = -1
RES = 3  # close-range density (front fenders and arches)


def side_x(ax):
    return S * ax


# Opening edge [z, y], front to rear: the frozen arch with its straight front leg run down to the lamp
# housing floor (y 19.5) and its rear leg ending on the sill.
ARCH_CTRL = (
    (-40.21, 19.5),
    (-38.15, 22.05),
    (-37.24, 22.59),
    (-36.65, 22.76),
    (-28.85, 22.76),
    (-26.1, 21.89),
    (-25.4, 21.12),
    (-24.95, 20.5),
    (-19.35, 12.52),
)
ARCH = monotone_curve(ARCH_CTRL, 0.3)
NORMALS = curve_normals(ARCH)

NOSE_Z = -43.35
NOSE_AX = 20.2  # outer face of the nose and lamp housing
BODY_AX = 18.0  # body side plane, flush with the door skin
HOUSING_FLOOR = 19.5
LAMP_TOP = 22.55  # lamp housing top: body colour above, black housing below
DOOR_Z = -15.5
SILL_Y = 12.4
SHUT_Y = 25.2  # hood shut line along the side, top of the fender's rear panel
COWL_Z = -22.3


def hood_wall(z):
    return 13.85 + ((15.3 - 13.85) * (z + 43.39)) / (-22.3 + 43.39)


# Deck height (|x| <= BODY_AX): low at the nose, flat over the wheel, rising to the shut line at the cowl
# (photos 04_side_left, 06_front_3q_left_b, 21_fender_top: the frozen deck dropped with the flare here).
DECK = (
    (-43.35, 23.0),
    (-36.65, 23.9),
    (-28.85, 23.9),
    (COWL_Z, SHUT_Y),
)


def deck_y(z):
    return lerp(DECK, z)


# Flare stations along the arch and the section at each: lip edge |x|, bulge (d, |x|), crest (d, |x|), root.
# d is the distance from the opening edge along the arch normal. The bulge peaks over the wheel centre
# (photos 02_front, 06_front_3q_left_b, 20_fender_parts: the frozen flare was a flat band at |x| 20.5).
STATIONS = (
    {"z": -40.21, "lip": 20.3, "bulge": (0.32, 20.38), "crest": (1.1, 20.3)},
    {"z": -38.15, "lip": 20.42, "bulge": (0.32, 20.52), "crest": (1.2, 20.38), "root": 20.38},
    {"z": -37.3, "lip": 20.6, "bulge": (0.32, 20.68), "crest": (1.32, 20.42), "root": 20.42},
    {"z": -36.65, "lip": 20.7, "bulge": (0.32, 20.78), "crest": (1.4, 20.45), "root": BODY_AX},
    {"z": -32.2, "lip": 20.8, "bulge": (0.32, 20.88), "crest": (1.45, 20.5), "root": BODY_AX},
    {"z": -28.85, "lip": 20.7, "bulge": (0.32, 20.78), "crest": (1.45, 20.45), "root": BODY_AX},
    {"z": -27.4, "lip": 20.65, "bulge": (0.32, 20.72), "crest": (1.48, 20.4), "rootD": 1.75},
    {"z": -26.1, "lip": 20.6, "bulge": (0.32, 20.67), "crest": (1.5, 20.35), "rootD": 2.0},
    {"z": -24.95, "lip": 20.55, "bulge": (0.34, 20.62), "crest": (1.5, 20.3), "rootD": 2.3},
    {"z": -19.35, "lip": 20.45, "bulge": (0.34, 20.52), "crest": (1.5, 20.2), "rootD": 2.3},
)
IDX = [nearest_index(ARCH, s["z"]) for s in STATIONS]


def section(i):
    """Section values at dense arch vertex i, interpolated between the stations around it."""
    k = 0
    while k + 2 < len(IDX) and i > IDX[k + 1]:
        k += 1
    a = STATIONS[k]
    b = STATIONS[k + 1]
    t = (i - IDX[k]) / (IDX[k + 1] - IDX[k])
    return k, t, a, b


def at(i, d, ax):
    z, y = ARCH[i]
    nz, ny = NORMALS[i]
    return (side_x(ax), y + ny * d, z + nz * d)


def row(i, name):
    _, t, a, b = section(i)
    if name == "lip":
        return at(i, 0, mix(a["lip"], b["lip"], t))
    key = "bulge" if name == "bulge" else "crest"
    return at(i, mix(a[key][0], b[key][0], t), mix(a[key][1], b[key][1], t))


def root_of(i, s):
    """Root of the rolled top: on the deck over the front and the crown, on the body side plane down the rear
    leg."""
    z, y = ARCH[i]
    nz, ny = NORMALS[i]
    crest = (y + ny * s["crest"][0], z + nz * s["crest"][0])
    if "root" in s:
        return (side_x(s["root"]), deck_y(crest[1]), crest[1])
    return at(i, s["rootD"], BODY_AX)


def root(i):
    k, t, a, b = section(i)
    if k == 0:
        return root_of(i, b) if t >= 1 else row(i, "crest")
    p = root_of(i, a)
    q = root_of(i, b)
    return (mix(p[0], q[0], t), mix(p[1], q[1], t), mix(p[2], q[2], t))


def row_of(i, name):
    return root(i) if name == "root" else row(i, name)


# A facet that twists (the rolled top turns from upright on the front leg to flat over the crown) is cut
# across into shorter plates until each is close to planar. Cutting across keeps every seam short and square
# to the texture rows; a diagonal cut would leave a long stair-stepped crease between two differently lit
# triangles.
TWIST = 0.05


def facet(kit, i0, i1, inner, outer, paint, region, pass_):
    """One facet of the flare between two section rows over a span."""
    pts = [row_of(i, inner) for i in range(i0, i1 + 1)]
    pts += [row_of(i, outer) for i in range(i1, i0 - 1, -1)]
    if plane_error(pts) > TWIST and i1 - i0 >= 2:
        mid = (i0 + i1) // 2
        facet(kit, i0, mid, inner, outer, paint, f"{region}.a", pass_)
        facet(kit, mid, i1, inner, outer, paint, f"{region}.b", pass_)
        return
    kit.flat(pts, paint, res=RES, pass_=pass_, region=region)


def band(kit, span, inner, outer, paint, region, pass_):
    facet(kit, IDX[span], IDX[span + 1], inner, outer, paint, region, pass_)


def solid(colour):
    return lambda p: colour


def build_fender(kit):
    kit.group("body")
    kit.area("fender_fl")

    # Flare: black lip, body-colour band, rolled top (none on the front leg, where the nose covers it).
    for span in range(len(STATIONS) - 1):
        band(kit, span, "lip", "bulge", solid(P.FLARE_BLACK), f"fender.flare.lip.{span}", "fixed")
        band(kit, span, "bulge", "crest", solid(P.PAINT["side"]), f"fender.flare.band.{span}", "paint")
        # No rolled top on the front leg and the first part of the bend: there the deck runs out to the crest
        # and the nose side closes the face below it.
        if span >= 2:
            z = STATIONS[span]["z"]
            shade = P.PAINT["top"] if z < -28.8 else P.PAINT["roll"] if z < -26 else P.PAINT["lower"]
            band(kit, span, "crest", "root", solid(shade), f"fender.flare.top.{span}", "paint")

    # Foot of the flare's rear leg, closed where it meets the sill.
    i = IDX[-1]
    foot = [row_of(i, n) for n in ("lip", "bulge", "crest", "root")]
    kit.flat([*foot, (side_x(BODY_AX), foot[0][1], foot[0][2])], solid(P.FLARE_BLACK), res=RES, pass_="fixed",
             region="fender.flare.foot")

    # Wheel well liner: one plate per span between the lip and the inner wall, on chords lifted clear of the
    # opening edge so no chord dips below the lip.
    inner_ax = 14.6
    for span in range(len(STATIONS) - 1):
        i0 = IDX[span]
        i1 = IDX[span + 1]
        z0, y0 = ARCH[i0]
        z1, y1 = ARCH[i1]
        length = math.sqrt((z1 - z0) * (z1 - z0) + (y1 - y0) * (y1 - y0))
        lift = 0
        for i in range(i0 + 1, i1):
            # Height of the curve above the chord, along the chord's normal.
            z, y = ARCH[i]
            h = (-(z - z0) * (y1 - y0) + (y - y0) * (z1 - z0)) / length
            if h > lift:
                lift = h
        nz = -(y1 - y0) / length
        ny = (z1 - z0) / length
        d = lift + 0.06
        pa = (y0 + ny * d, z0 + nz * d)
        pb = (y1 + ny * d, z1 + nz * d)
        lip_a = STATIONS[span]["lip"]
        lip_b = STATIONS[span + 1]["lip"]
        kit.flat(
            [
                (side_x(lip_a), pa[0], pa[1]),
                (side_x(inner_ax), pa[0], pa[1]),
                (side_x(inner_ax), pb[0], pb[1]),
                (side_x(lip_b), pb[0], pb[1]),
            ],
            solid(P.LINER), res=2.5, pass_="fixed", region=f"fender.liner.{span}",
        )
    # Inner wall of the wheel well (the frozen export showed body colour here; the photos show black).
    pts = [(side_x(inner_ax), y + 0.3, z) for z, y in ARCH]
    # Bottom edge rises to the front so no wall shows under the lamp housing, ahead of the tyre.
    pts.extend([(side_x(inner_ax), 11.0, ARCH[-1][0]), (side_x(inner_ax), 11.0, -31.5), (side_x(inner_ax), 18.2, ARCH[0][0])])
    kit.flat(pts[::-1], solid(P.LINER), res=2.5, pass_="fixed", region="fender.liner.wall")

    # Deck: a sloped nose part to the crown start, the flat crown, and the rear part rising to the cowl. Each
    # is planar: the deck height depends on z only, linearly within each part.
    i_s1 = IDX[1]
    i_s2 = IDX[3]
    i_s4 = IDX[5]
    z1 = root(i_s1)[2]
    front = [root(i) for i in range(i_s1 + 1, i_s2 + 1)]
    z_a = front[-1][2]
    kit.flat(
        [
            (side_x(hood_wall(NOSE_Z)), deck_y(NOSE_Z), NOSE_Z),
            (side_x(NOSE_AX), deck_y(NOSE_Z), NOSE_Z),
            (side_x(NOSE_AX), deck_y(z1), z1),
            *front,
            (side_x(hood_wall(z_a)), deck_y(z_a), z_a),
        ],
        solid(P.PAINT["top"]), res=RES, pass_="paint", region="fender.deck.nose",
    )
    edge = [root(i) for i in range(i_s2, i_s4 + 1)]
    z_b = edge[-1][2]
    kit.flat(
        [*edge, (side_x(hood_wall(z_b)), deck_y(z_b), z_b), (side_x(hood_wall(z_a)), deck_y(z_a), z_a)],
        solid(P.PAINT["top"]), res=RES, pass_="paint", region="fender.deck.crown",
    )
    kit.flat(
        [
            (side_x(BODY_AX), deck_y(z_b), z_b),
            (side_x(hood_wall(z_b)), deck_y(z_b), z_b),
            (side_x(hood_wall(COWL_Z)), SHUT_Y, COWL_Z),
            (side_x(BODY_AX), SHUT_Y, COWL_Z),
        ],
        solid(P.PAINT["top"]), res=RES, pass_="paint", region="fender.deck.rear",
    )

    # Rear panel on the body side plane, from the flare's root back to the door shut line.
    pts = []
    for i in range(i_s4, IDX[-1] + 1):
        r = root(i)
        pts.append((side_x(BODY_AX), r[1], r[2]))
    last = pts[-1]
    pts.extend([(side_x(BODY_AX), SILL_Y, last[2]), (side_x(BODY_AX), SILL_Y, DOOR_Z - 0.1),
                (side_x(BODY_AX), SHUT_Y, DOOR_Z - 0.1)])
    pts.append((side_x(BODY_AX), SHUT_Y, COWL_Z))

    def shut(p):
        return P.PAINT["seam"] if SHUT_Y - p[1] < 0.18 or p[2] > DOOR_Z - 0.28 else P.PAINT["side"]

    kit.flat(pts, shut, res=RES, pass_="paint", region="fender.panel")

    # Vent: black insert with a mesh corner and a bronze trim along its rear edge (drawn, not built).
    outline = (
        (-26.6, 24.75),
        (-19.2, 24.75),
        (-18.75, 24.35),
        (-20.9, 21.05),
        (-21.5, 20.65),
        (-23.6, 20.65),
        (-26.6, 23.6),
    )
    rear = (outline[1], outline[2], outline[3], outline[4])

    def vent_paint(p):
        z = p[2]
        y = p[1]
        d = math.inf
        for i in range(len(rear) - 1):
            d = min(d, seg_dist(z, y, rear[i], rear[i + 1]))
        if d < 0.22:
            return P.VENT_TRIM
        mesh = z < -22.2 and y < 23.4 and z > -25.6
        if mesh:
            u = math.floor((z + 40) * 3)
            v = math.floor((y - 10) * 3)
            return P.VENT_MESH if (u + v) % 2 == 0 else P.VENT
        return P.VENT

    kit.flat([(side_x(BODY_AX + 0.05), y, z) for z, y in outline], vent_paint, res=4, pass_="fixed",
             region="fender.vent")

    # Nose: body-colour lip over the lamp, black lamp housing face, side faces and the housing floor.
    hw = hood_wall(NOSE_Z)
    zf = NOSE_Z
    kit.flat(
        [
            (side_x(hw), deck_y(zf), zf),
            (side_x(NOSE_AX), deck_y(zf), zf),
            (side_x(NOSE_AX), LAMP_TOP, zf),
            (side_x(hw), LAMP_TOP, zf),
        ],
        solid(P.PAINT["roll"]), res=RES, pass_="paint", region="fender.nose.lip",
    )
    kit.flat(
        [
            (side_x(hw), LAMP_TOP, zf + 0.05),
            (side_x(NOSE_AX), LAMP_TOP, zf + 0.05),
            (side_x(NOSE_AX), HOUSING_FLOOR, zf + 0.05),
            (side_x(hw), HOUSING_FLOOR, zf + 0.05),
        ],
        solid(P.HOUSING), res=RES, pass_="fixed", region="fender.nose.housing",
    )
    # Side of the nose, from the nose to the front leg of the flare.
    crest_front = [row(i, "crest") for i in range(IDX[1], IDX[0] - 1, -1)]
    z_top = crest_front[0][2]
    upper = [
        (side_x(NOSE_AX), deck_y(zf), zf),
        (side_x(NOSE_AX), deck_y(z_top), z_top),
        *[(side_x(NOSE_AX), p[1], p[2]) for p in crest_front if p[1] >= LAMP_TOP],
    ]
    z_lamp = curve_y([(p[1], p[2]) for p in crest_front][::-1], LAMP_TOP)
    upper.extend([(side_x(NOSE_AX), LAMP_TOP, z_lamp), (side_x(NOSE_AX), LAMP_TOP, zf)])
    kit.flat(upper, solid(P.PAINT["side"]), res=RES, pass_="paint", region="fender.nose.side")
    lower = [
        (side_x(NOSE_AX), LAMP_TOP, zf),
        (side_x(NOSE_AX), LAMP_TOP, z_lamp),
        *[(side_x(NOSE_AX), p[1], p[2]) for p in crest_front if p[1] < LAMP_TOP],
        (side_x(NOSE_AX), HOUSING_FLOOR, ARCH[0][0]),
        (side_x(NOSE_AX), HOUSING_FLOOR, zf),
    ]
    kit.flat(lower, solid(P.HOUSING), res=RES, pass_="fixed", region="fender.nose.housing_side")
    z_back = ARCH[0][0]
    kit.flat(
        [
            (side_x(hw), HOUSING_FLOOR, zf),
            (side_x(NOSE_AX), HOUSING_FLOOR, zf),
            (side_x(NOSE_AX), HOUSING_FLOOR, z_back),
            (side_x(hw), HOUSING_FLOOR, z_back),
        ],
        solid(P.HOUSING), res=2.5, pass_="fixed", region="fender.nose.floor",
    )
