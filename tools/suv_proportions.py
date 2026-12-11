"""Measure the exported SUV's side view in the unanimated ground pose (ADR 0170)."""

from tool_loader import load_tool

cube_tilt = load_tool("cube_tilt")


def _bounds(cubes):
    points = []
    for cube in cubes:
        pivot = cube.get("pivot", (0, 0, 0))
        matrix = cube_tilt.cube_matrix(cube.get("rotation", (0, 0, 0)))
        for n in range(8):
            offset = [cube["origin"][i] + cube["size"][i] * ((n >> i) & 1) - pivot[i]
                      for i in range(3)]
            points.append([p + v for p, v in zip(pivot, cube_tilt.apply_matrix(matrix, offset))])
    return ([min(p[i] for p in points) for i in range(3)],
            [max(p[i] for p in points) for i in range(3)])


TARGETS = {
    "wheelbase": {"ratio": 3.441, "tolerance": 0.05},
    "front_overhang": {"ratio": 1.037, "tolerance": 0.05},
    "rear_overhang": {"ratio": 0.856, "tolerance": 0.05},
    "ground_clearance": {"ratio": 0.603, "tolerance": 0.05},
    "overall_height": {"ratio": 2.151, "tolerance": 0.05},
    "belt_height": {"ratio": 1.461, "tolerance": 0.05},
    "side_window_height": {"ratio": 0.658, "tolerance": 0.05},
    "hood_height": {"ratio": 1.487, "tolerance": 0.05},
    "hood_length": {"ratio": 1.784, "tolerance": 0.05},
    "front_bumper_length": {"ratio": 0.399, "tolerance": 0.05},
    "rear_bumper_length": {"ratio": 0.376, "tolerance": 0.05},
    "bumper_height": {"ratio": 0.341, "tolerance": 0.05},
    "windshield_rake": {"degrees": 30.964, "tolerance": 3},
}
PENDING = set()


def measure(cubes_by_bone):
    """Express dimensions in tyre diameters and the windshield rake in degrees."""
    body = cubes_by_bone["body"]
    wheels = [_bounds(cubes_by_bone[name])
              for name in ("wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr")]
    diameter = sum(hi[1] - lo[1] for lo, hi in wheels) / 4
    ground = min(lo[1] for lo, _ in wheels)
    centers = [(lo[2] + hi[2]) / 2 for lo, hi in wheels]
    front_axle, rear_axle = sum(centers[:2]) / 2, sum(centers[2:]) / 2
    glass = cubes_by_bone["windows_sealed"]
    windshield = max(glass, key=lambda cube: cube["size"][0])
    windshield_lo, _ = _bounds([windshield])
    quarter_glass = max((c for c in glass if c is not windshield), key=lambda c: c["size"][2])
    window_lo, window_hi = _bounds([quarter_glass])
    rock_rails = [c for c in body if not any(c.get("rotation", []))
                  and c["size"][2] > diameter and c["size"][0] < diameter / 4
                  and c["size"][1] < diameter / 4
                  and c["origin"][1] < 0.7 * diameter
                  and abs(c["origin"][0] + c["size"][0] / 2) > diameter * 0.9]
    sill = _bounds(rock_rails)[0][1]

    # The bumper rails and steps are low bands beyond each axle. Limit the
    # rear band to the carrier plane so the spare cannot set the overhang.
    front_parts = []
    rear_parts = []
    for cube in body:
        lo, hi = _bounds([cube])
        if lo[1] < ground + diameter * 0.56 or hi[1] > ground + diameter * 0.91:
            continue
        if hi[2] < front_axle - diameter * 0.45:
            front_parts.append(cube)
        if (lo[2] > rear_axle + diameter * 0.48 and hi[2] < rear_axle + diameter * 0.90
                and not cube.get("rotation", [0, 0, 0])[2]):
            rear_parts.append(cube)
    front_lo, front_hi = _bounds(front_parts)
    rear_lo, rear_hi = _bounds(rear_parts)
    values = {
        "wheelbase": rear_axle - front_axle,
        "front_overhang": front_axle - front_lo[2],
        "rear_overhang": rear_hi[2] - rear_axle,
        "ground_clearance": sill - ground,
        "overall_height": _bounds(body)[1][1] - ground,
        "belt_height": window_lo[1] - ground,
        "side_window_height": window_hi[1] - window_lo[1],
        "hood_height": windshield_lo[1] - ground,
        "hood_length": windshield_lo[2] - front_lo[2],
        "front_bumper_length": front_hi[2] - front_lo[2],
        "rear_bumper_length": rear_hi[2] - rear_lo[2],
        "bumper_height": max(front_hi[1] - front_lo[1], rear_hi[1] - rear_lo[1]),
    }
    result = {name: {"pixels": value, "ratio": value / diameter}
              for name, value in values.items()}
    result["windshield_rake"] = {"degrees": abs(windshield["rotation"][0])}
    return result
