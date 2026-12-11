"""Retained flight and submarine assemblies fitted to the frozen wheel pivots."""

import math

from tool_loader import load_tool

cubes = load_tool("suv_cubes")
dims = load_tool("suv_dims")

# Inner radius, outer radius, half blade width and sweep in final pixels (ADR 0042).
PROP_BLADE = ((1.3755, 3.0567, 0.8406, 0), (2.9038, 5.0435, 1.6048, 14),
              (4.8907, 6.5722, 1.2227, 30))


def _prop(corner, center, outer_x, side):
    _, y, z = center
    x0, x1 = sorted((outer_x, outer_x + side * 0.87))
    blades = []
    for base in (0, 90, 180, 270):
        for inner, outer, half_width, sweep in PROP_BLADE:
            blade = cubes.box(x0 + 0.145, y + inner, z - half_width,
                              x1 - 0.145, y + outer, z + half_width, "prop")
            if base + sweep:
                blade.update(rotation=[-base - sweep, 0, 0], pivot=center)
            blades.append(blade)
    end = outer_x + side * 1.16
    hub = cubes.disc("x", center, 2.1397, *sorted((outer_x, end)), (0, 30, 60), "prop_hub")
    bore = cubes.disc("x", center, 0.917, *sorted((end, end + side * 0.0725)), (0, 45), "tire")
    return _bone("prop", corner, center, hub + bore + blades)


def _bone(kind, corner, pivot, geometry):
    return {"name": f"{kind}_{corner}", "parent": "root", "pivot": pivot, "cubes": geometry}


def build(pivots, offsets, wheel_bounds):
    result = []
    half_shaft = dims.ARM_THICK / 2
    for name, (low, high) in wheel_bounds.items():
        corner = name.removeprefix("wheel_")
        center = pivots[name]
        x, y, z = center
        side = 1 if x > 0 else -1
        inner, outer = (low[0], high[0]) if side > 0 else (high[0], low[0])
        folded_x = x + offsets["fold"][name][0]
        arm_pivot = [inner, y, z]
        start, end = sorted((inner - side * 0.29, folded_x))
        result.append(_bone("arm", corner, arm_pivot, [
            cubes.box(start, y - half_shaft, z - half_shaft,
                      end, y + half_shaft, z + half_shaft, "arm"),
        ]))
        glow_pivot = [folded_x, 0, z]
        glow = _bone("glow", corner, glow_pivot,
                     cubes.disc("y", glow_pivot, dims.GLOW_RADIUS / math.sqrt(2), -dims.GLOW_DROP, 0,
                                [i * 90 / 16 for i in range(16)], "glow"))
        glow["locators"] = {f"hover_{corner}": [folded_x, -dims.GLOW_DROP, z]}
        result.append(glow)
        if corner.startswith("r"):
            result.append(_prop(corner, center, outer, side))
            submerged_x = x + offsets["submarine"][name][0]
            face_z = z - abs(x - inner)
            start, end = sorted((inner - side * 2.9, submerged_x + side * 1.16))
            result.append(_bone("sub_arm", corner, [inner, y, z], [
                cubes.box(start, y - half_shaft, face_z - 1.74,
                          end, y + half_shaft, face_z, "arm"),
                cubes.box(submerged_x - 1.74, y - 1.74, face_z - 2.32,
                          submerged_x + 1.74, y + 1.74, face_z - 1.74, "arm"),
            ]))
    return result
