import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

export function checkComponent(
  name: string,
  expected: {
    count: number;
    allocation: number;
    assemblies: Record<string, number>;
    cubes: string;
    tags: string;
  },
) {
  const worker = startPythonWorker();
  afterAll(() => worker.close());

  it(`keeps the SUV ${name} records and stays within allocation`, async () => {
    const output = await worker.run(`
import hashlib, json, sys
sys.path.insert(0, "tools")
import plate_kit
import suv_plate_${name} as component
from suv_plate_model import SuvKit

kit = SuvKit().area("interior")
component.build(kit)
records = plate_kit.to_json(kit.cubes)["cubes"]
tags = [{"area": t.area, "assembly": t.assembly, "region": t.region,
         "density": t.density, "pass": t.pass_} for t in kit.tags]
assert len(tags) == len(records) <= component.ALLOCATION

def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":")).encode()).hexdigest()

result = dict(count=len(records), allocation=component.ALLOCATION, assemblies=component.ASSEMBLIES,
              cubes=digest(records), tags=digest(tags))
print(json.dumps(result))
`);
    expect(JSON.parse(output)).toEqual(expected);
  });
}
