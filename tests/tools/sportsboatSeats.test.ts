import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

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
