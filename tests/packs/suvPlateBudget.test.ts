import { globSync, readFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const RP = "packs/yasu_ride_test_rp";
// Each lamp has both an unlit surface and an emissive surface.
const SHIPPED_CUBES = { ceiling: 1344, target: 1600 } as const;
const DECODED_BYTES = { ceiling: 1635744, target: 4 * 1024 ** 2 } as const;
const worker = startPythonWorker();
afterAll(() => worker.close());

it("keeps each source area within its allocation", async () => {
  const areas: Record<string, [number, number]> = JSON.parse(
    await worker.run(`
import sys, json
from collections import Counter
sys.path.insert(0, "tools")
from suv_plate_model import AREAS, build_car
counts = Counter(t.area for t in build_car()[1])
print(json.dumps({name: [counts[name], m.ALLOCATION] for name,m in AREAS.items()}))
`),
  );
  expect(Object.keys(areas)).toHaveLength(7);
  for (const [name, [count, limit]] of Object.entries(areas)) {
    expect(count, name).toBeLessThanOrEqual(limit);
  }
});

it("counts exported cubes across all four passes", () => {
  let count = 0;
  for (const path of globSync(
    `${RP}/models/entity/yasu_ride_test/suv_plate*.geo.json`,
  )) {
    const doc = JSON.parse(readFileSync(path, "utf8"));
    for (const bone of doc["minecraft:geometry"][0].bones)
      count += bone.cubes?.length ?? 0;
  }
  expect(count).toBe(SHIPPED_CUBES.ceiling);
  expect(count).toBeLessThanOrEqual(SHIPPED_CUBES.target);
});

it("counts decoded RGBA bytes including khaki, glass and MER maps", () => {
  let bytes = 0;
  for (const path of globSync(`${RP}/textures/yasu_ride_test/suv_plate*.png`)) {
    const png = readFileSync(path);
    bytes += png.readUInt32BE(16) * png.readUInt32BE(20) * 4;
  }
  expect(bytes).toBe(DECODED_BYTES.ceiling);
  expect(bytes).toBeLessThanOrEqual(DECODED_BYTES.target);
});
