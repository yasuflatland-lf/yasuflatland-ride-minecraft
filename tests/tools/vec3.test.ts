import * as fc from "fast-check";
import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const setup = `
import sys
sys.path.insert(0, 'tools')
import vec3
`;
const component = fc.integer({ min: -1000, max: 1000 });
const vector = fc.tuple(component, component, component);

it("preserves orthogonality, antisymmetry and additive inverses", async () => {
  await fc.assert(
    fc.property(vector, vector, async (a, b) => {
      await python.run(`${setup}
a, b = (${a}), (${b})
product = vec3.cross(a, b)
assert vec3.dot(product, a) == 0
assert product == vec3.mul(vec3.cross(b, a), -1)
assert vec3.sub(vec3.add(a, b), b) == a
`);
    }),
  );
});

it("re-exports the same dot product through plate_geometry", async () => {
  await python.run(`${setup}
import plate_geometry
assert plate_geometry.dot is vec3.dot
`);
});
