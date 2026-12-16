import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { type Cube, type Triple, turnedCorners } from "../support/geometry";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());
type Point = [number, number];
type Plane = "zy" | "xy";
const run = async <T>(expression: string, input: unknown): Promise<T> =>
  JSON.parse(
    await python.run(
      `
import json, sys
sys.path.insert(0, 'tools')
from smooth_panels import Span, simplify, edge_plates, outline_plates
args = json.load(sys.stdin)
span = Span(-2, 3)
def cubes(plates):
    return [{k:v for k,v in p._asdict().items() if v is not None} for p in plates]
print(json.dumps(${expression}))
`,
      JSON.stringify(input),
    ),
  );

function at<T>(xs: T[], i: number): T {
  const x = xs[(i + xs.length) % xs.length];
  if (x === undefined) throw Error("missing vertex");
  return x;
}
function buildCorners(cube: Cube): Triple[] {
  // Integer thousandths keep (x + width) - width exact across the mirror.
  const units = ([x, y, z]: Triple): Triple => [
    Math.round(x * 1000),
    Math.round(y * 1000),
    Math.round(z * 1000),
  ];
  const [x, y, z] = units(cube.origin);
  const size = units(cube.size);
  const { rotation } = cube;
  // Match gen_bulldozer.mirror_x before applying the game's turns.
  const game: Cube = { origin: [-(x + size[0]), y, z], size };
  if (cube.pivot && rotation) {
    const pivot = units(cube.pivot);
    game.pivot = [-pivot[0], pivot[1], pivot[2]];
    game.rotation = [rotation[0], -rotation[1], rotation[2]];
  }
  const corners = turnedCorners({ name: "root" }, game);
  // Mirroring swaps the low and high x corners (bit 4).
  return corners.map((_, i) => {
    const [u, v, w] = at(corners, i ^ 4);
    // A vertex on a mirror axis can acquire a negative zero in either plane.
    return [(-u + 0) / 1000, (v + 0) / 1000, (w + 0) / 1000];
  });
}
function project(cube: Cube, plane: Plane): Point[] {
  const corners = buildCorners(cube);
  const axis = plane === "zy" ? 2 : 0;
  // turnedCorners orders corners by 4x + 2y + z. Walk the low face in perimeter order.
  const bit = axis === 2 ? 1 : 4;
  return [0, bit, bit + 2, 2].map((i) => {
    const p = at(corners, i);
    return [p[axis], p[1]];
  });
}
const delta = ([x, y]: Point, [u, v]: Point): Point => [u - x, v - y];
const dot = ([x, y]: Point, [u, v]: Point) => x * u + y * v;
const cross = ([x, y]: Point, [u, v]: Point) => x * v - y * u;
function distance(p: Point, a: Point, b: Point) {
  const ab = delta(a, b);
  const t = Math.min(1, Math.max(0, dot(delta(a, p), ab) / (dot(ab, ab) || 1)));
  return Math.hypot(p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1]);
}
function inside(p: Point, polygon: Point[], epsilon = 0) {
  let odd = false;
  for (const [i, a] of polygon.entries()) {
    const b = at(polygon, i + 1);
    if (distance(p, a, b) <= epsilon) return true;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < a[0] + ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1])
    )
      odd = !odd;
  }
  return odd;
}
function checkFill(points: Point[], plates: Point[][], depth: number) {
  for (const p of plates.flat())
    if (!inside(p, points, 0.01)) throw Error(`outside ${p}`);
  const radii = points.map((p, i) => {
    const a = delta(p, at(points, i + 1)),
      b = delta(p, at(points, i - 1));
    return cross(a, b) > 0 && dot(a, b) > 0
      ? (depth * Math.hypot(...a) * Math.hypot(...b)) / cross(a, b)
      : 0;
  });
  function check(p: Point) {
    if (plates.some((rect) => inside(p, rect, 0.01))) return;
    if (
      points.some((q, i) => Math.hypot(...delta(p, q)) <= at(radii, i) + 0.01)
    )
      return;
    throw Error(`uncovered ${p}`);
  }
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    for (const [j, [x, y]] of points.entries()) {
      const [u, v] = at(points, j + 1);
      check([x + t * (u - x), y + t * (v - y)]);
    }
    for (let j = 0; j <= 24; j++) {
      const p: Point = [
        Math.min(...xs) + t * (Math.max(...xs) - Math.min(...xs)),
        Math.min(...ys) + (j / 24) * (Math.max(...ys) - Math.min(...ys)),
      ];
      if (inside(p, points)) check(p);
    }
  }
}

function checkStrips(
  points: Point[],
  cubes: Cube[],
  depth: number,
  horizontal: boolean,
) {
  const axis = horizontal ? 1 : 2;
  const width = horizontal ? 1 : 0;
  const along = horizontal ? 0 : 1;
  let previousEnd: number | undefined;
  for (const cube of cubes) {
    if (cube.rotation) continue;
    const start = cube.origin[axis];
    const size = cube.size[axis];
    if (previousEnd !== undefined) expect(start + 0).toBe(previousEnd + 0);
    previousEnd = Math.round((start + size) * 1000) / 1000;
    for (const [i, a] of points.entries()) {
      const b = at(points, i + 1);
      if (
        previousEnd <= Math.min(a[width], b[width]) + 0.0005 ||
        start >= Math.max(a[width], b[width]) - 0.0005
      )
        continue;
      const sine = Math.abs(b[along] - a[along]) / Math.hypot(...delta(a, b));
      // Each boundary can round by half a thousandth of a pixel.
      expect(size * sine).toBeLessThanOrEqual(0.95 * depth + 0.001);
    }
  }
}

const convex = fc
  .tuple(
    fc.integer({ min: 3, max: 9 }),
    fc.integer({ min: 3, max: 10 }),
    fc.integer({ min: 0, max: 89 }),
  )
  .map(([n, r, angle]) =>
    Array.from({ length: n }, (_, i): Point => {
      const a = (angle * Math.PI) / 180 + (i * 2 * Math.PI) / n;
      return [r * Math.cos(a), 6 * Math.sin(a)];
    }),
  );
const curves = fc
  .array(
    fc.tuple(fc.integer({ min: -6, max: -2 }), fc.integer({ min: 2, max: 6 })),
    { minLength: 4, maxLength: 7 },
  )
  .map((rows) => [
    ...rows.map(([y], i): Point => [i * 3, y]),
    ...rows.map(([, y], i): Point => [i * 3, y]).reverse(),
  ]);
const fill = (points: Point[], depth: number, horizontal: boolean) =>
  run<[Cube[], Cube[]]>(
    "[cubes(outline_plates(args[0],args[1],span,p,p[0] if args[2] else 'y')) for p in ('zy','xy')]",
    [points, depth, horizontal],
  );

it("joins fractional strip boundaries at export precision in both directions", async () => {
  // Recomputing the peak from three equal steps gives 1.0034999999999998.
  const outline: Point[] = [
    [-3, 0],
    [5, 0],
    [5, 4],
    [1.0035, 5],
    [-3, 4],
  ];
  for (const horizontal of [true, false]) {
    const [plates] = await fill(outline, 0.4, horizontal);
    expect(plates.filter((p) => !p.rotation).length).toBeGreaterThan(1);
    checkStrips(outline, plates, 0.4, horizontal);
  }
});

for (const [name, shape] of [
  ["convex", convex],
  ["piecewise", curves],
] as const) {
  it(`fills ${name} outlines in both planes and strip directions`, async () => {
    await fc.assert(
      fc.asyncProperty(
        shape,
        fc.boolean(),
        fc.integer({ min: 2, max: 8 }),
        async (points, horizontal, d) => {
          if (horizontal) points = points.map(([x, y]) => [-y, x]);
          const depth = d / 10;
          const [zy, xy] = await fill(points, depth, horizontal);
          const faces = zy.map((c) => project(c, "zy"));
          expect(xy.map((c) => project(c, "xy"))).toEqual(faces);
          for (const [plane, cubes] of [
            ["zy", zy],
            ["xy", xy],
          ] as const) {
            const axis = plane === "zy" ? 0 : 2;
            expect(
              cubes.every(
                (c) =>
                  c.origin[axis] === -2 &&
                  c.size[axis] === 5 &&
                  c.size.every((n) => n > 0),
              ),
            ).toBe(true);
          }
          checkStrips(points, zy, depth, horizontal);
          checkFill(points, faces, depth);
        },
      ),
      { numRuns: 40 },
    );
  });
}

it("fills narrow trapezoids with an acute tip up to their clearance limit", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 2, max: 8 }),
      fc.integer({ min: 2, max: 8 }),
      fc.integer({ min: 2, max: 6 }),
      fc.boolean(),
      async (gap, d, run, horizontal) => {
        // The slant rises 2 over at least 4. Its nearest nonadjacent edge is the left side.
        const limit = gap / 10;
        const depth = d / 10;
        let points: Point[] = [
          [0, 0],
          [limit + 2 * run, 0],
          [limit, 2],
          [0, 2],
        ];
        if (horizontal) points = points.map(([x, y]) => [-y, x]);
        if (depth > limit) {
          await expect(fill(points, depth, horizontal)).rejects.toThrow(
            `ValueError: thickness ${depth} exceeds ${limit} for this outline`,
          );
        }
        const accepted = Math.min(depth, limit);
        const [plates] = await fill(points, accepted, horizontal);
        checkStrips(points, plates, accepted, horizontal);
        checkFill(
          points,
          plates.map((p) => project(p, "zy")),
          accepted,
        );
      },
    ),
    { numRuns: 40 },
  );
});

it("drops a shallow bend and keeps the peak above tolerance", async () => {
  expect(
    await run("simplify(args,.5)", [
      [0, 0],
      [1, 1.2],
      [2, 2],
      [4, 0],
    ]),
  ).toEqual([
    [0, 0],
    [2, 2],
    [4, 0],
  ]);
});

it("keeps every sample within tolerance and reduces a straight line to its endpoints", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.integer({ min: -10, max: 10 }), {
        minLength: 3,
        maxLength: 35,
      }),
      fc.integer({ min: 0, max: 30 }),
      async (ys, d) => {
        const points = ys.map((y, x): Point => [x, y]);
        const line = ys.map((_, x): Point => [x, 3 * x - 4]);
        const [out, straight] = await run<[Point[], Point[]]>(
          "[simplify(path,args[2]) for path in args[:2]]",
          [points, line, d / 10],
        );
        expect(straight).toEqual([line[0], line.at(-1)]);
        expect([out[0], out.at(-1)]).toEqual([points[0], points.at(-1)]);
        expect(
          points.every((p) =>
            out
              .slice(1)
              .some((b, i) => distance(p, at(out, i), b) <= d / 10 + 1e-9),
          ),
        ).toBe(true);
      },
    ),
  );
});

it("closes the back of every concave joint and leaves convex joints unextended", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 6 }),
      fc.integer({ min: 2, max: 8 }),
      async (s, d) => {
        const depth = d / 10;
        const line = [-2, -1, 0, 1, 2].map(
          (i): Point => [3 * i, (s * i * i) / 4],
        );
        const groups = await run<Cube[][]>(
          "[cubes(edge_plates(path,args[1],span,p)) for p in ('zy','xy') for path in (args[0],args[0][::-1])]",
          [line, depth],
        );
        for (const [k, cubes] of groups.entries()) {
          const faces = cubes.map((c) => project(c, k < 2 ? "zy" : "xy"));
          expect(faces).toHaveLength(line.length - 1);
          let previousExtension = 0;
          for (const [i, p] of line.entries()) {
            if (i === 0 || i === line.length - 1) continue;
            if (k % 2) {
              const j = line.length - 1 - i;
              expect(Math.hypot(...delta(p, at(at(faces, j), 3)))).toBeLessThan(
                0.01,
              );
              expect(
                Math.hypot(...delta(p, at(at(faces, j - 1), 2))),
              ).toBeLessThan(0.01);
              continue;
            }
            const normal = (v: Point): Point => [
              v[1] / Math.hypot(...v),
              -v[0] / Math.hypot(...v),
            ];
            const a = normal(delta(at(line, i - 1), p)),
              b = normal(delta(p, at(line, i + 1)));
            const turn = Math.atan2(cross(a, b), dot(a, b));
            const extension = depth * Math.tan(turn / 2);
            const length = Math.hypot(...delta(at(line, i - 1), p));
            const run = at(cubes, i - 1).size[k < 2 ? 2 : 0];
            expect(run - length - previousExtension).toBeCloseTo(extension, 3);
            previousExtension = extension;
            expect(Math.hypot(...delta(p, at(at(faces, i), 3)))).toBeCloseTo(
              extension,
              3,
            );
            for (const t of [0.05, 0.5, 0.99]) {
              const scale = (t * depth) / (1 + dot(a, b));
              const q: Point = [
                p[0] + scale * (a[0] + b[0]),
                p[1] + scale * (a[1] + b[1]),
              ];
              expect(
                inside(q, at(faces, i - 1), 0.01) &&
                  inside(q, at(faces, i), 0.01),
              ).toBe(true);
            }
          }
        }
      },
    ),
    { numRuns: 20 },
  );
});

it("turns rising segments up in both build planes and the side bevel down", async () => {
  expect(
    await run(
      "[edge_plates([(0,0),(1,dy)],.4,span,p)[0].rotation for p,dy in args]",
      [
        ["xy", 1],
        ["zy", 1],
        ["xy", -1],
      ],
    ),
  ).toEqual([
    [0, 0, 45],
    [45, 0, 0],
    [0, 0, -45],
  ]);
});

it("builds the lift support and a six-chord blade end plate", async () => {
  const triangle: Point[] = [
    [-18.13, 12.6],
    [-10.95, 12.6],
    [-13.9, 22.2],
  ];
  const sides = Array.from({ length: 7 }, (_, i) => {
    const y = 3 + (16.3 * i) / 6,
      front = 0.5 + 4.6 * (1 - ((y - 8.5) / 10.5) ** 2);
    return { y, left: front - 1, right: front + 2.6 + (3 * y) / 19.3 };
  });
  const blade: Point[] = [
    [0.3, 0],
    [6, 0],
    ...sides.map(({ y, right }): Point => [right, y]),
    ...sides.reverse().map(({ y, left }): Point => [left, y]),
  ];
  for (const [points, depth, turned, strips] of [
    [triangle, 0.4, 2, 10],
    [blade, 0.8, 14, 14],
  ] as const) {
    const [plates] = await fill(points, depth, true);
    expect(plates.filter((p) => p.rotation)).toHaveLength(turned);
    expect(plates.length - turned).toBe(strips);
    checkStrips(points, plates, depth, true);
    checkFill(
      points,
      plates.map((p) => project(p, "zy")),
      depth,
    );
  }
});

it("merges equal strips across redundant vertices and turns no axis-aligned edge", async () => {
  const [plates] = await fill(
    [
      [0, 0],
      [2, 0],
      [5, 0],
      [5, 4],
      [0, 4],
    ],
    0.4,
    false,
  );
  expect(plates).toEqual([{ origin: [-2, 0, 0], size: [5, 4, 5] }]);
  const corner = await run<Cube[]>("cubes(edge_plates(args,.5,span,'xy'))", [
    [0, 0],
    [2, 0],
    [2, 2],
  ]);
  expect(corner).toEqual([
    { origin: [0, -0.5, -2], size: [2.5, 0.5, 5] },
    { origin: [2, -0.5, -2], size: [0.5, 2.5, 5] },
  ]);
});

it("merges strip ends that agree at plate precision", async () => {
  const [plates] = await fill(
    [
      [0, 0],
      [4, 0],
      [4, 4.0002],
      [2, 4.00015],
      [0, 4],
    ],
    0.4,
    false,
  );
  expect(plates.filter((p) => !p.rotation)).toEqual([
    { origin: [-2, 0, 0], size: [5, 4, 4] },
  ]);
});

it("keeps equal-ended strips separate when a merge would exceed the width limit", async () => {
  const points: Point[] = [
    [0, 0],
    [6, 0],
    [6, 2],
    [3, 3],
    [0, 2],
  ];
  const [plates] = await fill(points, 0.2, false);
  checkStrips(points, plates, 0.2, false);
  expect(plates.filter((p) => !p.rotation)).toHaveLength(10);
});

it("reports the thickness limit for close slants and short trimmed edges", async () => {
  const narrow: Point[] = [
    [0, 0],
    [4, 3],
    [4, 3.625],
    [0, 0.625],
  ];
  const short: Point[] = [
    [0, 0],
    [0.75, 0],
    [0, 1],
  ];
  const tapered: Point[] = [
    [0, 0],
    [0.3, 0],
    [0.5, 3],
    [0, 3],
  ];
  for (const [points, depth, limit] of [
    [narrow, 0.8, 0.5],
    [short, 0.8, 0.594],
    [tapered, 0.5, 0.3],
  ] as const) {
    await expect(fill(points, depth, false)).rejects.toThrow(
      `ValueError: thickness ${depth} exceeds ${limit} for this outline`,
    );
    const [plates] = await fill(points, limit, false);
    expect(plates.find((p) => p.rotation)?.size[1]).toBe(limit);
    checkStrips(points, plates, limit, false);
    checkFill(
      points,
      plates.map((p) => project(p, "zy")),
      limit,
    );
  }
});

it("ignores closing and collinear vertices before measuring clearance", async () => {
  const triangle: Point[] = [
    [0, 0],
    [8, 0],
    [0, 6],
  ];
  const expected = await fill(triangle, 0.8, false);
  expect(await fill([...triangle, [0, 0]], 0.8, false)).toEqual(expected);
  expect(
    await fill(
      [
        [0, 0],
        [8, 0],
        [4, 3],
        [3.92, 3.06],
        [0, 6],
      ],
      0.8,
      false,
    ),
  ).toEqual(expected);
});

it("rejects invalid outlines, lines, axes, tolerances, thicknesses and spans", async () => {
  const square: Point[] = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
  ];
  const outline = "outline_plates(args,.4,span,'zy','y')";
  const line = "edge_plates(args,.4,span,'zy')";
  const invalid = "expected a positive thickness and plane zy or xy";
  for (const [expression, input, message] of [
    [
      line,
      [
        [0, 0],
        [0, 0],
      ],
      "expected nonzero segments",
    ],
    [
      outline,
      [
        [0, 0],
        [4, 0],
        [2, 0],
        [2, 4],
        [0, 4],
      ],
      "backtracking outline",
    ],
    [
      outline,
      [
        [0, 0],
        [4, 0],
        [4, 4],
        [4, 0],
        [0, 4],
      ],
      "repeated outline vertex",
    ],
    [outline, square.slice().reverse(), "expected a counterclockwise outline"],
    [
      outline,
      [
        [0, 0],
        [4, 4],
        [8, 0],
        [8, 5],
        [4, 1],
        [0, 5],
      ],
      "self-crossing outline",
    ],
    [
      outline,
      [
        [0, 0],
        [4, 0],
        [4, 1],
        [1, 1],
        [1, 3],
        [4, 3],
        [4, 4],
        [0, 4],
      ],
      "strip line crosses multiple intervals",
    ],
    [
      line,
      [
        [0, 0],
        [2, 0],
        [0, 0],
      ],
      "backtracking line",
    ],
    [
      line,
      [
        [0, 0],
        [2, 1],
        [0, 0.0001],
      ],
      "line turn exceeds 170 degrees",
    ],
    [
      line,
      [
        [0, 0],
        [2, 1],
        [0, -0.0001],
      ],
      "line turn exceeds 170 degrees",
    ],
    ["outline_plates(args,.4,span,'yz','y')", square, invalid],
    [
      "outline_plates(args,.4,span,'zy','x')",
      square,
      "strip axis must be in the panel plane",
    ],
    ["simplify(args,-1)", square, "negative tolerance"],
  ] as const) {
    await expect(run(expression, input)).rejects.toThrow(
      `ValueError: ${message}`,
    );
  }
  for (const d of [0, -1]) {
    for (const fn of [
      "outline_plates(args[0],args[1],span,'zy','z')",
      "edge_plates(args[0],args[1],span,'zy')",
    ]) {
      await expect(run(fn, [square, d])).rejects.toThrow(
        `ValueError: ${invalid}`,
      );
    }
    await expect(run("Span(0,args)", d)).rejects.toThrow(
      "ValueError: empty span",
    );
  }
});
