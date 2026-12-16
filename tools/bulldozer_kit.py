"""Bulldozer palette and cube builders in the +x right build frame."""

import json
import math

from tool_loader import load_tool

AreaCubes = load_tool("area_cubes").AreaCubes
cube_ops = load_tool("cube_ops")

PALETTE = {
    "yellow": (236, 178, 22, 255),
    "yellow_dark": (204, 150, 14, 255),
    "louver": (168, 120, 10, 255),
    "yellow_light": (246, 204, 70, 255),
    "black": (24, 24, 26, 255),
    "frame": (38, 38, 40, 255),
    "under": (30, 28, 24, 255),
    "shoe": (66, 62, 54, 255),
    "grouser": (92, 88, 78, 255),
    "link": (120, 116, 104, 255),
    "steel": (158, 158, 152, 255),
    "bolt": (60, 60, 58, 255),
    "chrome": (214, 216, 218, 255),
    "rubber": (20, 20, 20, 255),
    # Lamp lenses: alpha 0, so the emissive material lights them fully while the headlights are on
    # and the plain entity material, which ignores alpha, shows them unlit (ADR 0020).
    "lens": (236, 236, 218, 0),
    "red": (196, 28, 28, 255),
    "amber": (240, 140, 30, 0),
    "orange": (238, 150, 34, 255),
    "hole": (78, 52, 12, 255),
    "seat": (44, 46, 50, 255),
    "seat_fabric": (78, 82, 90, 255),
    "interior": (92, 94, 98, 255),
    "interior_dark": (58, 60, 64, 255),
    "liner": (156, 156, 152, 255),
    "headliner": (170, 164, 150, 255),  # the warm gray felt of the owner's cab photos
    "screen": (52, 92, 112, 255),
    "screen_bright": (120, 176, 196, 255),
    "button": (230, 190, 40, 255),
    "belt": (236, 96, 32, 255),
    "bronze": (184, 128, 62, 255),
    "cord": (214, 200, 150, 255),
    "glass": (120, 164, 174, 96),
}
SLOTS = list(PALETTE)


def face(color):
    return {"uv": [SLOTS.index(color), 0], "uv_size": [1, 1]}


def box(x0, y0, z0, x1, y1, z1, color, rotation=None, pivot=None):
    origin, size = cube_ops.ordered_extent(x0, y0, z0, x1, y1, z1)
    c = {
        "origin": [round(value, 3) for value in origin],
        "size": [round(value, 3) for value in size],
        "uv": {f: face(color) for f in ("north", "south", "east", "west", "up", "down")},
    }
    if rotation:
        c["rotation"] = rotation
        c["pivot"] = pivot
    return c


def painted(plates, color) -> list:
    cubes = []
    for plate in plates:
        end = tuple(a + b for a, b in zip(plate.origin, plate.size))
        cubes.append(box(*plate.origin, *end, color, plate.rotation, plate.pivot))
    return cubes


def mirrored(cube):
    """The cube reflected through x = 0, in the build frame."""
    c = json.loads(json.dumps(cube))
    c["origin"][0] = -(cube["origin"][0] + cube["size"][0])
    if "pivot" in c:
        c["pivot"][0] = -c["pivot"][0]
        rx, ry, rz = c["rotation"]
        c["rotation"] = [rx, -ry, -rz]
    return c


def both(cubes):
    """The cubes on the right side plus their mirror images on the left."""
    return [*cubes, *[mirrored(c) for c in cubes]]


def bar(p, q, x0, x1, thick, color, offset=0.0, trim=0.0):
    """A bar of the given thickness from p to q, both (z, y), spanning x0..x1. offset moves it
    along the left-hand normal of p->q; trim shortens it at both ends."""
    dz, dy = q[0] - p[0], q[1] - p[1]
    length = math.hypot(dz, dy)
    nz, ny = -dy / length, dz / length
    cz, cy = (p[0] + q[0]) / 2 + nz * offset, (p[1] + q[1]) / 2 + ny * offset
    half = length / 2 - trim
    angle = math.degrees(math.atan2(dy, dz))
    return box(x0, cy - thick / 2, cz - half, x1, cy + thick / 2, cz + half, color,
               [round(angle, 3), 0, 0], [round((x0 + x1) / 2, 3), round(cy, 3), round(cz, 3)])


STEPS_16 = tuple(i * 22.5 for i in range(8))
STEPS_8 = tuple(i * 45.0 for i in range(4))


def disc(axis, cx, cy, cz, r, depth, color, steps=STEPS_16):
    """A disc of 2 * len(steps) sides made of bars turned about its normal ('x', 'y', or 'z')."""
    n = 2 * len(steps)
    long, short = 2 * r, 2 * r * math.tan(math.pi / n)
    out = []
    for a in steps:
        if axis == "x":
            out.append(box(cx, cy - short / 2, cz - long / 2, cx + depth, cy + short / 2, cz + long / 2, color, [a, 0, 0], [cx, cy, cz]))
        elif axis == "y":
            out.append(box(cx - long / 2, cy, cz - short / 2, cx + long / 2, cy + depth, cz + short / 2, color, [0, a, 0], [cx, cy, cz]))
        else:
            out.append(box(cx - long / 2, cy - short / 2, cz, cx + long / 2, cy + short / 2, cz + depth, color, [0, 0, a], [cx, cy, cz]))
    return out


def corner_bar(x0, z0, x1, z1, y0, y1, thick, color, offset=0.0):
    """A vertical panel from (x0, z0) to (x1, z1) in plan, turned about y."""
    dx, dz = x1 - x0, z1 - z0
    length = math.hypot(dx, dz)
    nx, nz = dz / length, -dx / length
    cx, cz = (x0 + x1) / 2 + nx * offset, (z0 + z1) / 2 + nz * offset
    # mirror_x negates y turns along with x, so a turn written here carries +z toward +x in this
    # build frame.
    angle = math.degrees(math.atan2(dx, dz))
    return box(cx - thick / 2, y0, cz - length / 2, cx + thick / 2, y1, cz + length / 2, color,
               [0, round(angle, 3), 0], [round(cx, 3), round((y0 + y1) / 2, 3), round(cz, 3)])


def trapezoid(front_half, side_half, z0, z1, z_end, y0, y1, color, step=0.5):
    """A slab that widens from front_half at z0 to side_half at z1 in rows, then runs on to z_end."""
    out, z = [], z0
    while z < z1 - 1e-6:
        z2 = min(z + step, z1)
        w = front_half + (side_half - front_half) * ((z + z2) / 2 - z0) / (z1 - z0)
        out.append(box(-w, y0, z, w, y1, z2, color))
        z = z2
    out.append(box(-side_half, y0, z1, side_half, y1, z_end, color))
    return out
