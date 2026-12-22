import * as fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string, input: unknown = null) =>
  python.run(
    `import json, sys
from types import ModuleType
sys.path.insert(0, "tools")
from area_budget import AreaOverBudget, check_allocation, collect_assemblies

def area(name, allocation, assemblies):
    module = ModuleType(name)
    module.ALLOCATION = allocation
    module.ASSEMBLIES = assemblies
    return module

${script}`,
    JSON.stringify(input),
  );

it("rejects a duplicate assembly across areas", async () => {
  await expect(
    run(`
areas = {"body": area("body", 20, {"body_shell": 8}),
         "doors": area("doors", 12, {"body_shell": 4})}
collect_assemblies(areas, "fixture")
`),
  ).rejects.toThrow("Duplicate fixture assembly 'body_shell' in area doors");
});

it("requires the area name followed by an underscore", async () => {
  await expect(
    run(`
collect_assemblies({"body": area("body", 20, {"bodyshell": 8})}, "fixture")
`),
  ).rejects.toThrow(
    "fixture assembly 'bodyshell' in area body must start with 'body_'",
  );
});

it("reports the owner, area, count and allocation when an area runs over", async () => {
  await run(`
areas = {"body": area("body", 20, {}), "doors": area("doors", 12, {})}
try:
    check_allocation({"body": 19, "doors": 13}, areas, "fixture")
except AreaOverBudget as error:
    assert str(error) == "fixture area doors built 13 cubes, exceeding its allocation of 12"
else:
    raise AssertionError("Accepted an area over its allocation")
`);
});

it("collects valid declarations and accepts counts within each allocation", async () => {
  await fc.assert(
    fc.property(
      fc.nat({ max: 100 }),
      fc.nat({ max: 100 }),
      fc.nat({ max: 100 }),
      async (body, doors, spare) => {
        await run(
          `body, doors, spare = json.load(sys.stdin)
areas = {"body": area("body", body, {"body_shell": body}),
         "doors": area("doors", doors + spare, {"doors_hinges": doors}),
         "lamps": area("lamps", 0, {})}
assert collect_assemblies(areas, "fixture") == {"body_shell": body, "doors_hinges": doors}
check_allocation({"body": body, "doors": doors, "lamps": 0}, areas, "fixture")
`,
          [body, doors, spare],
        );
      },
    ),
  );
});
