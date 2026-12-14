"""Ivory fridge with alpha-cut doors and a hollow cabinet (ADR 0123)."""

import math
from functools import cache

from plate_kit import Kit, add, cross, mul, sub
from tool_loader import load_tool

kit = load_tool("camper_kit")
camper_plates = load_tool("camper_plates")
Material = camper_plates.camper_regions.Material

AREA = "fridge"
ALLOCATION = 250
ASSEMBLIES: dict[str, int] = {}

FRIDGE_HINGE = [8.3, 0, -23.3]
FRIDGE_X = (9.0, 22.4)
FRIDGE_Y = (16.0, 49.0)
FRIDGE_Z = (-23.5, -8.5)
FRAME_X = FRIDGE_X[0] + .04
FRAME_DENSITY = 5
# The 3 px floor hides the wheel-arch hump and preserves the decor slot surface.
BACK_LINER = (21.9, 19.0, -22.9, 22.4, 48.0, -9.1)
BOTTOM_PANEL = (9.0, 16.0, -22.9, 22.4, 19.0, -9.1)
DIVIDER = (9.0, 35.0, -22.9, 21.9, 36.0, -9.1)
TOP_DOOR = (35.8, 48.8, 39.66)
BOTTOM_DOOR = (16.5, 35.2, 31.74)
DOOR_Z = (-23.3, -8.6)
DOORS = (("fridge_top_door", TOP_DOOR, 2.05, (2.0,)),
         ("fridge_bottom_door", BOTTOM_DOOR, 0.5, (3.0, 9.0)))
IVORY = kit.PALETTE["ivory"]
WHITE = kit.PALETTE["white"]
X = (1, 0, 0)


def shade(color, factor):
    return tuple(min(255, round(c * factor)) for c in color[:3])


def inset(y, z, low, high, front, rear, radius, bottom):
    """Signed distance inside a rounded rectangle, with smaller lower corners."""
    r = radius if y > (low + high) / 2 else bottom
    a = r - min(y - low, high - y)
    b = r - min(z - front, rear - z)
    return r - math.hypot(max(0, a), max(0, b)) - min(0, max(a, b))


def face(k, x, low, high, front, rear, paint, res=2, thick=.04):
    k.flat([(x, low, front), (x, low, rear), (x, high, rear), (x, high, front)],
           paint, axis=(0, 0, 1), margin=0, thick=thick, res=res)


def band(k, x0, x1, path, paint):
    # Keeping local x along the extrusion makes each chord a single x rotation.
    def row(x):
        return [(x, y, z) for y, z in path]
    k.strip(row(x0), row(x1), paint, axis=X, margin=0, thick=.04, res=2)


def rim(k, x0, x1, path, width):
    """The path follows the outside of the bend, with the solid lip on its inside."""
    for i, ((y, z), (yy, zz)) in enumerate(zip(path, path[1:])):
        length = math.hypot(yy - y, zz - z)
        tangent = (0, (yy - y) / length, (zz - z) / length)
        outward = cross(X, tangent)
        center = sub(((x0 + x1) / 2, (y + yy) / 2, (z + zz) / 2), mul(outward, width / 2))
        # Adjacent lips overlap inside the bend. Stagger their end caps to avoid z-fighting.
        half = ((x1 - x0) / 2 - .002 * (i % 4), length / 2, width / 2)
        k.box(sub(center, half), add(center, half), IVORY, (X, tangent, outward))


def arc(y, z, radius, start, direction=1):
    # Four tangents split the turn into five equal bends including both straight sides.
    radius /= math.cos(math.radians(9))
    for i in range(5):
        angle = math.radians(start + direction * (9 + i * 18))
        yield y + radius * math.sin(angle), z + radius * math.cos(angle)


def shell(k):
    x0, x1 = FRIDGE_X
    low, high = FRIDGE_Y
    front, rear = FRIDGE_Z
    well = next(h for h in kit.wheel_well_holes() if x0 < h[0] < x1 and h[2] < front < h[5])
    arch_x, arch_y = well[0], well[4]
    radius = 2.2
    shoulder = high - radius

    crown = [(arch_y, front), *arc(shoulder, front + radius, radius, 180, -1),
             *arc(shoulder, rear - radius, radius, 90, -1), (low, rear)]
    # Keep the wall-side caps clear of the outer face of the back liner.
    rim(k, x0, x1 - .01, crown[::-1], .32)
    rim(k, x0, arch_x, [(arch_y, front), (low, front)], .32)
    band(k, x0, arch_x, [(low + .02, front), (low + .02, rear)], lambda p: IVORY)
    band(k, arch_x, x1, [(low + .02, well[5]), (low + .02, rear)], lambda p: IVORY)


def frame(p):
    _, y, z = p
    edge = inset(y, z, *FRIDGE_Y, *FRIDGE_Z, 2.2, .5)
    if edge < .2 and y > FRIDGE_Y[0] + .5:
        return None
    for low, high in ((BOTTOM_PANEL[4], DIVIDER[1]), (DIVIDER[4], BACK_LINER[4])):
        opening = inset(y, z, low, high, BACK_LINER[2], BACK_LINER[5], .7, .25)
        # Leave one texel over the liner so its thin edges stay behind the frame.
        if opening > 1 / FRAME_DENSITY:
            return None
    if BACK_LINER[2] <= z <= BACK_LINER[5] and (y < BOTTOM_PANEL[4] or DIVIDER[1] <= y < DIVIDER[4]):
        return WHITE
    return IVORY


def back_liner(k):
    x, low, front, _, high, rear = BACK_LINER
    # The back of the liner is visible through the window behind the curtain.
    thickness = BACK_LINER[3] - x
    def liner(p):
        edge = min(p[1] - low, high - p[1], p[2] - front, rear - p[2])
        return shade(WHITE, .91 if edge < .5 else 1)

    face(k, x + thickness / 2, low, high, front, rear, liner, 3, thickness)


def inner_walls(k):
    x, low, front, _, high, rear = BACK_LINER
    for z in (front, rear):
        band(k, FRAME_X, x, [(low, z), (high, z)], lambda p: IVORY)
    band(k, FRAME_X, x, [(high, front), (high, rear)], lambda p: IVORY)


def interior_panels(k):
    x, _, front, _, _, rear = BACK_LINER
    aisle = FRAME_X
    for panel in (BOTTOM_PANEL, DIVIDER):
        y = panel[4] - .02
        band(k, aisle, x, [(y, front), (y, rear)],
             lambda p: shade(WHITE, .92 if p[0] < aisle + .5 else 1))
    band(k, aisle, x, [(DIVIDER[1]+.02, front), (DIVIDER[1]+.02, rear)], lambda p: WHITE)


def door(k, dimensions, radius, liner):
    low, high, handle = dimensions
    front, rear = DOOR_Z

    outline = [*arc(high-radius, rear-radius, radius, 0),
               *arc(high-radius, front+radius, radius, 90),
               *arc(low+.5, front+.5, .5, 180), *arc(low+.5, rear-.5, .5, 270)]
    outline.append(outline[0])
    density = 5 if liner else 8
    # Keep a texel only when its whole footprint fits inside every chord.
    # The solid rim fills the remaining fraction of a texel at the silhouette.
    half_y = (high - low) / (2 * math.ceil((high - low) * density))
    half_z = (rear - front) / (2 * math.ceil((rear - front) * density))
    planes = []
    for (y, z), (yy, zz) in zip(outline, outline[1:]):
        dy, dz = yy - y, zz - z
        planes.append((dz, -dy, y * dz - z * dy + abs(dz) * half_y + abs(dy) * half_z))

    panel_top = min(high - 1, handle + 3.1)

    def paint(p):
        _, y, z = p
        if any(a * y + b * z < limit - 1e-8 for a, b, limit in planes):
            return None
        if liner:
            edge = inset(y, z, low, high, front, rear, radius, .5)
            return shade(WHITE, .84 if edge < .45 else 1.04 if edge < .8 else 1)
        panel = inset(y, z, low + 1, panel_top, -19.8, -9.65, 1.15, 1.15)
        bevel = max(0, 1 - abs(panel) * density / 1.5)
        light = min(y - low - 1, -9.65 - z) - min(panel_top - y, z + 19.8)
        return shade(IVORY, 1 + bevel * .025 * max(-1, min(1, light)))

    face(k, 8.96 if liner else 8.31, low, high, front, rear, paint, density)
    if liner:
        return
    rim(k, 8.295, 9, outline, .30)


def bin_parts(k, y):
    k.box((8.98, y, -22), (10.1, y+.18, -10), WHITE)
    for z in (-22, -10.2):
        k.box((8.98, y+.18, z), (10.1, y+1.35, z+.2), WHITE)
    face(k, 10.08, y+.18, y+1.35, -21.8, -10.2,
         lambda p: shade(WHITE, 1.06 if p[1] > y+1 else .89 if p[1] < y+.6 else 1))


@cache
def _pieces() -> tuple[camper_plates.Piece, ...]:
    pieces = []

    def add(bone, material, draw, *args):
        k = Kit()
        k.group(draw.__name__)
        draw(k, *args)
        pieces.extend(camper_plates.Piece(c, bone, material) for c in k.cubes)

    add("body", Material.LACQUER, shell)
    add("body_cutout", Material.LACQUER, face, FRAME_X, *FRIDGE_Y, *FRIDGE_Z, frame, FRAME_DENSITY)
    add("body", Material.STONE, back_liner)
    add("body", Material.LACQUER, inner_walls)
    add("body", Material.STONE, interior_panels)
    for bone, dimensions, radius, bins in DOORS:
        add(bone, Material.LACQUER, door, dimensions, radius, False)
        add(bone, Material.STONE, door, dimensions, radius, True)
        for offset in bins:
            add(bone, Material.STONE, bin_parts, dimensions[0] + offset)
    return tuple(pieces)


def register_regions(registry):
    camper_plates.register(registry, AREA, _pieces())


def hardware(color, *bounds):
    cube = kit.box(*bounds, color)
    # Keep filtering inside the original palette swatch, including its MER finish.
    for face_uv in cube["uv"].values():
        face_uv["uv"] = [v + .5 for v in face_uv["uv"]]
        face_uv["uv_size"] = [0, 0]
    return cube


def build() -> kit.AreaCubes:
    kit.prepare_layout()
    result = camper_plates.emit(kit.REGISTRY, AREA, _pieces())
    result.add("body", hardware("chrome", 8.4, 35.2, -23.2, 9, 35.8, -8.8))
    for bone, (_, _, y), _, _ in DOORS:
        result[bone].extend([
            hardware("chrome", 8.04, y-.48, -11.3, 8.29, y+.48, -9.45),
            hardware("steel", 7.98, y-.30, -11.12, 8.04, y+.30, -9.62),
            hardware("chrome", 7.68, y-.17, -13.85, 7.98, y+.11, -10.2),
            hardware("rim", 7.65, y+.11, -13.85, 7.96, y+.20, -10.2),
            hardware("chrome", 7.6, y-.24, -14.23, 7.91, y+.24, -13.85),
        ])
    return result
