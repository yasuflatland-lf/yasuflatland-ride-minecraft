import * as fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string, input?: string) =>
  python.run(
    `import json, sys
sys.path.insert(0, "tools")
from area_cubes import AreaCubes
${script}`,
    input,
  );

it("keeps area_cubes independent of vehicle kinds", async () => {
  await run(`import ast
from pathlib import Path

kinds = Path("src/domain/vehicle/kinds")
prefixes = tuple(f"{kind.name}_" for kind in kinds.iterdir() if kind.is_dir())
path = Path("tools/area_cubes.py")
for node in ast.walk(ast.parse(path.read_text())):
    if isinstance(node, ast.Import):
        names = [alias.name for alias in node.names]
    elif isinstance(node, ast.ImportFrom):
        names = [node.module or "", *(alias.name for alias in node.names)]
    elif (isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
          and node.func.id == "load_tool"):
        names = [node.args[0].value]
    else:
        continue
    for name in names:
        assert not name.rsplit(".", 1)[-1].startswith(prefixes), (path, name)
`);
});

it("merges bones and assembly members in call order", async () => {
  const cube = fc.tuple(
    fc.constantFrom("body", "glass", "seat", "door"),
    fc.constantFrom("shell", "trim", null),
  );
  const areas = fc.array(fc.array(cube, { maxLength: 12 }), {
    minLength: 2,
    maxLength: 8,
  });
  const cases = await fc.sample(areas, { numRuns: 120 });
  const results = JSON.parse(
    await run(
      `results = []
for index, areas in enumerate(json.load(sys.stdin)):
    merged = AreaCubes()
    cubes = [(bone, assembly, {"id": [area_index, cube_index]})
             for area_index, entries in enumerate(areas)
             for cube_index, (bone, assembly) in enumerate(entries)]
    for area_index in range(len(areas)):
        area = AreaCubes()
        for bone, assembly, cube in cubes:
            if cube["id"][0] == area_index:
                area.add(bone, cube, assembly)
        assert merged.merge(area) is merged, (index, areas)
    bones = list(dict.fromkeys(bone for bone, _, _ in cubes))
    assemblies = list(dict.fromkeys(name for _, name, _ in cubes if name is not None))
    assert list(merged) == bones, (index, areas)
    assert list(merged.assemblies) == assemblies, (index, areas)
    for bone in bones:
        assert merged[bone] == [cube for key, _, cube in cubes if key == bone], (index, areas)
    for name in assemblies:
        members = [cube for _, assembly, cube in cubes if assembly == name]
        assert merged.assemblies[name] == members, (index, areas)
        assert all(actual is expected for actual, expected in zip(merged.assemblies[name], members)), (index, areas)
    results.append(True)
print(json.dumps(results))`,
      JSON.stringify(cases),
    ),
  );
  expect(results).toHaveLength(cases.length);
  results.forEach((result: unknown, index: number) => {
    expect(result, `case ${index}: ${JSON.stringify(cases[index])}`).toBe(true);
  });
});

it("keeps the original lists supplied by mapping and keyword bones", async () => {
  await run(`body, seat = [], []
area = AreaCubes({"body": body}, seat=seat)
assert area["body"] is body
assert area["seat"] is seat
assert list(area) == ["body", "seat"]
`);
});
