"""Mirrored swivel buckets with shared tweed and vinyl plates (ADR 0070)."""

import math
from functools import cache

from plate_kit import Kit, add, dot, mul, norm, sub
from tool_loader import load_tool

kit = load_tool("camper_kit")
camper_plates = load_tool("camper_plates")
Material = camper_plates.camper_regions.Material
AREA = "cab_seats"
ALLOCATION = 200
RIM = "cab_seats_back_rim"
ASSEMBLIES = {RIM: 24}
X = (1, 0, 0)
DENSITY = 8
COLORS = {
    "cloth_shadow": (103, 111, 28), "cloth_dark": (125, 134, 33),
    "cloth_olive": (145, 154, 38), "cloth_chartreuse": (163, 172, 44),
    "cloth_yellow": (180, 187, 55), "cloth_light": (196, 201, 73),
    "cloth_slub": (211, 213, 102), "vinyl_shadow": (72, 76, 59),
    "vinyl_olive": (87, 92, 73), "vinyl_mid": (103, 108, 88),
    "vinyl_satin": (120, 125, 103), "vinyl_edge": (140, 144, 119),
    "piping": (161, 163, 130),
}
CLOTH = tuple(COLORS.values())[:7]
VINYL = tuple(COLORS.values())[7:12]


def upholstery(x, v, edge, rear=False):
    """Shade the side rolls and sew six channels into the centre panel."""
    x = abs(x)
    if rear:
        roll = math.exp(-((x - 5.5) / .65) ** 2)
        shade = 1 + .21 * roll - .1 * math.exp(-((x - 4.5) / .4) ** 2)
        shade -= .16 * math.exp(-((v - 2.3) / .22) ** 2)
        if edge < .24:
            shade = 1
        return tuple(round(c * shade) for c in VINYL[2])
    if edge < 1.35:
        if .63 < edge < .82:
            return COLORS["piping"]
        sheen = math.exp(-((edge - .85) / .55) ** 2)
        return VINYL[round(1.6 + 1.9 * sheen)]
    if edge < 1.52 and int(v * 3) % 2:
        return COLORS["cloth_light"]
    phase = (x / 2.35 + .5) % 1 - .5
    trough = math.exp(-(phase / .09) ** 2)
    crest = math.exp(-((abs(phase) - .3) / .19) ** 2)
    # Vary the thread light without aligning flecks along repeated diagonals.
    i, j = int(x * DENSITY), int(v * DENSITY)
    grain = ((i*31 + j*17) ^ (j*73 + i*i)) % 29
    value = 3.1 + .55 * ((i+j) % 2) + crest - 2.6 * trough
    return CLOTH[max(0, round(value + (1.2 if grain == 0 else -1.6 if grain < 3 else 0)))]


def pedestal(k):
    for y, radius, height, color in ((16.1, 3.9, .45, 0), (22.8, 4.5, .5, 0), (23.3, 4.2, .35, 3)):
        for i in range(-2, 3):
            depth = radius * 2 / 5
            z = -34.5 + depth * i
            half = radius * .52 if abs(i) == 2 else math.sqrt(radius**2 - ((abs(i)+.5)*depth)**2)
            k.box((-half, y, z-depth/2), (half, y+height, z+depth/2), VINYL[color])
    for sign in (-1, 1):
        x = sign * 6.43
        k.box((x-.1, 26.8, -30.7), (x+.1, 28.8, -28.7), VINYL[0])
    k.box((-1.65, 16.55, -36.15), (1.65, 22.8, -32.85), VINYL[2])


def pan(k, cloth):
    half, depth, center = 6.55, 6.1, -35.1
    low, high = 24.4, 27.555
    cut = 1.25

    def paint(p):
        x, _, z = p
        a, b = half - abs(x), depth - abs(z - center)
        edge = min(a, b, (a + b - cut) / math.sqrt(2))
        if a + b < cut + 1 / DENSITY:
            return None
        if z < center:
            edge = a
        return upholstery(x, z - center + depth, edge) if cloth else VINYL[1]

    y = high - .02 if cloth else low + .02
    k.flat([(x, y, center+z) for x, z in ((-half,-depth), (half,-depth), (half,depth), (-half,depth))],
           paint, axis=X, margin=0, thick=.04, res=DENSITY if cloth else 4)
    if cloth:
        # The tweed wraps over the front edge above the vinyl skirt.
        front = center - depth - .034
        k.flat([(x, y, front) for x, y in ((-5.3, high-.9), (5.3, high-.9), (5.3, high), (-5.3, high))],
               lambda p: upholstery(p[0], p[1], half-abs(p[0])), axis=X, margin=0, thick=.08, res=DENSITY)
        return
    k.box((-4.2, 23.65, -39), (4.2, low, -30), VINYL[0])

    def side(p):
        t = (p[1] - low) / (high - low)
        shade = .91 + .14 * math.sin(math.pi * t)
        return tuple(round(c * shade) for c in VINYL[2])

    # Run each chord towards +x so its local normal never needs a half turn.
    for sign in (-1, 1):
        path = [(-half, -depth+cut), (-half+cut, -depth), (half-cut, -depth), (half, -depth+cut)]
        if sign < 0:
            path.insert(0, (-half, depth-cut))
        else:
            path.append((half, depth-cut))

        def row(y):
            return [(x, y, center + sign*z) for x, z in path]
        bottom, top = row(low), row(high)
        for i in range(len(path)-1):
            k.strip(bottom[i:i+2], top[i:i+2], side, margin=0, thick=.04, res=3,
                    axis=sub(bottom[i+1], bottom[i]))
        # Close the sub-texel gap at each diagonal with an inset solid lip.
        for sx in (-1, 1):
            z = center - sign * (depth - cut/2 - .14)
            x = sx * (half - cut/2 - .14)
            tangent = norm((1, 0, sx * sign))
            normal = (-tangent[2], 0, tangent[0])
            c = (x, (low+high)/2, z)
            size = (.89, (high-low)/2-.014, .16)
            k.box(sub(c, size), add(c, size), VINYL[2], (tangent, (0,1,0), normal))
        x = sign * 5.9
        k.box((x-.62, high, -39.9), (x+.62, 28.13, -30.3), VINYL[3])


def back(k, rear):
    half, height, thickness = 6.85, 16.77, 2.35
    up = norm((0, 1, .22))
    normal = (0, -up[2], up[1])
    foot = (0, 27.48, -31.32)

    def point(x, y, z):
        return add(add(foot, (x, 0, 0)), add(mul(up, y), mul(normal, z)))

    def paint(p):
        x = p[0]
        y = dot(sub(p, foot), up)
        radius = 3.65 if y > height/2 else 1.25
        a, b = radius - half + abs(x), radius - min(y, height-y)
        edge = radius - math.hypot(max(0, a), max(0, b)) - min(0, max(a, b))
        if edge < (.15 if rear else .10):
            return None
        return upholstery(x, y, edge, rear)

    z = thickness - .02 if rear else .02
    k.flat([point(x, y, z) for x, y in ((-half,0), (half,0), (half,height), (-half,height))],
           paint, axis=X, margin=0, thick=.04, res=5 if rear else DENSITY)
    if not rear:
        return
    # Straight rails follow the back's x tilt. Only the curved corners turn in its plane.
    def rail(x, y, width, length):
        c = point(x, y, thickness/2)
        size = (width/2, length/2, thickness/2-.012)
        k.box(sub(c, size), add(c, size), VINYL[2], (X, up, normal))

    # Three tangents per corner meet the rails at half the angular step.
    step = math.pi / 8
    span = math.tan(step/2)
    bottom = 1.25 * (1-span)
    top = 3.65 * (1-span)
    for sign in (-1, 1):
        rail(sign*(half-.18), (bottom+height-top)/2, .36, height-top-bottom)
    rail(0, .18, 2*(half-bottom), .36)
    rail(0, height-.18, 2*(half-top), .36)
    k.group(RIM)
    for sx in (-1, 1):
        for sy, radius in ((-1, 1.25), (1, 3.65)):
            for i in range(3):
                angle = step * (i+1)
                dx, dy = sx * math.cos(angle), sy * math.sin(angle)
                x = sx*(half-radius) + dx*(radius-.18)
                y = (height-radius if sy > 0 else radius) + dy*(radius-.18)
                c = point(x, y, thickness/2)
                size = (.18, radius*span, thickness/2-.025-.012*(i%2))
                basis = (add(mul(X, dx), mul(up, dy)), add(mul(X, -dy), mul(up, dx)), normal)
                k.box(sub(c, size), add(c, size), VINYL[2], basis)


@cache
def _pieces() -> tuple[camper_plates.Piece, ...]:
    pieces = []
    for draw, material, *args in ((pedestal, Material.VINYL), (pan, Material.FABRIC, True),
                                  (pan, Material.VINYL, False), (back, Material.FABRIC, False),
                                  (back, Material.VINYL, True)):
        k = Kit()
        k.group(draw.__name__)
        draw(k, *args)
        for cube in k.cubes:
            for index, sign in enumerate((1, -1)):
                x, y, z = cube.center
                basis = tuple((sign*a, b, c) for a, b, c in cube.basis)
                copy = cube._replace(center=(sign*(12.5+x), y, z), basis=basis)
                pieces.append(camper_plates.Piece(copy, f"seat_{index}", material,
                                                 RIM if cube.group == RIM else None))
    return tuple(pieces)


def register_regions(registry):
    camper_plates.register(registry, AREA, _pieces())


def build() -> kit.AreaCubes:
    kit.prepare_layout()
    result = camper_plates.emit(kit.REGISTRY, AREA, _pieces())
    for bone, sign in (("seat_0", 1), ("seat_1", -1)):
        def box(x, y, z, w, h, d, color, *rotation):
            return kit.box(sign*(12.5-x), y, z, sign*(12.5-x-w), y+h, z+d, color, *rotation)

        result[bone].append(box(2.8, 23.6, -35.5, 2.4, .22, .3, "steel"))

        result[bone].extend([
            box(-6.1, 28.13, -32.8, 12.2, .16, 1, "dark_dash", [0, -7*sign, 0], [12.5*sign, 28.1, -32.3]),
            box(.7, 28.32, -33.3, 1.5, .25, 1.25, "chrome"),
            box(.9, 28.58, -33.05, 1.1, .06, .75, "black"),
        ])
    return result
