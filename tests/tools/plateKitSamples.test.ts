import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());
const setup = `import json, sys
sys.path.insert(0, "tools")
from plate_kit import Kit
from plate_marks import Face, Mark, Rect, painter
face = Face((0,0,0), (1,0,0), (0,1,0))
square = face.quad(0,0,2,2)
kit = Kit()
`;

it("rounds half-texel RGB means up and keeps centre coverage binary", async () => {
  await worker.run(
    setup +
      `
paint = painter(face, (0,10,20), [
    Mark(Rect(0,0,0.5,2), (201,20,100)),
    Mark(Rect(0,1.4,2,2), None),
])
kit.flat(square, paint, res=1, bleed=0, samples=4)
assert list(kit.cubes[0].tex.rgba) == [101,15,60,255, 0,10,20,255] + [0]*8
`,
  );
});

it("ignores missing and clipped samples and keeps the centre glass alpha", async () => {
  await worker.run(
    setup +
      `
def paint(p):
    x, y, _ = p
    if x < 0.4:
        return None
    return (x*80, y*80, 10, 73 if x == 0.5 else 120)
kit.flat([(0,0,0),(2,0,0),(0,2,0)], paint, axis=face.u, res=1, bleed=0.1, margin=0, samples=2)
rgba = kit.cubes[0].tex.rgba
assert list(rgba[:4]) == [60,40,10,73]
assert list(rgba[4:8]) == [113,33,10,120]
assert list(rgba[12:]) == [0]*4
`,
  );
});

it("matches default plate bytes for one sample", async () => {
  const size = fc.integer({ min: 1, max: 10 });
  await fc.assert(
    fc.asyncProperty(
      size,
      size,
      fc.integer({ min: 0, max: 255 }),
      async (w, h, c) => {
        await worker.run(
          setup +
            `
w, h, c = json.load(sys.stdin)
points = [(0,0,0), (w,0,0), (w/3,h,0)]
paint = lambda p: (p[0]*c, p[1]*c, c) if p[1] < h/2 else None
kit.flat(points, paint)
kit.flat(points, paint, samples=1)
assert kit.cubes[0] == kit.cubes[1]
`,
          JSON.stringify([w, h, c]),
        );
      },
    ),
  );
});

it("rejects invalid sample counts", async () => {
  for (const samples of ["0", "-1", "1.5", "True"]) {
    await expect(
      worker.run(
        `${setup}kit.flat(square, lambda p: None, samples=${samples})`,
      ),
    ).rejects.toThrow("ValueError");
  }
});
