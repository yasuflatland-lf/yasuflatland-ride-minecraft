import fc from "fast-check";
import { afterAll, expect, it, vi } from "vitest";
import { PAINT_BY_DYE } from "../../src/infrastructure/shared/dyes";
import { startPythonWorker } from "../support/pythonWorker";

vi.mock("@minecraft/server", () => ({}));

const python = startPythonWorker({ hashSeed: 0 });
afterAll(() => python.close());
const setup = `import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
palette = load_tool('dye_palette')
`;

it("matches the dye names and Bedrock indices", async () => {
  const values = JSON.parse(
    await python.run(`${setup}
print(json.dumps(palette.DYES))
try:
    palette.dye('unknown')
    raise AssertionError('unknown dye accepted')
except KeyError:
    pass
`),
  ) as [string, number, number[]][];
  expect(values).toHaveLength(16);
  expect(values.map(([, index]) => index)).toEqual(
    Array.from({ length: 16 }, (_, i) => i),
  );
  expect(values.map(([name]) => `minecraft:${name}_dye`).sort()).toEqual(
    Object.keys(PAINT_BY_DYE).sort(),
  );
});

it("multiplies the measured blue and vanilla white", async () => {
  const result = JSON.parse(
    await python.run(`${setup}
print(json.dumps([palette.tint((255,255,255), palette.dye('blue')), palette.tint((222,215,200), palette.dye('white'))]))
`),
  );
  expect(result).toEqual([
    [0x3c, 0x44, 0xaa],
    [217, 215, 199],
  ]);
});

it("never increases a channel above either input", async () => {
  const channel = fc.integer({ min: 0, max: 255 });
  await fc.assert(
    fc.asyncProperty(
      fc.array(
        fc.tuple(
          fc.tuple(channel, channel, channel),
          fc.integer({ min: 0, max: 15 }),
        ),
        { minLength: 1, maxLength: 100 },
      ),
      async (cases) => {
        const result = JSON.parse(
          await python.run(
            `${setup}
cases = json.load(sys.stdin)
print(json.dumps([all(out <= source and out <= color for out, source, color in zip(palette.tint(rgb, palette.DYES[index]), rgb, palette.DYES[index].rgb)) for rgb, index in cases]))
`,
            JSON.stringify(cases),
          ),
        ) as boolean[];
        return result.every(Boolean);
      },
    ),
    { numRuns: 20 },
  );
});

it("tints only the paint texture and preserves its alpha", async () => {
  await python.run(
    `${setup}
from pathlib import Path
rp = Path('packs/yasu_ride_rp')
preview = load_tool('render_preview')
built = load_tool('gen_scooter').build()
_, plain = preview.load_scooter_model(rp, built, None)
_, tinted = preview.load_scooter_model(rp, built, palette.dye('blue'))
fixed = preview.read_png(rp / preview.SCOOTER_TEXTURE)
paint = preview.read_png(rp / preview.SCOOTER_PAINT_TEXTURE)
h = len(fixed)
assert all(row[:len(source)] == source for row, source in zip(plain[:h], fixed))
assert all(row[:len(source)] == source for row, source in zip(plain[h:], paint))
assert tinted[:h] == plain[:h]
for actual, source in zip(tinted[h:], paint):
    assert actual[:len(source)] == [(*palette.tint(pixel[:3], palette.dye('blue')), pixel[3]) for pixel in source]
`,
    "",
  );
}, 120_000);
