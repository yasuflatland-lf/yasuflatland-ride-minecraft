import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string) =>
  python.run(
    "import sys, math\nsys.path.insert(0, 'tools')\nimport geo_doc, cube_tilt\n" +
      script,
  );

it("rounds nested floats idempotently and represents integral results as integers", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.oneof(
        fc.double({ noNaN: true, noDefaultInfinity: true }),
        fc.integer({ min: -20000, max: 20000 }).map((n) => n / 10000),
        fc.constant(-0),
      ),
      fc.constantFrom(3, 4),
      async (value, decimals) => {
        await run(`x = float('${Object.is(value, -0) ? "-0.0" : value}')
doc = geo_doc.rounded({"point": [x]})
result = doc["point"][0]
assert result == round(x, 3)
assert isinstance(result, int) == round(x, 3).is_integer()
assert result != 0 or math.copysign(1, result) == 1
assert geo_doc.rounded(doc) == doc
decimals = ${decimals}
doc = geo_doc.rounded({"point": [x]}, decimals)
result = doc["point"][0]
assert result == round(x, decimals)
assert isinstance(result, int) == round(x, decimals).is_integer()
assert result != 0 or math.copysign(1, result) == 1
assert geo_doc.rounded(doc, decimals) == doc`);
      },
    ),
  );
});

it("assigns distinct slots to non-overlapping swatch squares", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 12 }),
      fc.integer({ min: 2, max: 48 }),
      async (size, count) => {
        await run(`width = ${size}
slots = [f"color_{i}" for i in range(${count})]
occupied = set()
for slot in slots:
    face = geo_doc.swatch_face(slots, width, slot)
    u, v = face["uv"]
    assert face["uv_size"] == [width, width]
    assert 0 <= u < width * width and v >= 0
    assert u % width == v % width == 0
    square = {(u + x, v + y) for x in range(width) for y in range(width)}
    assert occupied.isdisjoint(square)
    occupied.update(square)`);
      },
    ),
  );
});

it("wraps bones in a 1.12.0 document with the default visible bounds", async () => {
  const result = await run(`import json
print(json.dumps(geo_doc.geometry_doc("geometry.test", texture_width=16, texture_height=32, bones=[{"name": "root"}])))`);
  expect(JSON.parse(result)).toEqual({
    format_version: "1.12.0",
    "minecraft:geometry": [
      {
        description: {
          identifier: "geometry.test",
          texture_width: 16,
          texture_height: 32,
          visible_bounds_width: 2,
          visible_bounds_height: 2,
          visible_bounds_offset: [0, 0.5, 0],
        },
        bones: [{ name: "root" }],
      },
    ],
  });
});

it("preserves the point when the cube rotation is zero", async () => {
  await run(
    "assert cube_tilt.game_rotate((3, 2, -1), (-4, 1, 5), (0, 0, 0)) == (3, 2, -1)",
  );
});
