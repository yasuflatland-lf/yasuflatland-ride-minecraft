import * as fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());
const setup = `import json, sys
sys.path.insert(0, "tools")
from sportsboat_palette import TINT_SHADES, paint_shades
from dye_palette import DYES, tint
`;
it("keeps each tinted channel between the dark and light shades for every dye", async () => {
  const result = await worker.run(`${setup}
for dye in DYES:
    base, light, dark = (tint(shade,dye) for shade in TINT_SHADES)
    assert all(d <= b <= l for d,b,l in zip(dark,base,light,strict=True)), dye.name
print(len(DYES))`);
  expect(JSON.parse(result)).toBe(16);
});
it("lightens each channel toward white and darkens it toward black", async () => {
  const channel = fc.integer({ min: 0, max: 255 });
  await fc.assert(
    fc.property(fc.tuple(channel, channel, channel), async (base) => {
      const result = await worker.run(
        `${setup}print(json.dumps(paint_shades(tuple(json.load(sys.stdin)))))`,
        JSON.stringify(base),
      );
      expect(JSON.parse(result)).toEqual([
        base,
        base.map((c) => Math.round(c + (255 - c) * 0.12)),
        base.map((c) => Math.round(c * 0.55)),
      ]);
    }),
  );
});
