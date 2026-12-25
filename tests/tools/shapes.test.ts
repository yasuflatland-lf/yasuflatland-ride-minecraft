import * as fc from "fast-check";
import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string) =>
  python.run(`import sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
shapes = load_tool("shapes")
Rect, Cuboid = shapes.Rect, shapes.Cuboid
cube_ops = load_tool("cube_ops")
ordered_extent = cube_ops.ordered_extent
${script}`);

it("shares rectangle and cuboid classes across generator tools", async () => {
  await run(`region = load_tool("swatch_atlas").Region("sample", 0, 0, 1, 1)
uv = load_tool("region_atlas").UvRect(0, 0, 1, 1)
assert type(region.rect) is Rect
assert type(uv.texels()) is Rect
assert cube_ops.Cuboid is Cuboid`);
});

const cell = fc.integer({ min: -64, max: 64 });
const corners = fc.tuple(cell, cell, cell, cell);

it("intersects half-open cells and includes exactly the points whose unit cells fit", async () => {
  await fc.assert(
    fc.property(corners, corners, cell, cell, async (first, second, x, y) => {
      await run(`def rect(x,y,u,v):
    return Rect(min(x,u), min(y,v), max(x,u), max(y,v))
a, b = rect(${first}), rect(${second})
common = a.intersect(b)
assert common == b.intersect(a)
xs = set(range(a.x0,a.x1)) & set(range(b.x0,b.x1))
ys = set(range(a.y0,a.y1)) & set(range(b.y0,b.y1))
assert (common.area if common else 0) == len(xs)*len(ys)
assert a.overlaps(b) == (common is not None)
if common is not None:
    assert a.contains(common) and b.contains(common)
    assert 0 < common.area <= min(a.area, b.area)
if a.contains(b) and b.area:
    assert common == b
x, y = ${x}, ${y}
assert a.contains_point(x,y) == a.contains(Rect(x,y,x+1,y+1))
assert a == Rect.of_size(a.x0,a.y0,a.w,a.h)
assert a.area == (a.x1-a.x0)*(a.y1-a.y0)`);
    }),
  );
});

it("rejects a reversed pair on either axis", async () => {
  await fc.assert(
    fc.property(
      cell,
      cell,
      fc.integer({ min: 1, max: 64 }),
      async (x, y, gap) => {
        await run(`x,y,gap = ${x},${y},${gap}
for end in [(x-gap,y), (x,y-gap)]:
    try:
        Rect(x,y,*end)
    except ValueError:
        continue
    raise AssertionError(end)`);
      },
    ),
  );
});

const coordinate = fc.double({ min: -1000, max: 1000, noNaN: true });
const point = fc.tuple(coordinate, coordinate, coordinate);

it("preserves model extents, nested containment and symmetric overlap", async () => {
  await fc.assert(
    fc.property(point, point, point, point, async (p, q, r, s) => {
      await run(`p,q,r,s = ${JSON.stringify([p, q, r, s])}
def bounds(a,b):
    return Cuboid.from_corners(*map(min,a,b), *map(max,a,b))
a,b = bounds(p,q), bounds(r,s)
lo,hi = list(map(min,p,q)), list(map(max,p,q))
assert a.origin == lo and a.size == [y-x for x,y in zip(lo,hi)]
assert ordered_extent(*lo,*hi) == (a.origin,a.size)
assert a.contains(a)
assert a.overlaps(b) == b.overlaps(a)
low, mid1, mid2, high = zip(*(sorted(axis) for axis in zip(p,q,r,s)))
outer, middle, inner = bounds(low,high), bounds(low,mid2), bounds(mid1,mid2)
assert outer.contains(middle) and middle.contains(inner) and outer.contains(inner)
assert not a.overlaps(Cuboid.from_corners(hi[0],lo[1],lo[2],hi[0]+1,hi[1],hi[2]))`);
    }),
  );
});

it("reads unrotated cube bounds and applies tolerance at room boundaries", async () => {
  await run(`cube = Cuboid.from_cube({"origin":[1,2,3], "size":[2,3,4], "uv":{}, "rotation":[0,90,0]})
assert cube == Cuboid.from_corners(1,2,3,3,5,7)
shifted = Cuboid.from_corners(1,2,3,3.001,5,7)
room = Cuboid.from_corners(3,2,3,4,5,7)
assert not cube.contains(shifted) and cube.contains(shifted,tolerance=0.002)
assert shifted.overlaps(room) and not shifted.overlaps(room,tolerance=0.002)`);
});
