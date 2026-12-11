import { readFileSync } from "node:fs";
import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = async (script: string) =>
  JSON.parse(
    await python.run(`import json, math, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
bars = load_tool('suv_bars')
snapshot = load_tool('suv_snapshot')
CELL = 0.125
THICKNESS = 0.04

def panel(size_u, size_v, mask, face='nx'):
    """A thin panel along x whose region image is the cut mask, 8 cells per pixel."""
    width, height = round(size_u / CELL), round(size_v / CELL)
    rgba = bytearray()
    for y in range(height):
        for x in range(width):
            u = ((x + 0.5) / width - 0.5) * size_u
            v = ((y + 0.5) / height - 0.5) * -size_v
            rgba += bytes((200, 210, 220, 255 if mask(u, v) else 0))
    shape = (THICKNESS, size_v, size_u)
    faces = [None] * 6
    faces['px nx py ny pz nz'.split().index(face)] = snapshot.SnapshotFace(
        face, 0x7f97a6, 0.5, 0.1, 0, 1.0, False, 0.5, 'synthetic', None)
    matrix = (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 20, 7, 1)
    return snapshot.SnapshotCube(0, 'body', ('root', 'body'), shape, matrix, tuple(faces)), (width, height, bytes(rgba))

def rotated_bar(cu, cv, length, width, degrees):
    """Mask of a bar centred at (cu, cv), its long axis turned by degrees from +v."""
    sin, cos = math.sin(math.radians(degrees)), math.cos(math.radians(degrees))
    def inside(u, v):
        along = (u - cu) * -sin + (v - cv) * cos
        across = (u - cu) * cos + (v - cv) * sin
        return abs(along) <= length / 2 and abs(across) <= width / 2
    return inside
${script}`),
  );

it("fits a slanted bar with one cube that covers its mask and keeps its area", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 10, max: 45 }),
      fc.integer({ min: 10, max: 14 }),
      fc.integer({ min: 10, max: 22 }),
      fc.boolean(),
      async (degrees, length, tenths, mirrored) => {
        const width = tenths / 10;
        const turn = mirrored ? -degrees : degrees;
        const result = await run(`
mask = rotated_bar(0.3, -0.2, ${length}, ${width}, ${turn})
extent = ${length} * 0.8 + ${width} + 2
cube, image = panel(extent, extent + ${length} * 0.5, mask)
plan = bars.plan_panel(cube, image)
assert plan is not None and len(plan) == 1, plan
bar, color = plan[0]
new = bars.bar_cube(cube, bar, color, 9)
# Every cell centre of the mask must fall inside the new cube, measured in its own frame.
m = new.matrix
axes = [m[0:3], m[4:7], m[8:11]]
w, h, rgba = image
inside = total = 0
for y in range(h):
    for x in range(w):
        if rgba[(y * w + x) * 4 + 3] < 128:
            continue
        u = ((x + 0.5) / w - 0.5) * cube.size[2]
        v = ((y + 0.5) / h - 0.5) * -cube.size[1]
        point = [cube.matrix[12 + i] + u * cube.matrix[8 + i] + v * cube.matrix[4 + i] for i in range(3)]
        local = [sum((point[i] - m[12 + i]) * axes[k][i] for i in range(3)) for k in range(3)]
        total += 1
        inside += all(abs(local[k]) <= new.size[k] / 2 + 0.05 for k in range(3))
print(json.dumps([inside / total, bar.length, bar.width, bar.error, new.size[0], len(plan)]))
`);
        const [covered, barLength, barWidth, error, thickness] = result;
        expect(covered).toBeGreaterThan(0.98);
        // The ends are trimmed to the mask's bounding box, so the area moves between the two sizes.
        expect(Math.abs(barLength - length)).toBeLessThan(0.6);
        expect(Math.abs(barWidth - width)).toBeLessThan(0.2);
        expect(error).toBeLessThan(0.4);
        expect(thickness).toBe(0.04);
      },
    ),
    { numRuns: 25 },
  );
});

it("splits a frame ring into a header, two posts and a base, each a straight bar", async () => {
  const result = await run(`
def ring(u, v):
    outer = abs(u) <= 15 + 0.2 * v and -6.4 <= v <= 6.4
    inner = abs(u) <= 14 + 0.2 * v and -5.2 <= v <= 4.2
    return outer and not inner
cube, image = panel(32, 12.8, ring)
plan = bars.plan_panel(cube, image)
print(json.dumps(sorted(round(b.length) for b, _ in plan)))
`);
  expect(result).toHaveLength(4);
  expect(result.slice(0, 2).every((length: number) => length < 15)).toBe(true);
  expect(result.slice(2).every((length: number) => length > 25)).toBe(true);
});

it("keeps plates, curves, hairlines and aligned bars as they are", async () => {
  const kept = await run(`
cases = {
    'plate': rotated_bar(0, 0, 12, 5, 30),
    'hairline': rotated_bar(0, 0, 12, 0.3, 30),
    'aligned': rotated_bar(0, 0, 12, 1.2, 0),
    'curve': lambda u, v: abs(u - 0.03 * v * v) <= 0.6 and abs(v) <= 6,
    'short': rotated_bar(0, 0, 4, 1.2, 30),
}
print(json.dumps({name: bars.plan_panel(*panel(12, 14, mask)) is None for name, mask in cases.items()}))
`);
  expect(kept).toEqual({
    plate: true,
    hairline: true,
    aligned: true,
    curve: true,
    short: true,
  });
});

it("replaces the frozen A-pillar plates and windshield frame by tilted bars", async () => {
  const result = await run(`
source = snapshot.load()
replaced = bars.replace_straight_bars(source)
before = {c.index: c for c in source.cubes}
after = {}
for cube in replaced.cubes:
    after.setdefault(cube.index if cube.index in before else None, []).append(cube)
flat = lambda cube: all(f is None or (f.map is None and f.alpha_test == 0) for f in cube.faces)
pillars = {i: [after[i][0].size, flat(after[i][0])] for i in (3087, 3088, 3735, 3736)}
posts = [c for c in replaced.cubes if abs(c.size[0] - 1.21) < 0.01 and abs(c.size[1] - 9.09) < 0.01]
slanted = lambda c: abs(c.matrix[4]) > 0.01 or abs(c.matrix[8]) > 0.01
print(json.dumps({
    'count': [len(source.cubes), len(replaced.cubes)],
    'pillars': pillars,
    'posts': [slanted(c) for c in posts],
    'again': len(bars.replace_straight_bars(replaced).cubes),
    'indices': len({c.index for c in replaced.cubes}),
}))
`);
  expect(result.count).toEqual([4553, 4559]);
  for (const flat of Object.values(result.pillars) as [number[], boolean][]) {
    expect(flat[1]).toBe(true);
    expect(flat[0][0]).toBeCloseTo(0.04, 6);
    expect(flat[0][1]).toBeGreaterThan(12);
    expect(flat[0][2]).toBeLessThan(1.6);
  }
  expect(result.posts).toEqual([true, true]);
  expect(result.again).toBe(4559);
  expect(result.indices).toBe(4559);
});

it("keeps the silhouette of every replaced frozen panel within a texel or so", async () => {
  const result = await run(`
source = snapshot.load()
rows = []
for cube in source.cubes:
    face = next((f for f in cube.faces if f is not None), None)
    if not (face and face.map and bars.REGIONS.joinpath(face.map + '.png').is_file()):
        continue
    image = bars.read_png_bytes(bars.REGIONS / (face.map + '.png'))
    plan = bars.plan_panel(cube, image)
    if plan is None:
        continue
    w, h, pixels = image
    u_axis, u_dir, v_axis, v_dir = bars.FACE_PLANES[face.face]
    mask = bar = inside = 0
    for y in range(h):
        for x in range(w):
            u = ((x + 0.5) / w - 0.5) * cube.size[u_axis] * u_dir
            v = ((y + 0.5) / h - 0.5) * cube.size[v_axis] * v_dir
            cut = pixels[(y * w + x) * 4 + 3] >= 128
            hit = False
            for b, _ in plan:
                t = math.radians(b.turn)
                du, dv = u - b.center[0], v - b.center[1]
                hit |= (abs(du * math.cos(t) + dv * math.sin(t)) <= b.size[0] / 2
                        and abs(-du * math.sin(t) + dv * math.cos(t)) <= b.size[1] / 2)
            mask += cut
            bar += hit
            inside += cut and hit
    rows.append([cube.index, inside / mask, (bar - inside) / bar])
print(json.dumps(rows))
`);
  expect(result.map(([index]: number[]) => index)).toEqual([
    3087, 3088, 3735, 3736, 3790, 3885,
  ]);
  for (const [, covered, spill] of result as [number, number, number][]) {
    expect(covered).toBeGreaterThan(0.85);
    expect(spill).toBeLessThan(0.15);
  }
});

interface Cube {
  size: [number, number, number];
  rotation?: [number, number, number];
  uv: Record<string, { uv: number[]; uv_size: number[] }>;
}

const paintBody = (
  JSON.parse(
    readFileSync(
      "packs/yasu_ride_rp/models/entity/yasu_ride/suv_paint.geo.json",
      "utf8",
    ),
  )["minecraft:geometry"][0].bones as { name: string; cubes?: Cube[] }[]
)
  .find((bone) => bone.name === "body")
  ?.cubes?.filter((cube) => cube.size.every((side) => side > 0)) as Cube[];

it("ships each pillar and windshield post as one tilted cube with a flat face", () => {
  const near = (cube: Cube, size: number[]) =>
    cube.size.every((side, i) => Math.abs(side - (size[i] ?? 0)) < 0.05);
  const posts = paintBody.filter((cube) => near(cube, [1.21, 9.09, 0.07]));
  const pillars = paintBody.filter((cube) => near(cube, [0.04, 12.37, 1.52]));
  const faces = paintBody.filter((cube) => near(cube, [0.04, 12.23, 1.28]));
  expect(posts).toHaveLength(2);
  expect(pillars).toHaveLength(2);
  expect(faces).toHaveLength(2);
  for (const cube of [...posts, ...pillars, ...faces]) {
    expect(cube.rotation?.some((angle) => Math.abs(angle) > 1)).toBe(true);
    // A flat colour reads a single swatch, never a mask over several texels.
    for (const face of Object.values(cube.uv)) {
      const [width = 0, height = 0] = face.uv_size;
      expect(Math.abs(width * height)).toBeLessThanOrEqual(4);
    }
  }
});
