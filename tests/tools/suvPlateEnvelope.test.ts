import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

const setup = `
import sys
from itertools import product
from math import ceil, floor, hypot, isclose
sys.path.insert(0, "tools")
from gen_roof_tent import mounted_dims
from suv_plate_dims import SEAT_PIVOTS, roof
from suv_plate_model import build_car
from suv_plate_envelope import envelope

e = envelope()
cubes, tags = build_car(textures=False)

# Measure in the prototype basis independently of the Bedrock Euler conversion.
def vertices(c):
    for signs in product((-1, 1), repeat=3):
        yield tuple(center + sum(sign * length * axis[i] / 2
                    for sign, length, axis in zip(signs, c.size, c.basis))
                    for i, center in enumerate(c.center))

def points(*groups):
    return [(x/16, y/16, z/16) for c in cubes if c.group.startswith(groups)
            for x, y, z in vertices(c)]
`;

it("rounds the shell, road probes and all-bone footprint from rotated corners", async () => {
  await worker.run(`${setup}
def up(value):
    return ceil(value * 100) / 100

shell = points("body", "door_")
body = shell + points("headlights", "tail_lights")
assert e.collision_width == 2 * up(max(abs(x) for x, _, _ in shell))
assert e.body_front == up(max(-z for _, _, z in body))
assert e.body_half_width == up(max(abs(x) for x, _, _ in body + points("wheel_")))
assert e.footprint == up(max(hypot(x, z) for x, _, z in points("")))
assert e.collision_height == floor(e.roof_tent_roof_height * 100) / 100
assert 0 <= max(y for _, y, _ in shell) - e.collision_height <= 0.3
assert 0 <= e.roof_tent_roof_height - e.collision_height <= 0.3
assert e.hitbox_front == e.collision_width / 2
assert 0 < e.step_lane_offset == 0.8 < e.hitbox_front
assert isclose(e.gear_probe_offset, e.hitbox_front * 8/9)
assert e.float_draft == e.collision_height * 0.75
assert e.submarine_step_probe_drop == 0.5
assert e.gear_down_height == 4
assert len(e.seats) == 4
for i, (x, y, z) in enumerate(e.seats):
    assert (-16*x, 16*y, -16*z) == SEAT_PIVOTS[f"seat_{i}"]
`);
});

it("supports both bars on the sloping hardtop and lands the ladder beyond the tyres", async () => {
  await worker.run(`${setup}
host = e.roof_tent
d = mounted_dims(host)
plate, = (c for c, t in zip(cubes, tags) if t.region == "body.roof")
xs, _, zs = zip(*vertices(plate))
ax, az = (v * 16 for v in e.roof_tent_anchor)
assert isclose(host.half_width, max(xs))
# Project the mid-plane, excluding the thickness along the tilted normal.
depth = max(zs) - min(zs) - plate.size[2] * abs(plate.basis[2][2])
assert isclose(2 * host.half_depth, depth)
assert isclose(az, -(max(zs) + min(zs)) / 2)
assert az == host.hardtop_center_z
assert isclose(ax - d.half_width, min(xs))
assert min(zs) <= -az - d.half_depth < -az + d.half_depth <= max(zs)
assert len(set(d.mount_bar_x)) == 2
assert d.mount_bar_half_depth <= min(d.half_depth, host.half_depth)
assert e.roof_tent_roof_height * 16 == host.roof_height
for bar in d.mount_bar_x:
    for side in (-1, 1):
        edge = bar + side * d.mount_bar_width / 2
        assert abs(edge) <= d.half_width
        assert min(xs) <= ax + edge <= max(xs)
    for foot in d.mount_foot_z:
        for side in (-1, 1):
            z = foot + side * d.mount_foot_width / 2 - az
            bottom = host.roof_height + d.shell_lift - d.mount_foot_drop
            assert bottom <= roof(z) + plate.size[2]/2 < bottom + d.mount_foot_drop - d.mount_bar_drop

x, y, z = d.ladder_foot
ex, ez = e.roof_tent_entrance
assert isclose(y + host.roof_height, 0, abs_tol=1e-9)
assert isclose(ex, (ax + x)/16) and isclose(ez, (az - z)/16)
assert ex > e.body_half_width >= max(abs(x) for x, _, _ in points("wheel_"))
`);
});
