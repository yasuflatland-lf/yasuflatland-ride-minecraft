import * as fc from "fast-check";
import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string) =>
  python.run(`import sys
sys.path.insert(0, 'tools')
from rgb import rgb, rgba
from dye_palette import multiply
${script}`);
const channel = fc.integer({ min: 0, max: 255 });
const colour = fc.tuple(channel, channel, channel);

it("preserves channel tuples and defaults to opaque alpha", async () => {
  await fc.assert(
    fc.property(colour, channel, async (c, alpha) => {
      await run(`channels = (${c})
assert rgb(*channels) == channels
assert rgba(*channels) == (*channels,255)
assert rgba(*channels,${alpha}) == (*channels,${alpha})`);
    }),
  );
});

it("rejects invalid channels in every position", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ max: -1 }),
      fc.integer({ min: 256 }),
      channel,
      async (low, high, n) => {
        await run(`for invalid in (${low},${high},float(${n}),${n}+0.5,True,False):
    for factory, count in [(rgb,3),(rgba,4)]:
        for i in range(count):
            args = [0]*count
            args[i] = invalid
            try:
                factory(*args)
            except ValueError as error:
                assert str(error) == "Colour channels must be integers between 0 and 255"
            else:
                raise AssertionError(args)`);
      },
    ),
  );
});

it("keeps multiplied colours in range and preserves them under white", async () => {
  await fc.assert(
    fc.property(colour, colour, async (a, b) => {
      await run(`a,b = (${a}),(${b})
assert all(0 <= c <= 255 for c in multiply(a,b))
assert multiply(a,(255,255,255)) == a`);
    }),
  );
});
