import * as fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());
const setup = `import json, math, sys
sys.path.insert(0, "tools")
from plate_marks import Face, Rect, Ring, Line, Label, Mark, painter
`;

it("round-trips local coordinates on rotated faces", async () => {
  const value = fc.integer({ min: -3600, max: 3600 }).map((n) => n / 10);
  await fc.assert(
    fc.property(
      value,
      value,
      value,
      value,
      value,
      async (yaw, pitch, x, y, z) => {
        await worker.run(
          setup +
            `
a, b, x, y, z = json.load(sys.stdin)
u = (math.cos(a), math.sin(a), 0)
v = (-math.sin(a)*math.cos(b), math.cos(a)*math.cos(b), math.sin(b))
face = Face((z, x, y), u, v)
assert math.dist(face.local(face.at(x, y)), (x, y)) < 1e-9
`,
          JSON.stringify([yaw, pitch, x, y, z]),
        );
      },
    ),
  );
});

it("includes shape boundaries and excludes corners, holes and gaps", async () => {
  await worker.run(
    setup +
      `
def check(shape, inside, boundary, outside):
    assert shape.contains(*inside), shape
    assert shape.contains(*boundary), shape
    assert not shape.contains(*outside), shape

check(Rect(3, 4, -1, -2), (0, 1), (-1, 4), (4, 0))
check(Rect(12, 10, 0, 0, 5), (6, 5), (2, 1), (1, 1))
check(Ring(1, 2, 0, 3), (1, 2), (1, -1), (1, -2))
check(Ring(0, 0, 2, 4), (0, -3), (2, 0), (1, 0))
check(Ring(0, 0, 1, 4, 315, 135), (2, 0), (0, 2), (-2, 0))
assert Ring(0, 0, 0, 4, 90, 10).contains(0, 0)
check(Line((0, 1), (4, 1), 2), (2, 1), (4, 2), (5, 2))
check(Label("F", 3, 5, 10), (5, 9), (0, 0), (5, 1))
assert not Label("F", 3, 5, 10).contains(6, 9)
`,
  );
  await expect(
    worker.run(`${setup}Label("A?", 0, 0, 5).contains(0, 0)`),
  ).rejects.toThrow("Unknown glyph");
});

it("paints ordered marks and cuts holes on a model-space quad", async () => {
  await worker.run(
    setup +
      `
face = Face((3, 4, 5), (0, 0, -1), (0, 1, 0))
assert face.quad(0, 0, 2, 1) == [(3,4,5), (3,4,3), (3,5,3), (3,5,5)]
base, ink, top = (1,2,3), (4,5,6), (7,8,9,120)
marks = [Mark(Rect(0,0,3,3), ink), Mark(Rect(1,0,3,3), top), Mark(Rect(2,0,3,3), None)]
paint = painter(face, base, marks)
assert [paint((3,5,z)) for z in (6,5,4,3)] == [base, ink, top, None]
assert painter(face, None, marks)((3,5,6)) is None
`,
  );
});

it("shares gear glyphs and matches their top-down pixels and spacing", async () => {
  await worker.run(
    setup +
      `
import pixel_font
from tool_loader import load_tool
gear = load_tool("gear_paint")
assert gear.FONT is pixel_font.FONT
class Tile:
    width, height = gear.text_width("F1"), 5
    rows = [["."] * 7 for _ in range(5)]
    def set(self, x, y, color):
        self.rows[y][x] = color

tile = Tile()
gear.text(tile, 0, 0, "F1", "#")
expected = ["###..#.", "#...##.", "##...#.", "#....#.", "#...###"]
assert ["".join(row) for row in tile.rows] == expected
label = Label("F1", 0, 0, 5)
for y, row in enumerate(expected):
    for x, bit in enumerate(row):
        assert label.contains(x - 3, 2 - y) == (bit == "#")
`,
  );
});
