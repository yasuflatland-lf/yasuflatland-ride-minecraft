import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { type Bone, type Triple, worldCorners } from "../support/geometry";
import { startPythonWorker } from "../support/pythonWorker";
import {
  bodyBoxes,
  innerWheelEdge,
  interpolate,
  type Keyframes,
  wheelCollisions,
  wheelPoints,
} from "../support/suvFold";

const wheels = ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"] as const;
const python = startPythonWorker();
afterAll(() => python.close());

type Bounds = {
  visible_bounds_width: number;
  visible_bounds_height: number;
  visible_bounds_offset: Triple;
};
type SnapshotGeometry = {
  bones: Bone[];
  bounds: Bounds;
  locators: Record<string, Triple>;
  pivots: Record<string, Triple>;
  offsets: {
    fold: Record<string, Triple>;
    submarine: Record<string, Triple>;
  };
};
let snapshot: SnapshotGeometry;
beforeAll(async () => {
  snapshot = JSON.parse(
    await python.run(`
import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
source = load_tool('suv_snapshot')
mapping = load_tool('suv_bones')
snapshot = source.load()
assigned = mapping.assign(snapshot)
assert all(mapping.bone_of(cube) in mapping.BONES for cube in snapshot.cubes)
for group in ('spare', 'interior'):
    assert all(mapping.bone_of(cube) == 'body' for cube in source.select(snapshot, group=group))
pivots = mapping.pivots(snapshot)
bones = []
for name, cubes in assigned.items():
    bone = dict(name=name, pivot=pivots[name], cubes=[source.to_game_cube(c) for c in cubes])
    if name != 'root':
        bone['parent'] = 'root' if name == 'body' or name in mapping.WHEELS else 'body'
    bones.append(bone)
print(json.dumps(dict(bones=bones, bounds=mapping.description(assigned),
                      pivots=snapshot.pivots, locators=mapping.locators(snapshot),
                      offsets=mapping.wheel_offsets(snapshot))))
`),
  ) as SnapshotGeometry;
});

type Animation = { bones?: Record<string, unknown> };
const { animations } = JSON.parse(
  readFileSync("tools/templates/suv.anim.json", "utf8"),
) as {
  animations: Record<string, Animation>;
};
function clip<T>(name: string): Record<string, T> {
  const bones = animations[`animation.yasu_ride.suv.${name}`]?.bones;
  if (!bones) throw new Error(`Missing animation bones in ${name}`);
  return bones as Record<string, T>;
}

it("switches only the emissive headlight plates and keeps the unlit lamp interior in the body", async () => {
  const mapping = JSON.parse(
    await python.run(`
import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
source = load_tool('suv_snapshot')
bones = load_tool('suv_bones')
lamps = [cube for cube in source.load().cubes if 'headlights' in cube.groups]
print(json.dumps([[bones.bone_of(cube), any(face and face.emissive for face in cube.faces)] for cube in lamps]))
`),
  ) as [string, boolean][];
  expect(mapping).toHaveLength(8);
  expect(mapping.filter(([, emissive]) => emissive)).toHaveLength(6);
  for (const [bone, emissive] of mapping)
    expect(bone).toBe(emissive ? "headlights" : "body");
});

const gamePoint = ([x, y, z]: Triple): Triple => [-x || 0, y, z];

it("assigns every frozen cube to the recorded bone", () => {
  expect(
    Object.fromEntries(
      snapshot.bones.map(({ name, cubes }) => [name, cubes?.length]),
    ),
  ).toEqual({
    root: 0,
    body: 2692,
    wheel_fl: 441,
    wheel_fr: 441,
    wheel_rl: 441,
    wheel_rr: 441,
    door_fl: 22,
    door_fr: 22,
    door_rl: 18,
    door_rr: 18,
    window_door_fl: 1,
    window_door_fr: 1,
    window_door_rl: 1,
    window_door_rr: 1,
    headlights: 6,
    tail_lights: 3,
    windows_sealed: 3,
    rear_glass: 1,
  });
  expect(
    snapshot.bones.reduce(
      (total, bone) => total + (bone.cubes?.length ?? 0),
      0,
    ),
  ).toBe(4553);
});

it("mirrors bone and locator pivots into the game frame", () => {
  const names = ["seat_0", "seat_1", "seat_2", "seat_3", "exhaust"];
  expect(snapshot.locators).toEqual(
    Object.fromEntries(
      names.map((name) => {
        const point = snapshot.pivots[name];
        if (!point) throw new Error(`Missing snapshot pivot ${name}`);
        return [name, gamePoint(point)];
      }),
    ),
  );
  expect(snapshot.locators.seat_0).toEqual([-7.3, 20.6, -2.4]);
  for (const { name, pivot } of snapshot.bones) {
    const original =
      snapshot.pivots[name.replace(/^window_/, "")] ?? snapshot.pivots.body;
    if (!original) throw new Error(`Missing snapshot pivot ${name}`);
    expect(pivot).toEqual(gamePoint(original));
  }
});

it("resolves every animation target against the snapshot and retained helper bones", () => {
  // The swap retains the submarine propellers, wheel arms and glow discs (ADRs 0040, 0043).
  const helpers = [
    "prop_rl",
    "prop_rr",
    "arm_fl",
    "arm_fr",
    "arm_rl",
    "arm_rr",
    "sub_arm_rl",
    "sub_arm_rr",
    "glow_fl",
    "glow_fr",
    "glow_rl",
    "glow_rr",
  ];
  const available = new Set([
    ...snapshot.bones.map(({ name }) => name),
    ...helpers,
  ]);
  for (const [name, animation] of Object.entries(animations)) {
    for (const target of Object.keys(animation.bones ?? {})) {
      expect(available.has(target), `${name} targets ${target}`).toBe(true);
    }
  }
});

it("bounds the rotated snapshot cubes in blocks", () => {
  const { bones, bounds } = snapshot;
  const {
    visible_bounds_width: width,
    visible_bounds_height: height,
    visible_bounds_offset: offset,
  } = bounds;
  const points = bones.flatMap((bone) =>
    (bone.cubes ?? []).flatMap((cube) => worldCorners(bones, bone, cube)),
  );
  const spans = ([0, 1, 2] as const).map((axis) => {
    const coordinates = points.map((point) => point[axis] / 16);
    const lo = Math.min(...coordinates);
    const hi = Math.max(...coordinates);
    expect(offset[axis]).toBeCloseTo((lo + hi) / 2, 6);
    return hi - lo;
  });
  expect(width).toBeGreaterThan(0);
  expect(height).toBeGreaterThan(0);
  expect(width).toBeCloseTo(Math.max(spans[0] ?? 0, spans[2] ?? 0), 6);
  expect(height).toBeCloseTo(spans[1] ?? 0, 6);
});

it("clears the snapshot body during deployment and with every folded wheel spinning", () => {
  const { bones, offsets } = snapshot;
  const body = bodyBoxes(bones);
  const halfWidth = Math.max(
    ...body.map(({ bounds }) => Math.max(-bounds.min[0], bounds.max[0])),
  );
  expect(halfWidth).toBeCloseTo(22.941992, 6);
  for (const name of wheels) {
    const wheel = bones.find((bone) => bone.name === name);
    const folded = clip<{ rotation: Triple }>("wheels_folded")[name];
    const deploy = clip<Keyframes>("wheels_deploy")[name];
    const position = offsets.fold[name];
    if (!wheel?.pivot || !folded || !deploy || !position)
      throw new Error(`Missing fold data for ${name}`);
    const side = Math.sign(wheel.pivot[0]);
    expect(position).toEqual([side * 20.271921, -2.615, 0]);

    const positionFrames = { ...deploy.position, "1.0": position };
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const rotation =
        t === 1 ? folded.rotation : interpolate(deploy.rotation, t);
      for (const spin of t === 1 ? [0, 45, 90, 135, 180, 225, 270, 315] : [0]) {
        const points = wheelPoints(
          bones,
          wheel,
          rotation,
          interpolate(positionFrames, t),
          spin,
        );
        expect(
          wheelCollisions(points, body),
          `${name} at t=${t}, spin=${spin}°`,
        ).toEqual([]);
        if (t === 1)
          expect(innerWheelEdge(points, side)).toBeGreaterThan(halfWidth);
      }
    }
  }
});

it("clears the snapshot overfenders when turning the rear wheels for submarine mode", () => {
  const { bones, offsets } = snapshot;
  const body = bodyBoxes(bones);
  const halfWidth = Math.max(
    ...body.map(({ bounds }) => Math.max(-bounds.min[0], bounds.max[0])),
  );
  for (const name of ["wheel_rl", "wheel_rr"]) {
    const wheel = bones.find((bone) => bone.name === name);
    const dive = clip<Keyframes>("dive")[name];
    const position = offsets.submarine[name];
    if (!wheel?.pivot || !dive || !position)
      throw new Error(`Missing dive data for ${name}`);
    const side = Math.sign(wheel.pivot[0]);
    expect(position).toEqual([side * 18.241921, 0, 0]);
    for (const t of [0, 0.5, 1]) {
      const points = wheelPoints(
        bones,
        wheel,
        interpolate(dive.rotation, t),
        position,
      );
      expect(
        wheelCollisions(points, body),
        `${name} at turn fraction ${t}`,
      ).toEqual([]);
      expect(innerWheelEdge(points, side)).toBeGreaterThan(halfWidth);
    }
  }
});
