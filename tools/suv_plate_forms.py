"""Flight mounts, underwater propulsion and opaque cabin closures."""

import math

from plate_kit import add, cross, mul, norm, sub
import suv_plate_dims as d

ALLOCATION = 150
ASSEMBLIES = dict(forms_arms=10, forms_discs=18, forms_sub_arms=10, forms_props=4, forms_seals=6, forms_hatch=0)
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
        plate(kit, name, [(d.glass_x(y) + d.SEAL_INSET, y, z) for z, y in points], tint, axis=(0, 0, 1))


def build(kit) -> None:
    side(kit, "l")
    side(kit.mirrored(), "r")
    part(kit, "windows_sealed", "seals")
    plate(kit, "screen", [(x, y, d.screen_z(y) + d.SCREEN_INSET) for x, y in d.SCREEN_SEAL], tint)
    part(kit, "rear_glass", "hatch")
    plate(kit, "hatch", d.HATCH, lambda p: tuple(c + p[1] - 27 for c in (30, 41, 53)), thick=0.09)
