import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("builds the painted car once across two worker requests", async () => {
  const worker = startPythonWorker();
  try {
    const request = `from unittest.mock import patch
import suv_plate_model
from suv_fixtures import painted_car

with patch.object(suv_plate_model, "build_car", return_value=([], [])) as build:
    painted_car()
    print(build.call_count)`;
    await expect(worker.run(request)).resolves.toBe("1\n");
    await expect(worker.run(request)).resolves.toBe("0\n");
  } finally {
    await worker.close();
  }
});

it("isolates nested geometry changes across exports", async () => {
  await python.run(`from suv_fixtures import exported_car

built = exported_car()
for layer in (built.fixed, built.paint, built.lit, built.glass):
    layer.geometry["minecraft:geometry"][0]["bones"].clear()`);
  await python.run(`from suv_fixtures import exported_car

built = exported_car()
for layer in (built.fixed, built.paint, built.lit, built.glass):
    assert layer.geometry["minecraft:geometry"][0]["bones"]`);
});

it("matches a freshly painted SUV", async () => {
  await python.run(`from suv_fixtures import Model, painted_car
from suv_plate_model import build_car

cubes, tags = build_car()
assert painted_car() == Model(tuple(cubes), tuple(tags))`);
});

it("matches the standalone cabin build for the dash", async () => {
  await python.run(`import suv_plate_dash
from suv_fixtures import painted_component
from suv_plate_model import SuvKit

dash = painted_component("dash")
assert painted_component(name="dash") is dash
kit = SuvKit().area("interior")
suv_plate_dash.build(kit)
assert list(zip(*dash, strict=True)) == list(zip(kit.cubes, kit.tags, strict=True))`);
});
