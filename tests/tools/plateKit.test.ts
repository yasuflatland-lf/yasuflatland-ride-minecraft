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
it("keeps a planar quad together and splits a warped quad along its first diagonal", async () => {
  const [plate] = await cubes(
    "k.quad(*square, lambda p: color, res=1, bleed=0)",
  );
  expect(plate).toEqual({
    group: "body",
    center: [1, 1, 0],
    size: [2, 2, 0.12],
    basis,
    tex: { w: 2, h: 2, rgba: "ChQe/woUHv8KFB7/ChQe/w==" },
  });
  const split = await cubes(
    "k.quad(*square[:3], (0,2,2), lambda p: color, res=1, bleed=0)",
  );
  expect(split).toHaveLength(2);
  expect(split[0].basis[2]).toEqual([0, 0, 1]);
  expect(split[1].basis[2][0]).toBeCloseTo(0.5773502692);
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
