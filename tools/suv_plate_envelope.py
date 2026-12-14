"""Measure the assembled SUV in final model pixels and return gameplay distances in blocks."""

from math import ceil, floor, hypot
from pathlib import Path
import sys
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cube_tilt import corners
from plate_export import convert
from roof_tent_host import RoofTentHost
from suv_plate_dims import SEAT_PIVOTS, roof
from suv_plate_export import FRAME
from suv_plate_model import build_car

PX = 16


class Envelope(NamedTuple):
    collision_width: float
    collision_height: float
    hitbox_front: float
    step_lane_offset: float
    gear_probe_offset: float
    body_front: float
    body_half_width: float
    footprint: float
    float_draft: float
    submarine_step_probe_drop: float
    gear_down_height: float
    seats: tuple[tuple[float, float, float], ...]
    roof_tent: RoofTentHost
    roof_tent_anchor: tuple[float, float]
    roof_tent_entrance: tuple[float, float]
    roof_tent_roof_height: float


def _blocks_up(pixels):
    return ceil(pixels / PX * 100) / 100


def _blocks_down(pixels):
    return floor(pixels / PX * 100) / 100


def _host(crown):
    # The rack stays level. Seat its feet at the low (front) pair so the rear
    # pair overlaps the sloping crown. Keep the tent independent of body width.
    center_z = crown.center[2]
    shell = 1.968 * PX
    return RoofTentHost(
        half_width=crown.size[0] / 2,
        half_depth=crown.size[1] * abs(crown.basis[1][2]) / 2,
        shell_lift=5,
        roof_height=roof(center_z - 12),
        mount_bar_x=(-26, -7),
        ladder_pivot=(shell + 0.5, 2, 6),
        shell_half_width=shell,
        shell_half_depth=1.2 * PX,
        hardtop_center_z=-center_z,
    )


def envelope() -> Envelope:
    cubes, tags = build_car(textures=False)
    crown, = (c for c, t in zip(cubes, tags, strict=True) if t.region == "body.roof")
    host = _host(crown)
    # Rideable and mount coordinates use forward-positive z (ADRs 0215, 0217).
    anchor_x = host.shell_half_width - host.half_width
    anchor_z = host.hardtop_center_z
    ladder_x, _, ladder_z = host.ladder_pivot
    seats = tuple((-x / PX, y / PX, -z / PX) for x, y, z in
                  (SEAT_PIVOTS[f"seat_{i}"] for i in range(4)))

    shell_half_width = front = half_width = radius = 0
    for cube in cubes:
        is_shell = cube.group == "body" or cube.group.startswith("door_")
        is_body = is_shell or cube.group in ("headlights", "tail_lights")
        for x, _, z in corners(convert(cube, FRAME)[0]):
            if is_shell:
                shell_half_width = max(shell_half_width, abs(x))
            if is_body:
                front = max(front, -z)
            if is_body or cube.group.startswith("wheel_"):
                half_width = max(half_width, abs(x))
            radius = max(radius, hypot(x, z))

    box_half_width = _blocks_up(shell_half_width)
    height = _blocks_down(host.roof_height)
    return Envelope(
        collision_width=2 * box_half_width,
        collision_height=height,
        hitbox_front=box_half_width,
        step_lane_offset=0.8,
        gear_probe_offset=box_half_width * (1 - 0.1 / 0.9),
        body_front=_blocks_up(front),
        body_half_width=_blocks_up(half_width),
        footprint=_blocks_up(radius),
        float_draft=height * 0.75,
        submarine_step_probe_drop=0.5,
        gear_down_height=4,
        seats=seats,
        roof_tent=host,
        roof_tent_anchor=(anchor_x / PX, anchor_z / PX),
        roof_tent_entrance=((anchor_x + ladder_x + 7.3) / PX, (anchor_z - ladder_z) / PX),
        roof_tent_roof_height=host.roof_height / PX,
    )
