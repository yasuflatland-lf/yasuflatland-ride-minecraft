"""Tracks, grouser phases, wheels and roller frames."""

import math

from tool_loader import load_tool

kit = load_tool("bulldozer_kit")
layout = load_tool("bulldozer_layout")
AreaCubes = kit.AreaCubes
STEPS_8 = kit.STEPS_8
bar = kit.bar
both = kit.both
box = kit.box
disc = kit.disc
mirrored = kit.mirrored
FRONT_IDLER = layout.FRONT_IDLER
LOOP = layout.LOOP
REAR_IDLER = layout.REAR_IDLER
SPROCKET = layout.SPROCKET
TRACK_IN = layout.TRACK_IN
TRACK_OUT = layout.TRACK_OUT
loop_top = layout.loop_top

ALLOCATION: int = 1444

PITCH, TRACK_PHASES = 1.5, 3
wheel_x = TRACK_OUT - 1.6
WHEEL_CENTERS = {"idler_front": FRONT_IDLER, "idler_rear": REAR_IDLER, "sprocket": SPROCKET}


def resample(poly, pitch, start=0.0):
    """Points every pitch along the closed polygon, the first one start along it."""
    edges = list(zip(poly, poly[1:] + poly[:1]))
    total = sum(math.dist(a, b) for a, b in edges)
    n = round(total / pitch)
    step = total / n
    out, t, k = [], start, 0
    walked = 0.0
    for a, b in edges:
        seg = math.dist(a, b)
        while k < n and t <= walked + seg:
            f = (t - walked) / seg
            out.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
            k += 1
            t = start + k * step
        walked += seg
    return out


def build() -> AreaCubes:
    track = []
    LINKS = resample(LOOP, PITCH)
    for p, q in zip(LINKS, LINKS[1:] + LINKS[:1]):
        # The loop runs counterclockwise, so the left-hand normal points inward.
        track.append(bar(p, q, TRACK_IN, TRACK_OUT, 0.9, "shoe", offset=0.45, trim=0.04))
        for x0, x1 in ((TRACK_IN + 2.4, TRACK_IN + 3.6), (TRACK_OUT - 3.6, TRACK_OUT - 2.4)):
            track.append(bar(p, q, x0, x1, 1.2, "link", offset=1.5, trim=0.1))
    # The grousers come in phases a third of a link apart; showing them in turn makes the belt run.
    # Counterclockwise in (z, y) carries the bottom run rearward, as when driving forward.
    grousers = []
    for k in range(TRACK_PHASES):
        pts = resample(LOOP, PITCH, start=k * PITCH / TRACK_PHASES)
        grousers.append([bar(p, q, TRACK_IN + 0.2, TRACK_OUT - 0.2, 0.45, "grouser", offset=-0.2, trim=0.5)
                         for p, q in zip(pts, pts[1:] + pts[:1])])
    wheels = {"idler_front": [], "idler_rear": [], "sprocket": []}

    # Dark fill inside the loop, so the gaps between wheels read as shadow, not sky.
    inner_x0, inner_x1 = TRACK_IN + 0.6, TRACK_IN + 1.4
    z = -13.5
    while z < 30.4:
        top = loop_top(z + 0.5)
        track.append(box(inner_x0, 2.2, z, inner_x1, top - 2.0, z + 1.0, "under"))
        z += 1.0

    for name, (cz, cy, r, _) in (("idler_front", FRONT_IDLER), ("idler_rear", REAR_IDLER)):
        w = wheels[name]
        w += disc("x", TRACK_IN + 1.4, cy, cz, r, wheel_x - TRACK_IN - 1.4, "yellow_dark")
        w += disc("x", wheel_x, cy, cz, r * 0.9, 0.3, "yellow")
        w += disc("x", wheel_x + 0.3, cy, cz, r * 0.4, 0.3, "yellow_dark", STEPS_8)
        for i in range(4):  # spokes, so a turning idler shows
            a = math.pi * i / 2
            by, bz = cy + r * 0.62 * math.sin(a), cz + r * 0.62 * math.cos(a)
            w.append(box(wheel_x + 0.3, by - 0.3, bz - 0.3, wheel_x + 0.5, by + 0.3, bz + 0.3, "yellow_dark"))
    cz, cy, r, _ = SPROCKET
    w = wheels["sprocket"]
    w += disc("x", TRACK_IN + 1.4, cy, cz, r + 0.6, wheel_x - TRACK_IN - 1.4, "frame")
    w += disc("x", wheel_x, cy, cz, r, 0.3, "yellow")
    w += disc("x", wheel_x + 0.3, cy, cz, r * 0.55, 0.3, "yellow_light")
    w += disc("x", wheel_x + 0.6, cy, cz, r * 0.22, 0.3, "yellow_dark", STEPS_8)
    for i in range(5):
        a = 2 * math.pi * i / 5 + math.pi / 2
        by, bz = cy + r * 0.38 * math.sin(a), cz + r * 0.38 * math.cos(a)
        w.append(box(wheel_x + 0.6, by - 0.3, bz - 0.3, wheel_x + 0.8, by + 0.3, bz + 0.3, "bolt"))
    for i in range(12):
        a = 2 * math.pi * i / 12
        by, bz = cy + (r + 0.35) * math.sin(a), cz + (r + 0.35) * math.cos(a)
        w.append(box(wheel_x - 0.2, by - 0.35, bz - 0.35, wheel_x + 0.2, by + 0.35, bz + 0.35, "link"))

    # Roller frame: a long beam with tapered ends, track rollers under it, a carrier on top.
    track.append(box(TRACK_IN + 1.4, 5.0, -10.5, wheel_x + 0.4, 9.2, 27.5, "yellow"))
    track.append(bar((-10.5, 9.2), (-14.2, 6.6), TRACK_IN + 1.4, wheel_x + 0.4, 2.6, "yellow", offset=1.3))
    track.append(bar((27.5, 9.2), (31.0, 6.6), TRACK_IN + 1.4, wheel_x + 0.4, 2.6, "yellow", offset=-1.3))
    track.append(box(wheel_x + 0.4, 6.2, -9.0, wheel_x + 0.6, 8.2, 26.0, "yellow_dark"))
    for zr in (-8.0, -3.4, 1.2, 5.8, 10.4, 15.0, 19.6, 24.2):
        track += disc("x", TRACK_IN + 1.8, 3.6, zr, 1.4, wheel_x - TRACK_IN - 1.4, "yellow_dark", STEPS_8)
        track.append(box(TRACK_IN + 2.4, 3.0, zr - 0.25, wheel_x - 0.2, 3.2, zr + 0.25, "under"))
    for zb, label in ((-6.0, 0), (7.0, 1), (22.5, 2)):
        track.append(box(wheel_x + 0.5, 7.4, zb - 0.4, wheel_x + 0.75, 8.0, zb + 0.4, "black"))
    track += disc("x", wheel_x + 0.4, 8.8, 9.0, 1.2, 0.4, "yellow_dark", STEPS_8)  # equalizer pin
    track += disc("x", wheel_x + 0.8, 8.8, 9.0, 0.5, 0.2, "bolt", STEPS_8)
    # Final drive housing behind the sprocket, inside the tracks
    track += disc("x", TRACK_IN - 0.6, SPROCKET[1], SPROCKET[0], 3.0, 2.0, "yellow_dark")

    result = AreaCubes(body=both(track))
    for side in ("r", "l"):
        for k, cubes in enumerate(grousers):
            result[f"track_{side}_{k}"] = cubes if side == "r" else [mirrored(c) for c in cubes]
        for name, cubes in wheels.items():
            result[f"{name}_{side}"] = cubes if side == "r" else [mirrored(c) for c in cubes]
    return result
