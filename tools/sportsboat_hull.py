"""Build the sports boat shell and bow lamps in model pixels."""

import sys
from inspect import signature
from itertools import product
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plate_kit import Kit, add, both, cross, dot, in_poly, length, lerp, mirror_x, mul, norm, sub
from sportsboat_hull_form import CHINE, CREASE, KEEL, NOSE_Z, RAIL, STEM, TUNNEL, UNDER, section, side
from sportsboat_palette import C, HELM_C

# Side photo outline with the lettering omitted.
SWOOSH = side(((378, 710), (500, 672), (620, 637), (800, 606), (950, 590),
               (1150, 581), (1385, 581), (1150, 594), (950, 608), (820, 632),
               (720, 662), (860, 685), (1000, 694), (1350, 697), (1100, 707), (700, 712)))

LAMP_Z = 52
LAMP_RAIL_DROP = 1.5
LAMP_SIZE = (3.0, 1.2, 0.3)
LAMP_CLEARANCE = 0.015


def lamp_geometry(stations, half_size):
    y = lerp(RAIL, LAMP_Z) - LAMP_RAIL_DROP
    origin = (0, y, LAMP_Z)
    reach = length(half_size)
    facets = []
    default_thickness = signature(Kit.flat).parameters["thick"].default

    class FlankFacets(Kit):
        def flat(self, points, paint, **options):
            a, b, c = points[:3]
            normal = norm(cross(sub(b, a), sub(c, a)))
            half_thickness = options.get("thick", default_thickness) / 2
            # Kit.flat centers each plate on its input polygon.
            offset = mul(normal, half_thickness if normal[0] > 0 else -half_thickness)
            facets.append(([add(point, offset) for point in points], normal))

    flank = FlankFacets()
    for z0, z1 in zip(stations, stations[1:]):
        if z0 <= LAMP_Z + reach and z1 >= LAMP_Z - reach:
            a, b = section(z0), section(z1)
            flank.quad(a["C"], b["C"], b["R"], a["R"], None)

    def project_to_flank(point):
        for polygon, normal in facets:
            x = point[0] + dot(sub(polygon[0], point), normal) / normal[0]
            hit = (x, point[1], point[2])
            if all(dot(cross(sub(q, p), sub(hit, p)), normal) >= 0
                   for p, q in zip(polygon, polygon[1:] + polygon[:1])):
                return hit
        raise ValueError(f"Lens footprint misses the bow flank: {point}")

    def basis(outward):
        forward = norm(cross(outward, (0, 1, 0)))
        return forward, cross(forward, outward), outward

    def back_corners(axes):
        forward, up, outward = axes
        width, height, depth = half_size
        back = sub(origin, mul(outward, depth))
        return [add(back, add(mul(forward, u), mul(up, v)))
                for u, v in product((-width, width), (-height, height))]

    # Fit the averaged footprint edges, then resample with the tilted lens.
    axes = basis((1, 0, 0))
    for _ in range(2):
        a, b, c, d = map(project_to_flank, back_corners(axes))
        up = add(sub(b, a), sub(d, c))
        forward = add(sub(c, a), sub(d, b))
        axes = basis(norm(cross(up, forward)))

    # The convex ridge between the flank triangles can touch the outer face after centering.
    shifts = [project_to_flank(p)[0] - p[0] for p in back_corners(axes)]
    x = (min(shifts) + max(shifts)) / 2 + LAMP_CLEARANCE
    return (x, y, LAMP_Z), axes


def flank_paint(p):
    return C["blue"] if in_poly(p[2], p[1], SWOOSH) else C["black"]


def solid(color):
    return lambda _: color


def upper_paint(p):
    crease = lerp(CREASE, p[2]) + max(0, p[2] - 14) * 0.12
    return C["blueLight"] if p[1] > crease else C["blue"]


def build(kit):
    kit.group("hull")
    aft_z = (-60, -58.6, -57.4, -56.6, -54.5, -53.6, -51.5, -49.3, -47)
    main_z = (-47, -44.8, -42.7, -40.4, -38.2, -35.9, -33.7, -30.3, -26.9,
              -23.5, -20, -14, -7, 0, 7, 14, 20, 26, 31, 36, 40, 44, 47, 50, *NOSE_Z)

    def build_flank(stations, mirror):
        for z0, z1 in zip(stations, stations[1:]):
            a, b = section(z0), section(z1)

            def quad(p0, p1, paint, res):
                kit.quad(mirror(a[p0]), mirror(b[p0]), mirror(b[p1]), mirror(a[p1]), paint, res=res)

            quad("K", "C", solid(C["bottom"]), 4)
            quad("C", "R", flank_paint, 6)
            quad("R", "D", upper_paint, 6 if z0 < 40 else 9)
            kit.bar(mirror(a["R"]), mirror(b["R"]), 0.55, 0.55, C["chrome"])
            # End the spray strake before it would show beside the rub rail.
            if z1 <= 56.8:
                kit.bar(mirror(a["C"]), mirror(b["C"]), 0.45, 0.45, C["black"])

    for stations in (aft_z, main_z):
        both(lambda mirror: build_flank(stations, mirror))

    stem = section(STEM)
    tip = (0, stem["R"][1], STEM + 0.12)
    kit.flat([stem["K"], stem["C"], stem["R"], mirror_x(stem["R"]), mirror_x(stem["C"])],
             flank_paint, res=8, bleed=0.02)
    both(lambda mirror: kit.bar(mirror(stem["R"]), tip, 0.55, 0.55, C["chrome"]))

    # Close the transom under the swim platform and the stern end of the overhang.
    transom_z = -47
    transom_x = section(transom_z)["C"][0]
    keel = (0, lerp(KEEL, transom_z), transom_z)
    chine = (transom_x, lerp(CHINE, transom_z), transom_z)
    top = (transom_x, max(lerp(UNDER, transom_z), lerp(TUNNEL, transom_z)), transom_z)
    kit.flat([keel, chine, top, mirror_x(top), mirror_x(chine)], solid(C["bottom"]))
    stern = section(-60)
    kit.flat([stern["K"], stern["C"], stern["R"], stern["D"], mirror_x(stern["D"]),
              mirror_x(stern["R"]), mirror_x(stern["C"])], solid(C["blue"]))

    kit.group("headlights")
    half_size = mul(LAMP_SIZE, 0.5)
    center, axes = lamp_geometry(main_z, half_size)

    def add_lamp(mirror):
        mirrored_center = mirror(center)
        kit.box(sub(mirrored_center, half_size), add(mirrored_center, half_size), HELM_C["white"],
                basis=tuple(map(mirror, axes)))

    both(add_lamp)
