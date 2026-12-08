import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { PAINTS } from "../../src/domain/shared/paint";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());
const setup = `import json, sys
sys.path.insert(0, "tools")
from sportsboat_palette import HULL_PAINTS, paint_shades
`;
it("preserves the game's sixteen paint variant slots", async () => {
  expect(PAINTS).toHaveLength(16);
  expect(
    JSON.parse(
      await worker.run(`${setup}print(json.dumps(list(HULL_PAINTS)))`),
    ),
  ).toEqual(PAINTS);
});
it("lightens each channel toward white and darkens it toward black", async () => {
  const channel = fc.integer({ min: 0, max: 255 });
  await fc.assert(
    fc.asyncProperty(fc.tuple(channel, channel, channel), async (base) => {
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
