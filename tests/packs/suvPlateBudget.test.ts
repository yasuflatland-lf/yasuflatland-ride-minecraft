import { globSync, readFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const RP = "packs/yasu_ride_rp";
const SOURCE_CUBES = {
  body: 405,
  doors: 98,
  forms: 96,
  front: 171,
  interior: 221,
  lamps: 40,
  wheels: 405,
};
// The switched lens plates are exported to both fixed and lit geometry.
const SHIPPED_CUBES = { measured: 1460, target: 1600 } as const;
const DECODED_BYTES = { measured: 2_658_976, target: 4 * 1024 ** 2 } as const;
const worker = startPythonWorker();
afterAll(() => worker.close());

it("pins the measured source count of each area within its allocation", async () => {
  const areas: Record<string, [number, number]> = JSON.parse(
    await worker.run(`
import sys, json
from collections import Counter
sys.path.insert(0, "tools")
from suv_plate_model import AREAS, build_car
counts = Counter(t.area for t in build_car(textures=False)[1])
print(json.dumps({name: [counts[name], m.ALLOCATION] for name,m in AREAS.items()}))
`),
  );
  expect(
    Object.fromEntries(
      Object.entries(areas).map(([name, [count]]) => [name, count]),
    ),
  ).toEqual(SOURCE_CUBES);
  for (const [name, [count, limit]] of Object.entries(areas)) {
    expect(count, name).toBeLessThanOrEqual(limit);
  }
});

it("counts exported cubes across all four passes", () => {
  let count = 0;
  for (const path of globSync(`${RP}/models/entity/yasu_ride/suv*.geo.json`)) {
    const doc = JSON.parse(readFileSync(path, "utf8"));
    for (const bone of doc["minecraft:geometry"][0].bones)
      count += bone.cubes?.length ?? 0;
  }
  expect(count).toBe(SHIPPED_CUBES.measured);
  expect(count).toBeLessThanOrEqual(SHIPPED_CUBES.target);
});

it("counts decoded RGBA bytes including khaki, glass and MER maps", () => {
  let bytes = 0;
  for (const path of globSync(`${RP}/textures/entity/yasu_ride/suv*.png`)) {
    const png = readFileSync(path);
    bytes += png.readUInt32BE(16) * png.readUInt32BE(20) * 4;
  }
  expect(bytes).toBe(DECODED_BYTES.measured);
  expect(bytes).toBeLessThanOrEqual(DECODED_BYTES.target);
});
