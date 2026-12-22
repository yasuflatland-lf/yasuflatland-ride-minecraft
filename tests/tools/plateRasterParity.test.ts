import * as fc from "fast-check";
import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

const setup = `import json, math, struct, sys
sys.path[:0] = ["tools", "tests/support"]
import plate_marks as marks
import plate_raster as raster
import plate_raster_reference as ref
from plate_geometry import Face

face = Face((0, 0, 0), (1, 0, 0), (0, 1, 0))
ink = (90, 20, 180, 127)
base = (10, 31, 42)

def compare(poly, bleed, grid, samples, shapes):
    def render(r, m):
        layers = [m.Mark(getattr(m, name)(*args), colour) for name, args, colour in shapes]
        draw = m.painter(face, base, layers)
        def paint(p):
            colour = draw(p)
            if colour != base:
                return colour
            # Make a one-ulp change in the sampling lattice visible in RGB.
            u, v, _ = p
            x, y = struct.unpack("!QQ", struct.pack("!dd", u, v))
            return (x & 255, y & 255, (x ^ y) & 255, 1 if u < v else 255)
        return r.rasterize(face, r.Outline(poly, bleed), r.Grid(*grid), paint, samples)
    expected = render(ref, ref)
    actual = render(raster, marks)
    assert actual == expected, (poly, bleed, grid, samples, shapes)
`;

it("matches the original plate bytes across sample grids and mark layers", async () => {
  const quarter = fc.integer({ min: -8, max: 8 }).map((n) => n / 4);
  await fc.assert(
    fc.property(
      fc.record({
        concave: fc.boolean(),
        reverse: fc.boolean(),
        bleed: fc.constantFrom(0, 0.125, 0.5, 0.1, -0.25),
        margin: fc.constantFrom(0, 0.5, 0.2, -0.25),
        density: fc.constantFrom(1, 1.5, 2, 2.75),
        samples: fc.integer({ min: 1, max: 4 }),
        x: quarter,
        y: quarter,
        radius: quarter,
        dx: fc.constantFrom(1, -1),
        dy: fc.constantFrom(1, -1),
        order: fc.shuffledSubarray([0, 1, 2, 3], { minLength: 1 }),
        text: fc.constantFrom("F", "8", "A", "R2"),
      }),
      async (input) => {
        await worker.run(
          setup +
            `
case = json.load(sys.stdin)
x, y, radius = case["x"], case["y"], case["radius"]
poly = [(-3, -2), (3, -2), (3, 2), (x, y if case["concave"] else 3), (-3, 2)]
if case["reverse"]:
    poly.reverse()
m = case["margin"]
w, h = 6 + 2*m, max(v for u, v in poly) + 2 + 2*m
grid = (-3-m, -2-m, w, h, math.ceil(w*case["density"]), math.ceil(h*case["density"]))
dx, dy = case["dx"], case["dy"]
shapes = [
    ("Rect", (x-dx, y-dy, x+dx, y+dy, radius), ink),
    ("Ring", (x, y, 0.25, radius, 315, 135), None),
    ("Line", ((-1, 0), (x, y), radius), (20, 50, 70, 0)),
    ("Label", (case["text"], x, y, radius or 1), (80, 90, 30)),
]
compare(poly, case["bleed"], grid, case["samples"], [shapes[i] for i in case["order"]])
`,
          JSON.stringify(input),
        );
      },
    ),
  );
});

it("preserves exact edge, bleed and mark boundaries in both directions", async () => {
  await worker.run(
    setup +
      `
poly = [(-3,-3), (3,-3), (3,3), (1,3), (1,0), (1,0), (-1,0), (-1,3), (-3,3)]
for points in (poly, poly[::-1]):
    for samples in range(1, 5):
        for bleed in (0, math.nextafter(0.5, 0), 0.5):
            compare(points, bleed, (-4.25,-4.25,8.5,8.5,17,17), samples, [])
for name, args in [
    ("Rect", (2, 1, -2, -1)), ("Rect", (2, 1, -2, -1, 1)),
    ("Ring", (0, 0, 1, 2)), ("Line", ((0, 0), (0, 0), 2)),
    ("Line", ((-2, 0), (2, 0), 1)), ("Label", ("F", 0, 0, -5)),
]:
    compare(poly, 0, (4.25,4.25,-8.5,-8.5,17,17), 1, [(name, args, ink)])

# Cancellation can put a hit outside the endpoint box even with zero bleed.
for name, args, u in [
    ("Ring", (-1e16, 0, 0, 1e16), 1),
    ("Line", ((-1e16, 0), (0, 0), 0), 1),
]:
    compare(poly, 0, (u, 0, 0, 0, 1, 1), 1, [(name, args, ink)])
compare([(0,-1e16), (0,0)], 0, (0,1,0,0,1,1), 1, [])
`,
  );
});

it("preserves mark order and label errors at extreme coordinates", async () => {
  await worker.run(
    setup +
      `
for m in (ref, marks):
    draw = m.painter(face, base, [
        m.Mark(m.Rect(0, -1, 2e101, 1), None),
        m.Mark(m.Rect(5e100, -1, 3e101, 1), ink),
    ])
    assert draw((1e101, 0, 0)) == ink

    draw = m.painter(face, base, [m.Mark(m.Label("F", 0, 0, 1), ink)])
    for u, error in [(1e308, OverflowError), (math.nan, ValueError)]:
        try:
            draw((u, 0, 0))
        except error:
            pass
        else:
            raise AssertionError((m.__name__, u, error))
`,
  );
});

it("raises label errors only when the mark is reached", async () => {
  await worker.run(
    setup +
      `
for m in (ref, marks):
    for text, height, error in [("?", 1, ValueError), ("F", 0, ZeroDivisionError),
                                ("F", 1e-300, OverflowError)]:
        draw = m.painter(face, base, [m.Mark(m.Label(text, 0, 0, height), ink),
                                     m.Mark(m.Rect(-1,-1,1,1), None)])
        assert draw((0,0,0)) is None
        try:
            draw((1e50,0,0))
        except error:
            pass
        else:
            raise AssertionError((text, height))
`,
  );
});
