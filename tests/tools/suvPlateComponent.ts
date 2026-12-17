import { afterAll, expect, it } from "vitest";
import { type PythonWorker, startPythonWorker } from "../support/pythonWorker";

// Python preamble for cabin component checks.
export const CABIN = `
from suv_fixtures import painted_component
from suv_plate_model import SuvKit

def build(module, *, textures=True):
    # Textured builds return the per-process cached, unmodified component selected by module name.
    # Tests that patch or change a component must build their own SuvKit.
    if textures:
        name = module.__name__.removeprefix("suv_plate_")
        return list(zip(*painted_component(name), strict=True))
    kit = SuvKit(textures=False).area("interior")
    module.build(kit)
    return list(zip(kit.cubes, kit.tags, strict=True))

def bounds(cube):
    for i, center in enumerate(cube.center):
        radius = sum(abs(axis[i]) * width / 2 for axis, width in zip(cube.basis, cube.size))
        yield center - radius, center + radius
`;

export function checkComponent(
  name: string,
  expected: {
    count: number;
    allocation: number;
    assemblies: Record<string, number>;
    cubes: string;
    tags: string;
  },
): PythonWorker {
  const worker = startPythonWorker();
  afterAll(() => worker.close());

  it(`keeps the SUV ${name} records and stays within allocation`, async () => {
    const output = await worker.run(`
import hashlib, json
import plate_kit
import suv_plate_${name} as component
from suv_fixtures import painted_component

cubes, cube_tags = painted_component("${name}")
records = plate_kit.to_json(cubes)["cubes"]
tags = [{"area": t.area, "assembly": t.assembly, "region": t.region,
         "density": t.density, "pass": t.pass_} for t in cube_tags]
assert len(tags) == len(records) <= component.ALLOCATION

def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":")).encode()).hexdigest()

result = dict(count=len(records), allocation=component.ALLOCATION, assemblies=component.ASSEMBLIES,
              cubes=digest(records), tags=digest(tags))
print(json.dumps(result))
`);
    expect(JSON.parse(output)).toEqual(expected);
  });

  return worker;
}
