"""Describe a roof tent's fit in model pixels.

The platform can overhang the hardtop. Bar positions and the ladder pivot
are relative to the tent before the shell lift is applied. The hardtop
centre is measured along the host's fore-aft axis, positive toward the front.
"""
from typing import NamedTuple


class RoofTentHost(NamedTuple):
    half_width: float
    half_depth: float
    shell_lift: float
    roof_height: float
    mount_bar_x: tuple[float, float]
    ladder_pivot: tuple[float, float, float]
    shell_half_width: float
    shell_half_depth: float
    hardtop_center_z: float
