"""Four spinning wheels with fixed axle and suspension hardware."""

import math

import suv_plate_dims as dims
from suv_plate_wheel import build_wheel

ALLOCATION = 405  # Five reserve cubes keep the crossed springs and front tie rod.
ASSEMBLIES = {"wheels_fl": 76, "wheels_fr": 64, "wheels_rl": 76, "wheels_rr": 64,
              "wheels_axles": 16, "wheels_suspension": 20}
IRON = (39, 41, 44)
STEEL = (74, 78, 83)


def wheel(kit, corner):
    bone = "wheel_" + corner
    start = len(kit.cubes)
    build_wheel(kit.assembly("wheels_" + corner))
    # Translate after rasterization so the world-space callbacks share the pilot's texels.
    dz = dims.WHEEL_CENTRES[bone][2] - dims.WHEEL_FL_CENTRE[2]
    for i in range(start, len(kit.cubes)):
        plate = kit.cubes[i]
        x, y, z = plate.center
        kit.cubes[i] = plate._replace(group=bone, center=(x, y, z + dz))


def differential(kit, y, z):
    r = dims.CASE_RADIUS
    a = r * (math.sqrt(2) - 1)
    outline = [(a, r), (-a, r), (-r, a), (-r, -a), (-a, -r), (a, -r), (r, -a), (r, a)]

    def ring(depth):
        return [(x, y + h, z + depth) for x, h in outline]

    front = ring(-dims.CASE_HALF_DEPTH)
    back = ring(dims.CASE_HALF_DEPTH)

    def cover(p):
        x, h, _ = p
        d = x * x + (h - y) * (h - y)
        if d > 5:
            return IRON
        if d > 3.6:
            return STEEL
        return (63, 66, 70) if h > y + 0.9 else (48, 50, 54)

    for face in (front, back):
        kit.flat(face, cover, axis=(1, 0, 0), res=2.5, region="wheels.cover")
    for i in range(len(front)):
        j = (i + 1) % len(front)
        kit.flat([front[i], front[j], back[j], back[i]], lambda p: IRON,
                 axis=(0, 0, 1), res=2.5, region="wheels.case")


def suspension(kit, y, z, sign):
    kit.group("body")
    kit.assembly("wheels_suspension")
    x = dims.DAMPER_X
    base = z + sign * dims.MOUNT_OFFSET
    kit.region("wheels.mount")
    kit.bar((x, y, z), (x, y + dims.MOUNT_RISE, base), *dims.MOUNT_SIZE, IRON)

    def section(h):
        half = dims.DAMPER_HALF
        return [(x + u * half, y + h, base - sign * dims.DAMPER_LEAN * h + v * half)
                for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

    lower, upper = map(section, dims.DAMPER_HEIGHTS)

    def finish(p):
        h = p[1] - y
        if h > 10.3:
            return IRON
        if h > 9.7 or 8.6 < h < 9.1:
            return (40, 103, 199)
        if h > 4:
            return (29, 46, 72)
        return STEEL

    for i in range(4):
        j = (i + 1) % 4
        kit.flat([lower[i], lower[j], upper[j], upper[i]], finish,
                 axis=(0, 1, -sign * dims.DAMPER_LEAN), res=2.5, region="wheels.damper")


def spring(kit, y, z, side):
    # Mirror the spring in its source coordinates so both sides share the
    # same coil texels and U direction in the atlas.
    kit.group("body")
    kit.assembly("wheels_suspension")
    # Cross the same cutout at right angles so the coil survives side views.
    sx = side * dims.SPRING_X
    wire = (26, 27, 29)
    half = dims.SPRING_HALF
    low, high = dims.SPRING_HEIGHTS
    for dx, dz in ((side, 0), (0, 1)):
        def point(u, h):
            return (sx + dx * u, y + h, z + dz * u)

        def coil(p):
            rise = p[1] - y
            if rise < 1.3 or rise > 8.4:
                return wire
            phase = (rise - 1.3) % 2.9
            along = dx * (p[0] - sx) + dz * (p[2] - z) + half
            return wire if abs(min(phase, 2.9 - phase) - along / 2) < 0.24 else None

        kit.flat([point(-half, low), point(half, low), point(half, high), point(-half, high)],
                 coil, axis=(dx, 0, dz), res=4, region="wheels.spring")


def build(kit) -> None:
    left = kit
    right = left.mirrored()
    for index, axle in enumerate(("f", "r")):
        _, y, z = dims.WHEEL_CENTRES["wheel_" + axle + "l"]
        sign = -1 if z < 0 else 1
        wheel(left, axle + "l")
        wheel(right, axle + "r")
        left.group("body")
        left.assembly("wheels_axles")
        left.region("wheels.beam")
        half = dims.BEAM_HALF[index]
        left.box((-dims.TRACK, y - half, z - half), (dims.TRACK, y + half, z + half), IRON)
        left.region("wheels.track")
        ends = [(x, y + h, z + sign * dims.TRACK_BAR_OFFSET) for x, h in dims.TRACK_BAR]
        left.bar(*ends, dims.ROD_WIDTH, dims.ROD_WIDTH, IRON)
        if axle == "f":
            left.bar(*dims.TIE_ROD, dims.ROD_WIDTH, dims.ROD_WIDTH, IRON)
        differential(left, y - dims.CASE_DROP[index], z + sign * dims.CASE_OFFSET)
        suspension(left, y, z, sign)
        spring(kit, y, z, 1)
        suspension(right, y, z, sign)
        spring(kit, y, z, -1)
