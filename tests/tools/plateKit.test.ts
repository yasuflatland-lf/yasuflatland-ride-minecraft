import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());
const setup = `import json, sys
sys.path.insert(0, "tools")
from plate_kit import Kit, js_round, to_json
k = Kit()
color = (10, 20, 30)
square = [(0,0,0), (2,0,0), (2,2,0), (0,2,0)]
`;
async function cubes(script: string) {
  return JSON.parse(
    await worker.run(
      `${setup + script}\nprint(json.dumps(to_json(k.cubes)["cubes"]))`,
    ),
  );
}
const basis = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const solid = { group: "body", basis, color: [10, 20, 30] };

it("centers a box between unordered corners and preserves its local axes", async () => {
  expect(
    await cubes(
      'k.group("panel")\nk.box((4,0,6),(0,2,0),color,((0,0,-1),(0,1,0),(1,0,0)))',
    ),
  ).toEqual([
    {
      ...solid,
      group: "panel",
      center: [2, 1, 3],
      size: [4, 2, 6],
      basis: [
        [0, 0, -1],
        [0, 1, 0],
        [1, 0, 0],
      ],
    },
  ]);
});
it("extends a vertical bar at its ends and chooses a perpendicular reference", async () => {
  expect(await cubes("k.bar((0,0,0),(0,4,0),2,1,color)")).toEqual([
    {
      ...solid,
      center: [0, 2, 0],
      size: [2, 1, 4.5],
      basis: [
        [0, 0, 1],
        [1, 0, 0],
        [0, 1, 0],
      ],
    },
  ]);
});
it("joins successive tube points with overlapping square bars", async () => {
  expect(await cubes("k.tube([(0,0,0),(0,0,2),(4,0,2)],2,color)")).toEqual([
    { ...solid, center: [0, 0, 1], size: [2, 2, 3] },
    {
      ...solid,
      center: [2, 0, 2],
      size: [2, 2, 5],
      basis: [
        [0, 0, -1],
        [0, 1, 0],
        [1, 0, 0],
      ],
    },
  ]);
});
it("samples a plate in world coordinates, retaining transparent and unpainted texels", async () => {
  const [plate] = await cubes(
    "k.flat(square, lambda p: None if p[1] > 1 else ((1,2,3,0) if p[0] < 1 else color), res=1, bleed=0)",
  );
  expect(plate).toEqual({
    group: "body",
    center: [1, 1, 0],
    size: [2, 2, 0.12],
    basis,
    tex: {
      w: 2,
      h: 2,
      rgba: Buffer.from([
        1, 2, 3, 0, 10, 20, 30, 255, 0, 0, 0, 0, 0, 0, 0, 0,
      ]).toString("base64"),
    },
  });
});
function texture(...rows: [string, ...string[]]) {
  const rgba = [...rows.join("")].flatMap((pixel) =>
    pixel === "#" ? [10, 20, 30, 255] : [0, 0, 0, 0],
  );
  return {
    w: rows[0].length,
    h: rows.length,
    rgba: Buffer.from(rgba).toString("base64"),
  };
}

it("aligns a right triangle to its second edge and clips the upper corners", async () => {
  // The hypotenuse runs along +x. At y=0.5 and 1.5 the half widths are 1.5 and 0.5.
  expect(
    await cubes(
      "k.flat([(0,2,0),(-2,0,0),(2,0,0)], lambda p: color, res=0.75, bleed=0)",
    ),
  ).toEqual([
    {
      group: "body",
      center: [0, 1, 0],
      size: [4, 2, 0.12],
      basis,
      tex: texture("###", ".#."),
    },
  ]);
});

it("paints the default bleed ring and leaves the far corner clear", async () => {
  const [plate] = await cubes(
    "k.flat([(0,1.125,0),(-1.125,0,0),(1.125,0,0)], lambda p: color)",
  );
  expect(plate.size).toEqual([
    expect.closeTo(2.49, 10),
    expect.closeTo(1.365, 10),
    0.12,
  ]);
  expect(plate.tex.w).toBe(10);
  expect(plate.tex.h).toBe(6);
  const rgba = Buffer.from(plate.tex.rgba, "base64");
  // The bottom row is at y=-0.00625, just below the base. Its fifth sample is within the edge span.
  expect([...rgba.subarray(4 * 4, 5 * 4)]).toEqual([10, 20, 30, 255]);
  expect([...rgba.subarray(5 * 10 * 4, (5 * 10 + 1) * 4)]).toEqual([
    0, 0, 0, 0,
  ]);
});

it("omits a collinear plate", async () => {
  expect(
    await cubes("k.flat([(1,2,3),(2,4,6),(3,6,9)], lambda p: color)"),
  ).toEqual([]);
});

it("keeps a planar quad together and splits a warped quad along its first diagonal", async () => {
  expect(
    await cubes("k.quad(*square, lambda p: color, res=1, bleed=0)"),
  ).toEqual([
    {
      group: "body",
      center: [1, 1, 0],
      size: [2, 2, 0.12],
      basis,
      tex: texture("##", "##"),
    },
  ]);
  const split = await cubes(
    "k.quad(*square[:3], (0,2,2), lambda p: color, res=1, bleed=0)",
  );
  expect(split).toHaveLength(2);
  expect(split[0].basis[2]).toEqual([0, 0, 1]);
  // The second triangle is equilateral: its altitude is sqrt(6) along (-1,1,2).
  const close = (values: number[]) => values.map((v) => expect.closeTo(v, 10));
  expect(split[1]).toEqual({
    group: "body",
    center: close([0.5, 1.5, 1]),
    size: close([Math.sqrt(8), Math.sqrt(6), 0.12]),
    basis: [
      close([1, 1, 0].map((v) => v / Math.sqrt(2))),
      close([-1, 1, 2].map((v) => v / Math.sqrt(6))),
      close([1, -1, 1].map((v) => v / Math.sqrt(3))),
    ],
    tex: texture("###", ".#.", ".#."),
  });
});

it("winds both strip plates from the first row toward the second", async () => {
  const plates = await cubes(
    "k.strip([(0,0,0),(2,0,0),(4,0,0)], [(0,0,1),(2,0,1),(4,0,1)], lambda p: color, res=1, bleed=0)",
  );
  expect(plates).toEqual(
    [1, 3].map((x) => ({
      group: "body",
      center: [x, 0, 0.5],
      size: [2, 1, 0.12],
      basis: [
        [1, 0, 0],
        [0, 0, 1],
        [0, -1, 0],
      ],
      tex: texture("##", "##"),
    })),
  );
});

it("clamps at the outer keys and interpolates within each interval", async () => {
  const result = await worker.run(`${setup}
from plate_kit import lerp
print(json.dumps([lerp([(1,4),(3,12),(7,0)], t) for t in (0,2,4,8)]))`);
  expect(JSON.parse(result)).toEqual([4, 8, 9, 0]);
});

it("visits the original point before its reflection across x", async () => {
  const result = await worker.run(`${setup}
from plate_kit import both, mirror_x
p = (3,-4,5)
points = []
both(lambda transform: points.append(transform(p)))
print(json.dumps([points, mirror_x(p)]))`);
  expect(JSON.parse(result)).toEqual([
    [
      [3, -4, 5],
      [-3, -4, 5],
    ],
    [-3, -4, 5],
  ]);
});

it("distinguishes the inside of a triangle from the rest of its bounds", async () => {
  const result = await worker.run(`${setup}
from plate_kit import in_poly
triangle = [(0,0),(4,0),(0,4)]
print(json.dumps([in_poly(x,y,triangle) for x,y in [(1,1),(3,3),(-1,1)]]))`);
  expect(JSON.parse(result)).toEqual([true, false, false]);
});
it("rounds ties toward positive infinity", async () => {
  expect(await worker.run(`${setup}print(js_round(2.5), js_round(-2.5))`)).toBe(
    "3 -2\n",
  );
  await fc.assert(
    fc.asyncProperty(fc.integer({ min: -10000, max: 10000 }), async (n) => {
      const x = n / 4;
      expect(Number(await worker.run(`${setup}print(js_round(${x}))`))).toBe(
        Math.floor(x + 0.5),
      );
    }),
  );
});
