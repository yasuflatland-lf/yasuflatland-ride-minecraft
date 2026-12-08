import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

type Vector = [number, number, number];
type Cube = {
  group: string;
  center: Vector;
  size: Vector;
  basis: [Vector, Vector, Vector];
};

function halfExtent(cube: Cube, axis: 0 | 1 | 2): number {
  return ([0, 1, 2] as const).reduce<number>(
    (sum, j) => sum + Math.abs(cube.size[j] * cube.basis[j][axis]) / 2,
    0,
  );
}

it("builds the deck and stern with the reference counts and bounds", async () => {
  const cubes: Cube[] = JSON.parse(
    await worker.run(`import json, sys
sys.path.insert(0, "tools")
from plate_kit import Kit, to_json
from sportsboat_deck import build
kit = Kit()
build(kit)
print(json.dumps(to_json(kit.cubes)["cubes"]))`),
  );
  expect([...new Set(cubes.map((cube) => cube.group))]).toEqual([
    "deck",
    "stern",
  ]);
  for (const [group, count, min, max] of [
    ["deck", 146, [-20.63, 6.68, -60.68], [20.63, 29.88, 59.97]],
    ["stern", 86, [-17.34, 0.06, -60.53], [17.34, 9.7, -46.88]],
  ] as const) {
    const selected = cubes.filter((cube) => cube.group === group);
    expect(selected).toHaveLength(count);
    for (const axis of [0, 1, 2] as const) {
      const low = Math.min(
        ...selected.map((cube) => cube.center[axis] - halfExtent(cube, axis)),
      );
      const high = Math.max(
        ...selected.map((cube) => cube.center[axis] + halfExtent(cube, axis)),
      );
      expect(Math.abs(low - min[axis])).toBeLessThanOrEqual(0.05);
      expect(Math.abs(high - max[axis])).toBeLessThanOrEqual(0.05);
    }
  }
});
