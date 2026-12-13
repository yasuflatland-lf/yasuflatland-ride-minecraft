"""Plate-built scooter engine and exhaust in source coordinates."""

import math
from functools import partial
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plate_kit as plates
from tool_loader import load_tool

kit = load_tool("scooter_kit")
atlas = load_tool("scooter_atlas")
adapter = load_tool("scooter_plates")
export = load_tool("plate_export")

BONE = "body"
ALLOCATION: int = 130
ASSEMBLIES: dict[str, int] = {
    "engine_casting": 20,
    "engine_fan": 30,
    "engine_kick": 8,
    "engine_muffler": 37,
    "engine_header": 35,
}

THICKNESS = .04
COVER_RECESS = .065
HIDDEN_DENSITY = 4
OUTLINE_DENSITY = 24
PIPE_DENSITY = 17
RIM_JOIN_OVERLAP = .018
CAST = (179, 187, 183)
FIN = (38, 42, 42)
STEEL = (57, 60, 62)
CRANK = ((8.65, 4.02), (8.8, 4.62), (9.25, 4.85), (9.65, 4.81),
         (9.82, 5.09), (10.22, 5.02), (10.48, 4.58), (11.7, 4.54),
         (12.85, 4.28), (13.12, 3.9), (12.91, 3.31), (12.31, 2.91),
         (11.92, 2.82), (11.7, 3.16), (10.22, 3.23), (8.85, 3.61))
CASE_CENTER = (11.0, 3.95)
CASE_SCALE = .92
CASE_X = (1.4, 2.78)
BOSSES = ((12.15, 3.82, .44), (9.25, 4.15, .29), (9.98, 4.88, .17),
          (11.98, 3.0, .18))
BOLTS = ((9.05, 3.72), (10.1, 3.45), (12.62, 3.48), (12.8, 4.05))

FAN_CENTER = (10.65, 5.25)
FAN_X = (1.55, 2.75)
FAN_RADII = (1.38, 1.15)
FAN_SIDES = 15
FAN_SLOTS = 20
CYLINDER_POSITION = (2.15, 5.72, 9.02)
CYLINDER_TILT = .52
CYLINDER_CORE = ((-.4, -.4, -.48), (.4, .97, .48))
CYLINDER_HEAD = ((-.43, .96, -.49), (.43, 1.09, .49))
FIN_COUNT = 7
FIN_HALF_X = .56
FIN_HALF_Z = .62
FIN_START_Y = -.3
FIN_STEP = .19
FIN_THICKNESS = .07
FLANGE = ((1.84, 5.88, 8.4), (2.62, 6.24, 8.75))
FLANGE_STUD = ((1.85, 5.98, 8.32), (1.99, 6.14, 8.46))
FLANGE_STUD_X = (0, .61)

KICK_POINTS = ((2.65, 3.65, 10.0), (2.95, 3.7, 8.85), (3.22, 3.98, 7.7),
               (3.46, 4.55, 6.55), (3.6, 5.02, 5.9), (3.85, 5.03, 5.7))
KICK_SIZE = .18
KICK_PAD = ((3.35, 4.84, 5.35), (4.35, 5.26, 6.03))
KICK_ENDS = (((3.28, 4.82, 5.32), (3.39, 5.28, 6.06)),
             ((4.31, 4.82, 5.32), (4.42, 5.28, 6.06)))

KIDNEY = ((-1.6, 4.6), (0, 4.9), (1.0, 5.42), (1.22, 6.13), (.61, 6.88),
          (-1.15, 7.75), (-1.6, 9.8), (-2.15, 10.8), (-3.2, 10.5),
          (-3.78, 9.03), (-3.85, 7.6), (-3.32, 5.54))
PAN_CENTER = (-1.25, 7.65)
PAN_RINGS = ((3.65, .82), (4.33, 1), (5.04, .80))
PAN_SEAM_Y = 4.33
MOUNTS = ((6.5, 5.9), (9.8, 6.25))
MOUNT_X = (-2.57, -2.43)
MOUNT_HALF_Z = .22
MOUNT_BOTTOM = 4.77
MOUNT_BOLT_Y = (5.12, 5.29)
MOUNT_BOLT_HALF_Z = .08
MOUNT_FOOT_X = (-2.88, -2.12)
MOUNT_FOOT_HALF_Z = .24

HEADER_POINTS = ((2.25, 6.1, 8.65), (2.65, 5.45, 7.9), (2.8, 4.9, 6.75),
                 (2.7, 4.85, 5.2), (2.2, 4.95, 4.5), (1.25, 5.2, 4.55),
                 (.45, 5.5, 6.1), (.2, 4.8, 6.45))
PIPE_RADIUS = .28
PIPE_SWELL = .16
OUTLET_CENTER = (-2.65, 4.18)
OUTLET_Z = (10.35, 11.15)
OUTLET_END = (*OUTLET_CENTER, max(OUTLET_Z))
OUTLET_RADIUS = .15
OUTLET_DENSITY = 19


def _shade(color, factor):
    return tuple(round(channel * factor) for channel in color)


def _circle(radius, sides):
    return [(radius * math.cos(math.tau * i / sides), radius * math.sin(math.tau * i / sides))
            for i in range(sides)]


def _profile(points, center, scale):
    return [tuple(c + (p - c) * scale for p, c in zip(point, center)) for point in points]


def _side_ring(x, outline):
    return [(x, y, z) for z, y in outline]


def _rim(mesh, a, b, paint, density=OUTLINE_DENSITY, overlap=0):
    draw = partial(mesh.quad, paint=paint, res=density, thick=THICKNESS,
                   margin=overlap, bleed=.5 / density + overlap, density_limit=OUTLINE_DENSITY)
    for i, start in enumerate(a):
        j = (i + 1) % len(a)
        if overlap:
            draw(start, a[j], b[j], b[i])
            continue
        # Parallel cap seams follow the plate bounds. Extend along those seams
        # by less than half a texel to close the joins between rim plates.
        axis = plates.sub(a[j], start)
        join = plates.mul(plates.norm(axis), RIM_JOIN_OVERLAP)
        draw(plates.sub(start, join), plates.add(a[j], join),
             plates.add(b[j], join), plates.sub(b[i], join), axis=axis)


def _cap(mesh, ring, paint, axis, density=OUTLINE_DENSITY):
    mesh.flat(ring, paint, res=density, thick=THICKNESS, margin=0,
              bleed=.5 / density if density == OUTLINE_DENSITY else 0,
              axis=axis, density_limit=density)


def _inner_cover(mesh, x, outline, center, color):
    # The visible lip masks the coarse edge of the recessed cover behind it.
    opening = _profile(outline, center, .63)
    cover = _profile(outline, center, .85)
    _cap(mesh, _side_ring(x, outline),
         lambda p: None if plates.in_poly(p[2], p[1], opening) else color,
         (0, 0, 1))
    _cap(mesh, _side_ring(x + COVER_RECESS, cover), lambda _: color, (0, 0, 1), HIDDEN_DENSITY)


def _case_face(point):
    _, y, z = point
    color = _shade(CAST, .79 + .19 * (y - 2.9) / 2.2)
    for bz, by, radius in BOSSES:
        distance = math.hypot(z - bz, y - by) / radius
        if distance < 1:
            return _shade(color, .97 if distance > .85 else 1.035)
    for bz, by in BOLTS:
        if math.hypot(z - bz, y - by) < .115:
            return FIN if abs(y - by - (z - bz) / 2) < .034 else CAST
    if 3.68 < y < 4.43 and 8.93 < z < 9.91:
        rib = (z - 8.95 - .18 * (y - 3.68) / .75) % .25
        if rib < .07:
            return _shade(CAST, 1.08)
    return color


def _casting(mesh):
    outline = CRANK[::-1]
    back = _side_ring(CASE_X[0], outline)
    face = _side_ring(CASE_X[1], _profile(outline, CASE_CENTER, CASE_SCALE))
    _rim(mesh, face, back, lambda p: _shade(CAST, .77 + .17 * (p[1] - 2.8) / 2.3))
    _inner_cover(mesh, CASE_X[0], outline, CASE_CENTER, _shade(CAST, .75))
    _cap(mesh, face[::-1], _case_face, (0, 0, 1))
    mesh.box((1.3, 2.88, 11.8), (2.35, 3.14, 12.65), CAST)


def _fan_face(point):
    _, y, z = point
    h, v = (z - FAN_CENTER[0]) / FAN_RADII[1], (y - FAN_CENTER[1]) / FAN_RADII[1]
    radius = math.hypot(h, v)
    slot = abs(math.sin(math.atan2(v, h) * FAN_SLOTS / 2))
    if .42 < radius < .85 and slot < .55:
        return _shade(FIN, .7 + .2 * radius)
    if radius < .24:
        return _shade(CAST, 1.04 if radius < .19 else .69)
    return _shade(CAST, .88 + .11 * v)


def _fan(mesh):
    back_outline, face_outline = [[(FAN_CENTER[0] + z, FAN_CENTER[1] + y)
                                   for z, y in _circle(radius, FAN_SIDES)]
                                  for radius in FAN_RADII]
    back = _side_ring(FAN_X[0], back_outline)
    face = _side_ring(FAN_X[1], face_outline)
    _rim(mesh, face, back, lambda p: _shade(FIN, .73 + .12 * (p[1] - 4) / 2.6))
    _inner_cover(mesh, FAN_X[0], back_outline, FAN_CENTER, FIN)
    _cap(mesh, face[::-1], _fan_face, (0, 0, 1))


def _cylinder(mesh):
    sin, cos = math.sin(CYLINDER_TILT), math.cos(CYLINDER_TILT)
    basis = ((1, 0, 0), (0, cos, -sin), (0, sin, cos))

    def cylinder_box(bounds, color):
        center = plates.mul(plates.add(*bounds), .5)
        shifted = CYLINDER_POSITION
        for axis, distance in zip(basis, center, strict=True):
            shifted = plates.add(shifted, plates.mul(axis, distance))
        half = plates.mul(plates.sub(bounds[1], bounds[0]), .5)
        mesh.box(plates.sub(shifted, half), plates.add(shifted, half), color, basis)

    cylinder_box(CYLINDER_CORE, FIN)
    cylinder_box(CYLINDER_HEAD, CAST)
    for i in range(FIN_COUNT):
        y = FIN_START_Y + i * FIN_STEP
        cylinder_box(((-FIN_HALF_X, y, -FIN_HALF_Z),
                      (FIN_HALF_X, y + FIN_THICKNESS, FIN_HALF_Z)), CAST)
    mesh.box(*FLANGE, FIN)
    for dx in FLANGE_STUD_X:
        mesh.box(*(plates.add(p, (dx, 0, 0)) for p in FLANGE_STUD), CAST)


def _kick(result):
    mesh = plates.Kit()
    for a, b in zip(KICK_POINTS, KICK_POINTS[1:]):
        mesh.bar(a, b, KICK_SIZE, KICK_SIZE, CAST)
    for bounds in KICK_ENDS:
        mesh.box(*bounds, CAST)
    for source in mesh.cubes:
        cube, _ = export.convert(source, (1, 1, 1))
        cube["uv"] = atlas.faces("chrome")
        result.add(BONE, cube, "engine_kick")
    result.add(BONE, kit.box(*KICK_PAD, atlas.faces("rubber")), "engine_kick")


def _pan_skin(point):
    x, y, z = point
    if abs(y - PAN_SEAM_Y) < .055:
        return _shade(STEEL, 1.25)
    return _shade(STEEL, .72 + .27 * (y - 3.65) / 1.39 + .07 * (x + z - 5) / 6)


def _pipe_rings(points, sizes, sides):
    rings = []
    for i, (point, radius) in enumerate(zip(points, sizes, strict=True)):
        a, b = points[max(0, i-1)], points[min(len(points)-1, i+1)]
        tangent = plates.norm(plates.sub(b, a))
        u = plates.norm(plates.cross((0, 1, 0), tangent))
        v = plates.cross(tangent, u)
        rings.append([plates.add(point, plates.add(plates.mul(u, rx), plates.mul(v, ry)))
                      for rx, ry in _circle(radius, sides)])
    return rings


def _muffler(mesh):
    bottom, middle, top = [[(x, y, z) for x, z in _profile(KIDNEY, PAN_CENTER, scale)]
                           for y, scale in PAN_RINGS]
    _rim(mesh, middle, bottom, _pan_skin)
    _rim(mesh, top, middle, _pan_skin)
    _cap(mesh, bottom, _pan_skin, (0, 0, 1))
    _cap(mesh, top[::-1], _pan_skin, (0, 0, 1))
    outlet = [(*OUTLET_CENTER, z) for z in OUTLET_Z]
    start, end = _pipe_rings(outlet, (OUTLET_RADIUS, OUTLET_RADIUS), 6)
    _rim(mesh, start, end, lambda _: STEEL, OUTLET_DENSITY)
    _cap(mesh, end, lambda _: FIN, (1, 0, 0))


def _mount_face(index, top_y):
    width = math.floor(2 * MOUNT_HALF_Z * OUTLINE_DENSITY)
    height = math.floor((top_y - MOUNT_BOTTOM) * OUTLINE_DENSITY)

    def pixel(u, v):
        z = abs((2 * (u + .5) / width - 1) * MOUNT_HALF_Z)
        y = top_y - (v + .5) / height * (top_y - MOUNT_BOTTOM)
        if z < MOUNT_BOLT_HALF_Z and MOUNT_BOLT_Y[0] < y < MOUNT_BOLT_Y[1]:
            color = _shade(CAST, 1.12 if y > MOUNT_BOLT_Y[1] - .045 else .91)
        else:
            color = FIN
        return (*color, 255)

    name = f"engine_mount_bolt_{index}"
    if name not in atlas.REGISTRY._regions:
        atlas.register(name, width, height, atlas.Material.CUTOUT, pixel)
    return atlas.face(name)


def _mounts(result):
    foot = plates.Kit()
    for i, (z, top_y) in enumerate(MOUNTS):
        bolt = _mount_face(i, top_y)
        flat = atlas.face(bolt.region, 0, 0, 1, 1)
        faces = {side: bolt if side in ("east", "west") else flat for side in atlas.FACE_NAMES}
        result.add(BONE, kit.box((MOUNT_X[0], MOUNT_BOTTOM, z - MOUNT_HALF_Z),
                                 (MOUNT_X[1], top_y, z + MOUNT_HALF_Z), faces), "engine_muffler")
        foot.box((MOUNT_FOOT_X[0], 4.74, z - MOUNT_FOOT_HALF_Z),
                 (MOUNT_FOOT_X[1], 4.87, z + MOUNT_FOOT_HALF_Z), CAST)
    adapter.add_plates(result, BONE, foot.cubes, atlas.Material.CUTOUT, "engine_muffler", "engine_mount_foot")


def _header(mesh):
    sizes = [PIPE_RADIUS + PIPE_SWELL * math.sin(math.pi * i / (len(HEADER_POINTS) - 1))
             for i in range(len(HEADER_POINTS))]
    rings = _pipe_rings(HEADER_POINTS, sizes, 5)
    joint_origin = HEADER_POINTS[0]
    joint_axis = plates.norm(plates.sub(HEADER_POINTS[1], joint_origin))
    chrome = atlas.REGISTRY._regions["chrome"]

    def paint(point):
        along = plates.dot(plates.sub(point, joint_origin), joint_axis)
        if .11 < along < .33:
            radial_y = point[1] - joint_origin[1] - along * joint_axis[1]
            row = int((radial_y / PIPE_RADIUS + 1) * chrome.height / 2)
            return chrome.pixel(0, max(0, min(chrome.height - 1, row)))
        return _shade(STEEL, .85 + .15 * (point[1] - 4))

    for a, b in zip(rings, rings[1:]):
        # Consecutive swept sections meet at a bend. Cover the sub-texel gap
        # from projecting the twisted quad onto a flat plate.
        _rim(mesh, a, b, paint, PIPE_DENSITY, overlap=.027)


def build() -> kit.AreaCubes:
    result = kit.AreaCubes()
    for name, draw in (("engine_casting", _casting), ("engine_fan", _fan), ("engine_muffler", _muffler),
                       ("engine_header", _header)):
        mesh = plates.Kit()
        draw(mesh)
        # Put the outward face on the shared contour so plate thickness goes inward.
        cubes = [cube._replace(center=plates.sub(cube.center, plates.mul(cube.basis[2], THICKNESS / 2)))
                 if cube.tex is not None else cube for cube in mesh.cubes]
        adapter.add_plates(result, BONE, cubes, atlas.Material.CUTOUT, name, name)
        for source, cube in zip(cubes, result.assemblies[name], strict=True):
            if source.tex is not None:
                del cube["uv"]["north"]
        if name == "engine_fan":
            cylinder = plates.Kit()
            _cylinder(cylinder)
            adapter.add_plates(result, BONE, cylinder.cubes, atlas.Material.CHROME, name, "engine_cylinder")
    _kick(result)
    _mounts(result)
    return result
