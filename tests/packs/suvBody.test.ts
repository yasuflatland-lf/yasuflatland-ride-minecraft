import { readFileSync } from "node:fs";
import fc from "fast-check";
import { expect, it } from "vitest";
import {
  envelopeOf,
  SUV_BODY,
  type SuvBody,
} from "../../src/domain/vehicle/kinds/suv/body";
import { SUV_SPEC } from "../../src/domain/vehicle/kinds/suv/spec";
import {
  type Bone,
  type Triple,
  turn,
  turnedCorners,
} from "../support/geometry";
import { dimension } from "../support/suvDimensions";

const model = JSON.parse(
  readFileSync(
    "packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json",
    "utf8",
  ),
) as { "minecraft:geometry": [{ bones: Bone[] }] };
const bones = model["minecraft:geometry"][0].bones;
const cubes = bones.flatMap((bone) =>
  (bone.cubes ?? []).map((cube) => ({
    name: bone.name,
    corners: turnedCorners(bone, cube).map(
      ([x, y, z]): Triple => [x / 16, y / 16, z / 16],
    ),
  })),
);
const isShell = (name: string): boolean =>
  name === "body" || name.startsWith("door_");
const cornersOf = (matches: (name: string) => boolean): Triple[] =>
  cubes.filter(({ name }) => matches(name)).flatMap(({ corners }) => corners);

function isMirror({ name, corners }: (typeof cubes)[number]): boolean {
  // The frozen generator puts the mount, stem, housing, cap and glass on
  // each front door, outboard of the window at the front of the belt line.
  return (
    (name === "door_fl" || name === "door_fr") &&
    corners.every(
      ([x, y, z]) =>
        Math.abs(x) >= 16.7 / 16 &&
        y >= 26.6 / 16 &&
        y <= 30.8 / 16 &&
        z >= -15.4 / 16 &&
        z <= -12.6 / 16,
    )
  );
}

it("pins SUV body dimensions to the exported model", () => {
  const shell = cornersOf(isShell);
  const wheels = cornersOf((name) => name.startsWith("wheel_"));
  const headlights = cornersOf((name) => name === "headlights");
  const all = cornersOf(() => true);
  const halfWidth = (corners: Triple[]): number =>
    Math.max(...corners.map(([x]) => Math.abs(x)));
  const frontReach = (corners: Triple[]): number =>
    Math.max(...corners.map(([, , z]) => -z));
  const radius = (corners: Triple[]): number =>
    Math.max(...corners.map(([x, , z]) => Math.hypot(x, z)));

  const body = bones.find((bone) => bone.name === "body");
  const roof = body?.cubes?.find(
    ({ size: [width, height, depth] }) =>
      width > 2 * dimension("HARDTOP_HALF_WIDTH") &&
      height < 1 &&
      depth > (dimension("HARDTOP_FRONT_Z") - dimension("HARDTOP_REAR_Z")) / 2,
  );
  if (!body || !roof) throw new Error("Missing hardtop crown panel");
  // turnedCorners emits the four upper face points at indices 2, 3, 6 and 7.
  const top = turnedCorners(body, roof).filter((_, index) => (index & 2) !== 0);
  const flatTop = Math.min(...top.map(([, y]) => y));
  expect(flatTop).toBeCloseTo(dimension("HARDTOP_CROWN_FRONT_Y"), 6);
  const measured: Omit<SuvBody, "farthestFoldedWheelCorner"> = {
    shellFrontReach: frontReach(shell),
    shellRearReach: Math.max(...shell.map(([, , z]) => z)),
    shellHalfWidth: halfWidth(shell),
    wheelOuterHalfWidth: halfWidth(wheels),
    flatTopHeight: flatTop / 16,
    roofRibHeight: dimension("ROOF_TENT_HOST_HEIGHT") / 16,
    hardtopHalfWidth: dimension("HARDTOP_HALF_WIDTH") / 16,
    // The tent profile uses construction z, so its lower bound is at the tail.
    hardtopFrontZ: dimension("HARDTOP_REAR_Z") / 16,
    hardtopRearZ: dimension("HARDTOP_FRONT_Z") / 16,
    farthestCorner: radius(all),
  };

  for (const key of Object.keys(measured) as (keyof typeof measured)[]) {
    expect(Math.abs(SUV_BODY[key] - measured[key]), key).toBeLessThanOrEqual(
      1e-6,
    );
  }

  const { bodyFront, bodyHalfWidth, footprint } = envelopeOf(SUV_BODY);
  expect(frontReach(headlights)).toBeLessThanOrEqual(bodyFront);
  expect(halfWidth(headlights)).toBeLessThanOrEqual(bodyHalfWidth);
  expect(radius(wheels)).toBeLessThanOrEqual(footprint);
});

it("encloses every exported corner at any heading and covers the shell with the lateral and end probes", () => {
  const { hitboxFront, bodyFront, bodyRear, footprint } = envelopeOf(SUV_BODY);
  const mirrors = cubes.filter(isMirror);
  expect(mirrors).toHaveLength(10);
  const shell = cubes.filter((cube) => isShell(cube.name) && !isMirror(cube));
  const origin: Triple = [0, 0, 0];
  const pivot = bones.find((bone) => bone.name === "root")?.pivot;
  if (!pivot) throw new Error("Missing SUV roll pivot");
  const rollPivot = pivot.map((coordinate) => coordinate / 16) as Triple;
  fc.assert(
    fc.property(
      fc.integer({ min: -18_000, max: 18_000 }),
      fc.integer({ min: -SUV_SPEC.maxBank, max: SUV_SPEC.maxBank }),
      (centidegrees, bank) => {
        const yaw = centidegrees / 100;
        const rotation: Triple = [0, yaw, 0];
        for (const { name, corners } of cubes) {
          for (const corner of corners) {
            const rolled = turn(corner, rollPivot, [0, 0, bank]);
            const [x, , z] = turn(rolled, origin, rotation);
            if (Math.hypot(x, z) > footprint)
              throw new Error(
                `${name} corner ${corner} escapes radius ${footprint} at yaw ${yaw} and bank ${bank}`,
              );
          }
        }
      },
    ),
  );
  // The box covers the shell laterally. The bumper and spare project beyond
  // the square along z, where the body probes supply the enclosing reaches.
  for (const { corners } of shell) {
    for (const [x, , z] of corners) {
      if (Math.abs(x) > hitboxFront || -z > bodyFront || z > bodyRear)
        throw new Error(
          `Shell corner ${[x, z]} escapes the lateral or end probes`,
        );
    }
  }
});
