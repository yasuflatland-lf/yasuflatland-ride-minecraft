import {
  type Bone,
  boneChain,
  type Triple,
  turn,
  worldCorners,
} from "./geometry";

export type Keyframes = {
  rotation: Record<string, Triple>;
  position: Record<string, Triple>;
};

const subtract = (a: Triple, b: Triple): Triple => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Triple, b: Triple): Triple => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const vec = (f: (i: number) => number): Triple => [f(0), f(1), f(2)];

function box(points: Triple[]) {
  const at = (i: number): Triple => {
    const p = points[i];
    if (!p) throw new Error(`Missing corner ${i}`);
    return p;
  };
  const edges = [4, 2, 1].map((i) => subtract(at(i), at(0)));
  const half = edges.map((edge) => Math.hypot(...edge) / 2);
  const axes = edges.map((edge) =>
    vec((i) => (edge[i] ?? 0) / Math.hypot(...edge)),
  );
  return {
    center: vec((i) => ((at(0)[i] ?? 0) + (at(7)[i] ?? 0)) / 2),
    axes,
    half,
    min: vec((i) => Math.min(...points.map((p) => p[i] ?? 0))),
    max: vec((i) => Math.max(...points.map((p) => p[i] ?? 0))),
  };
}
type Box = ReturnType<typeof box>;
const EPS = 1e-8;
function intersects(a: Box, b: Box): boolean {
  // AABBs only reject distant pairs; rotated flare cubes require all 15 SAT axes.
  for (const i of [0, 1, 2] as const) {
    if (a.max[i] <= b.min[i] + EPS || b.max[i] <= a.min[i] + EPS) return false;
  }
  const delta = subtract(b.center, a.center);
  const radius = (bounds: Box, axis: Triple) =>
    bounds.axes.reduce(
      (sum, direction, i) =>
        sum + Math.abs(dot(direction, axis)) * (bounds.half[i] ?? 0),
      0,
    );
  const axes = [
    ...a.axes,
    ...b.axes,
    ...a.axes.flatMap((x) => b.axes.map((y) => cross(x, y))),
  ];
  return axes.every((axis) => {
    const length = Math.hypot(...axis);
    if (length < EPS) return true;
    return (
      Math.abs(dot(delta, axis)) <
      radius(a, axis) + radius(b, axis) - EPS * length
    );
  });
}

export const interpolate = (
  frames: Record<string, Triple>,
  t: number,
): Triple => {
  const start = frames["0.0"];
  const end = frames["1.0"];
  if (!start || !end) throw new Error("Missing fold endpoint");
  return vec((i) => (start[i] ?? 0) + ((end[i] ?? 0) - (start[i] ?? 0)) * t);
};

export function bodyBoxes(bones: Bone[]) {
  return bones
    .filter((bone) =>
      boneChain(bones, bone).some(({ name }) => name === "body"),
    )
    .flatMap((bone) =>
      (bone.cubes ?? []).map((cube, index) => ({
        name: `${bone.name}/${index}`,
        bounds: box(worldCorners(bones, bone, cube)),
      })),
    );
}

export function wheelPoints(
  bones: Bone[],
  wheel: Bone,
  rotation: Triple,
  position: Triple,
  spin = 0,
): Triple[][] {
  if (!wheel.pivot || !wheel.cubes?.length)
    throw new Error(`Missing wheel geometry ${wheel.name}`);
  const pivot = wheel.pivot;
  return wheel.cubes.map((cube) =>
    worldCorners(bones, wheel, cube).map((point) => {
      const spun = spin ? turn(point, pivot, [spin, 0, 0]) : point;
      const rotated = turn(spun, pivot, rotation);
      return vec((i) => (rotated[i] ?? 0) + (position[i] ?? 0));
    }),
  );
}

export function wheelCollisions(
  points: Triple[][],
  body: ReturnType<typeof bodyBoxes>,
) {
  return points.flatMap((corners, i) => {
    const bounds = box(corners);
    return body
      .filter((b) => intersects(bounds, b.bounds))
      .map((b) => `${i} intersects ${b.name}`);
  });
}

export function innerWheelEdge(points: Triple[][], side: number): number {
  return Math.min(...points.flat().map((point) => point[0] * side));
}
