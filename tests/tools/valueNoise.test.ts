import * as fc from "fast-check";
import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const setup = `
import sys
sys.path.insert(0, 'tools')
from value_noise import hash_noise, noise
`;
const point = fc.double({ min: -1e4, max: 1e4, noNaN: true });

it("matches the hash at integer coordinates", async () => {
  await fc.assert(
    fc.property(
      fc.integer(),
      fc.integer(),
      fc.integer(),
      async (x, y, seed) => {
        await python.run(`${setup}
args = (${x}, ${y}, ${seed})
assert noise(*args) == hash_noise(*args)
`);
      },
    ),
  );
});

it("bounds interpolated noise and scales unsigned 16-bit samples", async () => {
  await fc.assert(
    fc.property(point, point, fc.integer(), async (x, y, seed) => {
      await python.run(`${setup}
args = (${x}, ${y}, ${seed})
assert -1 <= noise(*args) <= 1
sample = hash_noise(*args, integer=True)
assert type(sample) is int and 0 <= sample <= 65535
assert hash_noise(*args, integer=False) == sample / 32767.5 - 1
`);
    }),
  );
});
