import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PIXELS_PER_BLOCK } from "../../src/domain/shared/units";
import { DECK } from "../../src/domain/vehicle/kinds/sportsboat/deck";
import {
  type Bone,
  type Triple,
  turn,
  worldCorners,
} from "../support/geometry";

type Corners = ReturnType<typeof worldCorners>;

// The six faces of a cube as corner indices in worldCorners' x + 2y + 4z order.
const CUBE_FACES = [
  [0, 1, 3, 2],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [0, 2, 6, 4],
  [1, 3, 7, 5],
] as const;

const subtract = (a: Triple, b: Triple): Triple => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Intersect a vertical line with a triangle using its projection onto the x-z plane.
function surfaceAt(
  x: number,
  z: number,
  a: Triple,
  b: Triple,
  c: Triple,
): number | undefined {
  const determinant =
    (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  if (Math.abs(determinant) < 1e-9) return undefined;
  const u =
    ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / determinant;
  const v =
    ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / determinant;
  if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) return undefined;
  return u * a[1] + v * b[1] + (1 - u - v) * c[1];
}

function containsPoint(corners: Corners, point: Triple): boolean {
  const offset = subtract(point, corners[0]);
  return ([1, 2, 4] as const).every((index) => {
    const edge = subtract(corners[index], corners[0]);
    const lengthSquared = dot(edge, edge);
    if (lengthSquared < 1e-18) return false;
    const projection = dot(edge, offset);
    return projection >= -1e-9 && projection <= lengthSquared + 1e-9;
  });
}

it("checks containment in inflated cubes with rotated ancestors", () => {
  const parent: Bone = {
    name: "parent",
    pivot: [0, 0, 0],
    rotation: [0, 40, 0],
  };
  const child: Bone = {
    name: "child",
    parent: "parent",
    pivot: [0, 0, 0],
    rotation: [20, 0, 0],
  };
  const cube = {
    origin: [0, 0, 0] as Triple,
    size: [2, 2, 2] as Triple,
    inflate: 0.5,
    pivot: [0, 0, 0] as Triple,
    rotation: [0, 0, 30] as Triple,
  };
  const transform = (point: Triple) =>
    turn(
      turn(
        turn(point, cube.pivot, cube.rotation),
        child.pivot as Triple,
        child.rotation as Triple,
      ),
      parent.pivot as Triple,
      parent.rotation as Triple,
    );
  const corners = worldCorners([parent, child], child, cube);
  expect(containsPoint(corners, transform([-0.4, 1, 1]))).toBe(true);
  expect(containsPoint(corners, transform([-0.6, 1, 1]))).toBe(false);
  expect(
    containsPoint(
      worldCorners([child, parent], child, {
        ...cube,
        size: [2, 0, 2],
        inflate: 0,
      }),
      transform([1, 0, 1]),
    ),
  ).toBe(false);
});

it("matches sampled deck points to the shipped model geometry", () => {
  const file = JSON.parse(
    readFileSync(
      "packs/yasu_ride_rp/models/entity/yasu_ride/sportsboat.geo.json",
      "utf8",
    ),
  );
  const geometry = (
    file["minecraft:geometry"] as {
      description: { identifier: string };
      bones: Bone[];
    }[]
  ).find(
    (entry) => entry.description.identifier === "geometry.yasu_ride.sportsboat",
  );
  if (!geometry) throw new Error("Sports boat geometry is missing");
  const triangles: [Triple, Triple, Triple][] = [];
  const cubes: Corners[] = [];
  for (const bone of geometry.bones) {
    for (const cube of bone.cubes ?? []) {
      const corners = worldCorners(geometry.bones, bone, cube);
      cubes.push(corners);
      for (const [a, b, c, d] of CUBE_FACES) {
        triangles.push(
          [corners[a], corners[b], corners[c]],
          [corners[a], corners[c], corners[d]],
        );
      }
    }
  }
  for (const part of DECK.parts) {
    const floor = part.height * PIXELS_PER_BLOCK;
    for (const xFactor of [0, 0.8, -0.8]) {
      for (const zFactor of [0.1, 0.5, 0.9]) {
        const x = xFactor * part.halfWidth * PIXELS_PER_BLOCK;
        const z =
          -(part.zMin + zFactor * (part.zMax - part.zMin)) * PIXELS_PER_BLOCK;
        const surfaces = triangles
          .map(([a, b, c]) => surfaceAt(x, z, a, b, c))
          .filter((y): y is number => y !== undefined && y <= floor + 1);
        const nearest = surfaces.length > 0 ? Math.max(...surfaces) : undefined;
        const surfaceMatches =
          nearest !== undefined && Math.abs(nearest - floor) <= 0.5;
        const contained = cubes.some((corners) =>
          containsPoint(corners, [x, floor - 0.25, z]),
        );
        expect
          .soft(
            surfaceMatches || contained,
            `x=${x}, z=${z}, floor=${floor}, nearest surface=${nearest ?? "none"}`,
          )
          .toBe(true);
      }
    }
  }
});
