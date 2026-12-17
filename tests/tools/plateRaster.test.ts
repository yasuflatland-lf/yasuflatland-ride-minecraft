import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

const setup = `import sys
sys.path.insert(0, "tools")
from plate_geometry import Face
from plate_raster import Grid, Outline, Tex, rasterize

face = Face((10,20,30), (0,1,0), (0,0,-1))
outline = Outline([(0,0), (2,0), (2,2), (0,2)], 0.25)
`;

it("includes the polygon and its bleed through the exact edge distance", async () => {
  await worker.run(
    setup +
      `
assert outline.covers(1, 1)
assert outline.covers(-0.25, 1)
assert not outline.covers(-0.251, 1)
assert not outline.covers(-0.25, -0.25)
`,
  );
});

it("paints texel centres in face coordinates and wraps truncated channels", async () => {
  await worker.run(
    setup +
      `
grid = Grid(0, 0, 2, 2, 2, 1)
tex = rasterize(face, outline, grid, lambda p: (-1.5, p[1]*2, p[2]+256))
assert tex == Tex(2, 1, bytes([255,41,29,255, 255,43,29,255]))
`,
  );
});

it("rounds the visible sample mean up and retains the centre alpha", async () => {
  await worker.run(
    setup +
      `
def paint(p):
    u, v = face.local(p)
    if u == 1:
        return (0,0,0,73)
    if v < 1:
        return (200,200,200,0)
    return (u, 2*v, 10 if u < 1 else 11)

tex = rasterize(face, outline, Grid(0,0,2,2,1,1), paint, samples=2)
assert tex.rgba == bytes([1,3,11,73])
`,
  );
});

it("leaves a missing centre transparent even with visible subsamples", async () => {
  await worker.run(
    setup +
      `
paint = lambda p: None if p == face.at(1, 1) else (1,2,3)
assert rasterize(face, outline, Grid(0,0,2,2,1,1), paint, samples=2).rgba == bytes(4)
`,
  );
});

it("rejects grids without a row or column", async () => {
  await worker.run(
    setup +
      `
for columns, rows in [(0,1), (1,0)]:
    try:
        Grid(0,0,2,2,columns,rows)
    except ValueError:
        continue
    raise AssertionError("accepted an empty grid")
`,
  );
});

it("keeps the grid size without calling paint when textures are disabled", async () => {
  await worker.run(
    setup +
      `
from plate_kit import Kit

def unexpected_paint(p):
    raise AssertionError("paint called with textures disabled")

kit = Kit(textures=False)
kit.flat(face.quad(0,0,3,2), unexpected_paint, axis=face.u, res=2, bleed=0)
assert kit.cubes[0].tex == Tex(6, 4, bytes(6 * 4 * 4))
`,
  );
});
