import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = async (script: string) =>
  JSON.parse(
    await python.run(`import json, math, random, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
snapshot = load_tool('suv_snapshot')
tread = load_tool('suv_tread')
regions = load_tool('suv_regions')
names = ('wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'spare')
sides = 'px nx py ny pz nz'.split()

def without(source, indices):
    return source._replace(cubes=tuple(c for c in source.cubes if c.index not in indices))

def tyre_key(cube):
    return 'spare' if 'spare' in cube.groups else cube.bone

def paint_error(source):
    try:
        tread.paint_tread(source)
    except ValueError as error:
        return str(error)
    raise AssertionError('Expected ValueError')

def synthetic():
    def faces(color, roughness, mapped=False):
        return tuple(snapshot.SnapshotFace(
            side, 0xffffff if mapped and side == 'py' else color,
            roughness, 0, 0, 1.0, False, 0.0,
            'synthetic' if mapped and side == 'py' else None, None,
        ) for side in sides)

    rubber = faces(0x242424, 0.95)
    cap = faces(0x2b2b2b, 0.94, mapped=True)
    cubes = []
    for tyre in names:
        bone = 'body' if tyre == 'spare' else tyre
        groups = ('root', 'body', 'spare') if tyre == 'spare' else ('root', tyre)
        for segment in range(24):
            angle = math.tau * segment / 24
            c, s = math.cos(angle), math.sin(angle)
            axes = (1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0)
            crown = (*axes, 0, 7.9 * c, 7.9 * s, 1)
            cubes.append(snapshot.SnapshotCube(len(cubes), bone, groups, (4.4, 2.46, 2.37), crown, rubber))
            for x in (-1.6, -0.8, 0, 0.8, 1.6):
                block = (*axes, x, 9.13 * c, 9.13 * s, 1)
                cubes.append(snapshot.SnapshotCube(len(cubes), bone, groups, (0.7, 0.28, 0.9), block, cap))
    return snapshot.Snapshot(tuple(cubes), {})

${script}`),
  );

it("removes only the 600 tread blocks and changes only the outward crown faces", async () => {
  const result = await run(`
source = snapshot.load()
selection = tread.find_tread(source)
painted = tread.paint_tread(source)
removed = {index for group in selection.blocks.values() for index in group}
outward = dict(pair for group in selection.crown.values() for pair in group)
assert all(face == 'py' for face in outward.values())
assert len(outward) == 120
assert painted.pivots is source.pivots
for old, new in zip(without(source, removed).cubes, painted.cubes, strict=True):
    if old.index not in outward:
        assert new is old
        continue
    assert new[:-1] == old[:-1]
    for before, after in zip(old.faces, new.faces, strict=True):
        if before.face == outward[old.index]:
            assert after == snapshot.SnapshotFace(
                before.face, 0xffffff, before.roughness, before.metalness,
                0, 1.0, False, 0.0, tread.TREAD_MAP, None)
        else:
            assert after is before

def ribs(model):
    return [sum(
        tyre_key(c) == name and c.size[1] in (0.31, 0.33, 0.36, 0.39)
        and all(f and (f.color, f.roughness, f.map) == (0x2b2b2b, 0.94, None) for f in c.faces)
        for c in model.cubes
    ) for name in names]

print(json.dumps({
    'blocks': [len(selection.blocks[name]) for name in names],
    'removed': len(source.cubes) - len(painted.cubes),
    'ribs': [ribs(source), ribs(painted)],
    'idempotent': tread.paint_tread(painted) is painted,
}))
`);
  expect(result).toEqual({
    blocks: [120, 120, 120, 120, 120],
    removed: 600,
    ribs: [Array(5).fill(48), Array(5).fill(48)],
    idempotent: true,
  });
});

it("uses one native-size fixed sample with the original crown finish", async () => {
  const result = await run(`
painted = tread.paint_tread(snapshot.load())
cubes = [c for c in painted.cubes if tyre_key(c) in names]
plan = regions.plan(cubes, 1.25, 0.5, maps=tread.MAPS)
outward = [(i, regions._FACE_AXES[f.face][0]) for i, c in enumerate(cubes)
           for f in c.faces if f and f.map == tread.TREAD_MAP]
samples = {plan.fixed.faces[key] for key in outward}
assert len(samples) == 1
sample = plan.fixed.samples[next(iter(samples))]
assert all(key not in plan.paint.faces and key not in plan.lit.faces for key in outward)
print(json.dumps([len(outward), sample.region.width, sample.region.height, sample.finish.rgba()]))
`);
  expect(result).toEqual([120, 32, 16, [0, 0, 242, 255]]);
});

it("tiles a staggered opaque tread across the facet boundary", async () => {
  const result = await run(`
image = tread.tread_image()
width, height, pixels = image.width, image.height, image.pixels
rows = [pixels[i:i + 4 * width:4] for i in range(0, len(pixels), 4 * width)]
def difference(a, b):
    return max(abs(x - y) for x, y in zip(a, b, strict=True))
print(json.dumps({
    'size': [width, height],
    'alpha': sorted(set(pixels[3::4])),
    'wrap': difference(rows[-1], rows[0]),
    'interior': max(difference(a, b) for a, b in zip(rows, rows[1:])),
    'staggered': rows[0][8] < rows[8][8] and rows[0][24] > rows[8][24],
}))
`);
  expect(result.size).toEqual([32, 16]);
  expect(result.alpha).toEqual([255]);
  expect(result.wrap).toBeLessThanOrEqual(result.interior);
  expect(result.staggered).toBe(true);
});

it("rejects a missing block, a tyre stripped of blocks, and an empty snapshot", async () => {
  const result = await run(`
source = snapshot.load()
blocks = tread.find_tread(source).blocks
print(json.dumps([
    paint_error(without(source, blocks['wheel_fl'][:1])),
    paint_error(without(source, blocks['spare'])),
    paint_error(snapshot.Snapshot((), {})),
]))
`);
  expect(result).toEqual([
    "wheel_fl: found 119 tread blocks, expected 120",
    "spare: found 0 tread blocks, expected 120",
    "wheel_fl: found 0 tread blocks, expected 120",
  ]);
});

it("selects the same indices and faces when the synthetic cubes are reordered", async () => {
  await fc.assert(
    fc.asyncProperty(fc.integer(), async (seed) => {
      expect(
        await run(`
source = synthetic()
cubes = list(source.cubes)
random.Random(${seed}).shuffle(cubes)
reordered = source._replace(cubes=tuple(cubes))
print(json.dumps(tread.find_tread(reordered) == tread.find_tread(source)))
`),
      ).toBe(true);
    }),
    { numRuns: 12 },
  );
});

it("detects random subsets of missing blocks by their synthetic tyre", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uniqueArray(fc.integer({ min: 0, max: 119 }), {
        minLength: 1,
        maxLength: 120,
      }),
      async (positions) => {
        const result = await run(`
source = synthetic()
blocks = tread.find_tread(source).blocks['wheel_rl']
removed = {blocks[i] for i in ${JSON.stringify(positions)}}
print(json.dumps(paint_error(without(source, removed))))
`);
        expect(result).toBe(
          `wheel_rl: found ${120 - positions.length} tread blocks, expected 120`,
        );
      },
    ),
    { numRuns: 12 },
  );
});
