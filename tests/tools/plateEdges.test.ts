import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());
const setup = `import json, math, sys
sys.path.insert(0, "tools")
from plate_edges import edge_bar
from plate_kit import Kit, add, sub, mul, norm, cross
kit = Kit()
paint = lambda p: (5, 10, 15)
`;

it("puts both ends of a slanted edge on opaque plate corners with outward winding", async () => {
  const component = fc.integer({ min: 1, max: 8 });
  await fc.assert(
    fc.asyncProperty(
      component,
      component,
      component,
      fc.boolean(),
      async (x, y, z, extend) => {
        await worker.run(
          setup +
            `
x, y, z, extend = json.load(sys.stdin)
a = (3, -4, 1)
b = add(a, (x, y, -z))
outward = (0, 1, 0)
ea, eb = (0.25, 0.75) if extend else (0, 0)
edge_bar(kit, a, b, outward, 0.5, paint, extend=(ea, eb), res=2, thick=0.1, samples=2)
cube, = kit.cubes
ex, ey, ez = cube.basis
w, h, thick = cube.size
d = norm(sub(b, a))
mid = sub(cube.center, mul(ey, h/2))
assert math.dist(sub(mid, mul(ex, w/2)), sub(a, mul(d, ea))) < 1e-9
assert math.dist(add(mid, mul(ex, w/2)), add(b, mul(d, eb))) < 1e-9
assert math.dist(ez, norm(cross(d, outward))) < 1e-9
assert abs(h - 0.5) < 1e-9 and thick == 0.1
assert set(cube.tex.rgba[3::4]) == {255}
`,
          JSON.stringify([x, y, z, extend]),
        );
      },
    ),
  );
});

it("rejects degenerate bars and padding overrides", async () => {
  for (const args of ["a, a, up, 1", "a, b, b, 1", "a, b, up, 0"]) {
    await expect(
      worker.run(
        setup +
          `a, b, up = (0,0,0), (1,0,0), (0,1,0)
edge_bar(kit, ${args}, paint)`,
      ),
    ).rejects.toThrow("ValueError");
  }
  await expect(
    worker.run(
      `${setup}edge_bar(kit, (0,0,0), (1,0,0), (0,1,0), 1, paint, margin=1)`,
    ),
  ).rejects.toThrow("TypeError");
});
