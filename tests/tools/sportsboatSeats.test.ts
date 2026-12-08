import { afterAll, expect, it } from "vitest";
import { SPORTSBOAT_PROFILE } from "../../src/domain/vehicle/kinds/sportsboat/profile";
import { SPORTSBOAT_SPEC } from "../../src/domain/vehicle/kinds/sportsboat/spec";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

it("supports each rider just above their cushion with the torso clear of the backrest", async () => {
  const seats = SPORTSBOAT_PROFILE.seats.positions.map(({ x, z }) => [
    -x * 16,
    (SPORTSBOAT_SPEC.seatHeight - 0.4) * 16 + 12, // ADR 0029
    z * 16,
  ]);
  const fits = JSON.parse(
    await worker.run(`import json, sys
sys.path.insert(0, "tools")
from plate_kit import Kit, cross, dot, sub
from sportsboat_seats import bucket_seats, cockpit_seats

AXES = ((1, 0, 0), (0, 1, 0), (0, 0, 1))

def intersects_torso(cube, center, half):
    # Test the separating axes of the torso and rotated upholstery cube.
    offset = sub(cube.center, center)
    directions = (*AXES, *cube.basis, *(cross(a, b) for a in AXES for b in cube.basis))
    for axis in directions:
        if dot(axis, axis) < 1e-12:
            continue
        torso_radius = sum(r * abs(a) for r, a in zip(half, axis))
        cube_radius = sum(size / 2 * abs(dot(axis, b)) for size, b in zip(cube.size, cube.basis))
        if abs(dot(offset, axis)) >= torso_radius + cube_radius:
            return False
    return True

def ray_exit(cube, point, direction):
    near, far = -float("inf"), float("inf")
    for axis, size in zip(cube.basis, cube.size):
        origin = dot(sub(point, cube.center), axis)
        velocity = dot(direction, axis)
        half = size / 2
        if abs(velocity) < 1e-9:
            if abs(origin) > half:
                return None
            continue
        a, b = sorted(((-half - origin) / velocity, (half - origin) / velocity))
        near, far = max(near, a), min(far, b)
    return far if near <= far and far >= 0 else None

def fit(build, x, y, z):
    kit = Kit()
    build(kit)
    top = max((hit for cube in kit.cubes if abs(cube.basis[2][1]) > 0.99
               if (hit := ray_exit(cube, (x, 0, z), (0, 1, 0))) is not None), default=None)
    half = tuple(size * 0.9375 / 2 for size in (8, 12, 4))
    torso = (x, y + half[1], z)
    rear = z - half[2]
    faces = [hit for cube in kit.cubes
             if (hit := ray_exit(cube, (x, y, z - 12), (0, 0, 1))) is not None]
    return {"hipGap": None if top is None else y - top,
            "backGap": rear - (z - 12 + max(faces)) if faces else None,
            "torsoIntersects": any(intersects_torso(cube, torso, half) for cube in kit.cubes)}

seats = ${JSON.stringify(seats)}
print(json.dumps([fit(bucket_seats if i < 2 else cockpit_seats, *seat)
                  for i, seat in enumerate(seats)]))`),
  ) as {
    hipGap: number | null;
    backGap: number | null;
    torsoIntersects: boolean;
  }[];
  for (const [index, { hipGap, backGap, torsoIntersects }] of fits.entries()) {
    expect(Math.sign(seats[index]?.[0] ?? 0), `seat ${index} side`).toBe(
      index % 2 === 0 ? 1 : -1,
    );
    expect(
      hipGap ?? -Infinity,
      `seat ${index} hip clearance (px)`,
    ).toBeGreaterThanOrEqual(1);
    expect(
      hipGap ?? Infinity,
      `seat ${index} hip clearance (px)`,
    ).toBeLessThanOrEqual(3);
    expect(
      backGap ?? Infinity,
      `seat ${index} backrest gap (px)`,
    ).toBeLessThanOrEqual(1);
    expect(torsoIntersects, `seat ${index} torso intersection`).toBe(false);
  }
});

it("preserves the seating cube count and bounds", async () => {
  const result = JSON.parse(
    await worker.run(`import json, sys
sys.path.insert(0, "tools")
from plate_kit import Kit, to_json
from tool_loader import load_tool
kit = Kit()
load_tool("sportsboat_seats").build(kit)
print(json.dumps(to_json(kit.cubes)["cubes"]))`),
  ) as {
    group: string;
    center: [number, number, number];
    size: [number, number, number];
    basis: [
      [number, number, number],
      [number, number, number],
      [number, number, number],
    ];
  }[];
  expect(result).toHaveLength(132);
  expect(result.every((cube) => cube.group === "seats")).toBe(true);
  const expectedMin = [-18.1, 10.15, -48.91] as const;
  const expectedMax = [17.9, 28.67, 49.07] as const;
  for (const axis of [0, 1, 2] as const) {
    let min = Infinity;
    let max = -Infinity;
    for (const cube of result) {
      const radius = ([0, 1, 2] as const).reduce<number>(
        (sum, j) => sum + Math.abs((cube.size[j] * cube.basis[j][axis]) / 2),
        0,
      );
      min = Math.min(min, cube.center[axis] - radius);
      max = Math.max(max, cube.center[axis] + radius);
    }
    expect(Math.abs(min - expectedMin[axis])).toBeLessThanOrEqual(0.05);
    expect(Math.abs(max - expectedMax[axis])).toBeLessThanOrEqual(0.05);
  }
});
