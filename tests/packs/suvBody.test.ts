import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  envelopeOf,
  SUV_BODY,
  type SuvBody,
} from "../../src/domain/vehicle/kinds/suv/body";
import { type Bone, type Triple, turnedCorners } from "../support/geometry";
import { constant, dimension } from "../support/suvDimensions";

it("pins SUV body dimensions to the exported model", () => {
  const model = JSON.parse(
    readFileSync(
      "packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json",
      "utf8",
    ),
  ) as { "minecraft:geometry": [{ bones: Bone[] }] };
  const cornersByBone = model["minecraft:geometry"][0].bones.map((bone) => ({
    name: bone.name,
    corners: (bone.cubes ?? []).flatMap((cube) =>
      turnedCorners(bone, cube).map(
        ([x, y, z]): Triple => [x / 16, y / 16, z / 16],
      ),
    ),
  }));
  const cornersOf = (matches: (name: string) => boolean): Triple[] =>
    cornersByBone
      .filter(({ name }) => matches(name))
      .flatMap(({ corners }) => corners);
  const shell = cornersOf(
    (name) => name === "body" || name.startsWith("door_"),
  );
  const wheels = cornersOf((name) => name.startsWith("wheel_"));
  const headlights = cornersOf((name) => name === "headlights");
  const all = cornersOf(() => true);
  // The roof ribs are the long, thin, unturned slats of the body bone.
  const roofRibs = (
    model["minecraft:geometry"][0].bones.find(({ name }) => name === "body")
      ?.cubes ?? []
  )
    .filter(
      ({ rotation, size }) =>
        !rotation && size[0] < 1 && size[1] < 0.1 && size[2] > 10,
    )
    .flatMap((cube) => turnedCorners({ name: "body" }, cube));
  expect(roofRibs.length).toBeGreaterThan(0);
  const halfWidth = (corners: Triple[]): number =>
    Math.max(...corners.map(([x]) => Math.abs(x)));
  const frontReach = (corners: Triple[]): number =>
    Math.max(...corners.map(([, , z]) => -z));
  const radius = (corners: Triple[]): number =>
    Math.max(...corners.map(([x, , z]) => Math.hypot(x, z)));

  const measured: SuvBody = {
    shellFrontReach: frontReach(shell),
    shellRearReach: Math.max(...shell.map(([, , z]) => z)),
    shellHalfWidth: halfWidth(shell),
    wheelOuterHalfWidth: halfWidth(wheels),
    flatTopHeight: dimension("HARDTOP_TOP_Y") / 16,
    roofRibHeight: Math.max(...roofRibs.map(([, y]) => y)) / 16,
    hardtopHalfWidth: dimension("CABIN_HALF_WIDTH") / 16,
    // The tent profile uses construction z, so its lower bound is at the tail.
    hardtopFrontZ: dimension("HARDTOP_REAR_Z") / 16,
    hardtopRearZ: dimension("HARDTOP_FRONT_Z") / 16,
    farthestCorner: radius(all),
  };

  for (const key of Object.keys(measured) as (keyof SuvBody)[]) {
    expect(Math.abs(SUV_BODY[key] - measured[key]), key).toBeLessThanOrEqual(
      1e-6,
    );
  }

  const { bodyFront, bodyHalfWidth, footprint } = envelopeOf(SUV_BODY);
  expect(frontReach(headlights)).toBeLessThanOrEqual(bodyFront);
  expect(halfWidth(headlights)).toBeLessThanOrEqual(bodyHalfWidth);
  expect(radius(wheels)).toBeLessThanOrEqual(footprint);
});
