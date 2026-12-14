"""Flight mounts, underwater propulsion and opaque cabin closures."""

import math

from plate_edges import edge_bar
from plate_kit import add, cross, dot, mul, norm, sub
import suv_plate_dims as d

ALLOCATION = 150
ASSEMBLIES = dict(forms_arms=10, forms_discs=18, forms_sub_arms=10, forms_props=4, forms_seals=18, forms_hatch=0)
STEEL = (72, 76, 82)
BAND = (38, 44, 52)


def part(kit, bone, assembly):
    kit.assembly("forms_" + assembly).group(bone)


def plate(kit, region, points, paint, **options):
    options.setdefault("res", 2.5)
    kit.flat(points, paint, region="forms." + region, margin=0, **options)


def beam(kit, name, root, end):
    span = abs(end[0])
    length = span - abs(root[0])
    axis = norm(sub(end, root))
    u = mul(norm(cross(axis, (0, 1, 0))), d.BEAM_RADIUS)
    v = mul(cross(u, axis), d.BEAM_ASPECT)

    def profile(p):
        return [add(p, delta) for delta in (add(u, v), sub(v, u), mul(add(u, v), -1), sub(u, v))]

    def finish(p):
        distance = span + p[0]
        if distance < 1.4 or 3 < distance < 3.6 or distance > length - 2.4:
            return BAND
        if distance < 2 or length - 4.4 < distance < length - 3.4:
            return (155, 167, 177)
        return STEEL

    a, b = profile(root), profile(end)
    for i in range(4):
        j = (i + 1) % 4
        plate(kit, name + str(i), [a[i], a[j], b[j], b[i]], finish, axis=axis)
    plate(kit, name + "End", b, lambda p: BAND)


def disc(kit, z):
    r, count = d.DISC_RADIUS, 9

    def point(x, depth):
        return (-d.FLIGHT_SPAN + x, d.DISC_Y, z + depth)

    def glow(p):
        radius = math.hypot(p[0] + d.FLIGHT_SPAN, p[2] - z)
        if radius < 1.5:
            return (217, 248, 255)
        if radius < 3.6:
            return (99, 201, 255)
        return (41, 121, 238) if radius < 4.2 else (147, 230, 255)

    # Lit texels cannot use cutouts. Inset both ends by half a chord so
    # the inscribed outermost rectangles retain a nonzero width.
    edges = [r * ((2 * i + 1) / (count + 1) - 1) for i in range(count + 1)]
    for i, (a, b) in enumerate(zip(edges, edges[1:])):
        w = math.sqrt(r * r - max(a * a, b * b))
        plate(kit, "disc" + str(i), [point(-w, a), point(w, a), point(w, b), point(-w, b)],
              glow, axis=(1, 0, 0), pass_="lit", bleed=0)


def propeller(kit, pivot):
    x, y, z = pivot

    def face(offset, r):
        return [(x - offset, y + a, z + b) for a, b in ((-r, -r), (r, -r), (r, r), (-r, r))]

    def blades(p):
        _, h, w = p
        r = math.hypot(h - y, w - z)
        if r > 4.22:
            return None
        if r < 1.15:
            return (177, 117, 48)
        angle = math.atan2(w - z, h - y) - 0.21 * r
        chord = math.sin(4 * angle)
        if math.cos(4 * angle) < -0.22 + 0.37 * (r - 2.45) ** 2:
            return None
        if chord > 0.62:
            return (255, 219, 138)
        return (154, 93, 43) if chord < -0.55 else (214, 170, 82)

    def boss(p):
        r = math.hypot(p[1] - y, p[2] - z)
        if r > 1.2:
            return None
        if r < 0.43:
            return BAND
        return (179, 122, 49) if r < 0.72 else (236, 196, 110)

    plate(kit, "blades", face(d.PROP_OFFSET, d.PROP_RADIUS), blades, res=4)
    plate(kit, "boss", face(d.PROP_OFFSET + d.BOSS_OFFSET, d.BOSS_RADIUS), boss, res=4)


def tint(p):
    t = (p[1] - 27) / 11
    return (30 + 21 * t, 61 + 38 * t, 103 + 56 * t, 255)


def sill_bar(kit, name, foot, head, span):
    # Align the tile with the rake. At 16 texels/px the half-diagonal is
    # under 0.045 px, so even the lowest opaque corner stays above the sill.
    def finish(p):
        return tint(p) if p[1] >= foot[1] + 0.045 else None

    # The adjacent rectangle covers the perpendicular end at the roof.
    axis = norm(sub(head, foot))
    across = sub(span, mul(axis, dot(span, axis)))
    plate(kit, name, [foot, head, add(head, across), add(foot, span)], finish,
          axis=axis, res=16, bleed=0, thick=0.15)


def side_seal(kit, name, points):
    def point(z, y):
        return (d.glass_x(y) + d.SEAL_INSET, y, z)

    (left, bottom), (right, _), (_, top), (_, shoulder) = points
    # Allow for the downward shift when projecting along the glass normal.
    bottom -= 0.04
    if name == "front":
        # Extend the pane rake to the sill and hide the three joins behind it.
        (z0, y0), (z1, y1) = d.DOOR_PANES[0][:2]
        slope = (z1 - z0) / (y1 - y0)
        bottom -= 0.06
        left = z0 + slope * (bottom - y0) - 0.1
        end = left + slope * (top - bottom)
        sill_bar(kit, "front.rake", point(left, bottom), point(end, top),
                 (0, 0, (end - left) / 3 + 0.1))
        for i in range(3):
            z = left + (end - left) * (i + 1) / 3
            y = bottom + (top - bottom) * (i + 1) / 3
            stop = right if i == 2 else z + (end - left) / 3 + 0.05
            plate(kit, f"front.{i}", [point(z, bottom), point(stop, bottom),
                                     point(stop, y), point(z, y)], tint,
                  axis=(0, 0, 1), thick=0.12 if i != 1 else 0.09)
    else:
        plate(kit, name, [point(left, bottom), point(right, bottom),
                          point(right, shoulder), point(left, shoulder)], tint, axis=(0, 0, 1))
        edge_bar(kit, point(right, top), point(left, shoulder),
                 sub(point(left, bottom), point(left, shoulder)), 0.5, tint,
                 region=f"forms.{name}.top", res=2.5, thick=0.15)


def screen_seal(kit):
    def point(x, y):
        return (x, y, d.screen_z(y) + d.SCREEN_INSET)

    (left, bottom), (right, _), (upper_right, top), (upper_left, _) = d.SCREEN_SEAL
    # Extend below the sill to include the normal projection of the aperture.
    bottom -= 0.2
    plate(kit, "screen", [point(upper_left, bottom), point(upper_right, bottom),
                          point(upper_right, top), point(upper_left, top)], tint)
    for name, x, upper in (("left", left, upper_left), ("right", right, upper_right)):
        foot = point(x + math.copysign(0.03, x), bottom)
        sill_bar(kit, "screen." + name, foot, point(upper, top), (-math.copysign(1.3, x), 0, 0))


def side(kit, suffix):
    flight_x = -d.FLIGHT_SPAN
    for axle in ("f", "r"):
        corner = axle + suffix
        pivot = d.WHEEL_CENTRES["wheel_" + axle + "l"]
        _, y, z = pivot
        part(kit, "arm_" + corner, "arms")
        beam(kit, "flight", d.ARM_ROOTS["arm_" + axle + "l"], (flight_x, y, z))
        r = d.SPINDLE_RADIUS
        kit.region("forms.spindle").box((flight_x-r, d.FOLDED_Y-d.SPINDLE_DROP, z-r),
                                       (flight_x+r, y, z+r), STEEL)
        part(kit, "glow_" + corner, "discs")
        disc(kit, z)
        if axle == "r":
            sub_x = -d.SUB_SPAN
            part(kit, "sub_arm_" + corner, "sub_arms")
            beam(kit, "dive", d.SUB_ARM_ROOTS["sub_arm_rl"], (sub_x, y, d.SHAFT_Z))
            r = d.SHAFT_RADIUS
            kit.region("forms.shaft").box((sub_x-r, y-r, d.SHAFT_Z),
                                         (sub_x+r, y+r, d.SUB_Z+d.PROP_OFFSET), STEEL)
            part(kit, "prop_" + corner, "props")
            propeller(kit, pivot)

    part(kit, "windows_sealed", "seals")
    for name, points in d.SIDE_SEALS.items():
        side_seal(kit, name, points)


def build(kit) -> None:
    side(kit, "l")
    side(kit.mirrored(), "r")
    part(kit, "windows_sealed", "seals")
    screen_seal(kit)
    part(kit, "rear_glass", "hatch")
    plate(kit, "hatch", d.HATCH, lambda p: tuple(c + p[1] - 27 for c in (30, 41, 53)), thick=0.09)
