import * as fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = async (script: string) =>
  JSON.parse(
    await python.run(`import itertools, json, sys
sys.path.insert(0, 'tools')
from cube_tilt import corners, cube_matrix
from plate_export import convert, face_rects, tile
from plate_kit import Cube, Tex
${script}`),
  );

describe.each([{ frame: [-1, 1, -1] }, { frame: [1, 1, 1] }])(
  "plate export with frame $frame",
  ({ frame }) => {
    const frameTuple = `(${frame.join(",")})`;

    it("preserves every rotated source corner and detects a mirrored basis", async () => {
      const angle = fc.integer({ min: -180, max: 180 });
      await fc.assert(
        fc.property(
          angle,
          angle,
          angle,
          fc.boolean(),
          async (x, y, z, mirrored) => {
            const [error, actualMirrored] =
              await run(`basis = list(zip(*cube_matrix((${x},${y},${z}))))
if ${mirrored ? "True" : "False"}:
    basis[0] = tuple(-v for v in basis[0])
source = Cube('panel', (3,5,7), (2,4,6), basis, (255,255,255), None)
frame = ${frameTuple}
shape, mirrored = convert(source, frame)
actual = corners(shape)
wanted = [[g*(source.center[i]+sum(signs[j]*source.size[j]*basis[j][i] for j in range(3)))
           for i,g in enumerate(frame)] for signs in itertools.product((-.5,.5), repeat=3)]
error = max(min(max(abs(a-b) for a,b in zip(p,q)) for q in actual) for p in wanted)
print(json.dumps([error, mirrored]))`);
            expect(error).toBeLessThan(0.01);
            expect(actualMirrored).toBe(mirrored);
          },
        ),
        { numRuns: 20 },
      );
    });

    it.each([false, true])(
      "maps the same texels to the north and south faces (mirrored %s)",
      async (mirrored) => {
        const [rects, samples] =
          await run(`rgba = bytes((1,0,0,255, 2,0,0,255, 3,0,0,180, 4,0,0,255))
basis = ((${mirrored ? -1 : 1},0,0), (0,1,0), (0,0,1))
source = Cube('panel', (3,5,7), (2,2,.1), basis, None, Tex(2,2,rgba))
_, mirrored = convert(source, ${frameTuple})
art = tile(source, mirrored)
faces = face_rects(art, plate=True)
def sample(rect):
    return [art.rgba[4*(int(rect.v+rect.h*(y+.5)/2)*art.w+int(rect.u+rect.w*(x+.5)/2))]
            for y in range(2) for x in range(2)]
print(json.dumps([
    {side: [r.u,r.v,r.w,r.h] for side,r in faces.items()},
    {side: sample(r) for side,r in faces.items()},
]))`);
        expect(rects).toEqual({ north: [0, 0, 2, 2], south: [2, 0, -2, 2] });
        expect(samples).toEqual({
          north: mirrored ? [3, 4, 1, 2] : [4, 3, 2, 1],
          south: mirrored ? [4, 3, 2, 1] : [3, 4, 1, 2],
        });
      },
    );
  },
);

it("gives every solid face the inner 2x2 of its swatch", async () => {
  const [rects, width, height, rgba] =
    await run(`basis = ((1,0,0), (0,1,0), (0,0,1))
source = Cube('block', (0,0,0), (2,2,2), basis, (1,2,3), None)
art = tile(source, False)
faces = face_rects(art, plate=False)
print(json.dumps([
    {side: [r.u,r.v,r.w,r.h] for side,r in faces.items()},
    art.w, art.h, list(art.rgba),
]))`);
  expect(width).toBe(4);
  expect(height).toBe(4);
  expect(rgba).toEqual(Array.from({ length: 16 }, () => [1, 2, 3, 255]).flat());
  expect(rects).toEqual({
    north: [1, 1, 2, 2],
    south: [1, 1, 2, 2],
    east: [1, 1, 2, 2],
    west: [1, 1, 2, 2],
    up: [1, 1, 2, 2],
    down: [1, 1, 2, 2],
  });
});
