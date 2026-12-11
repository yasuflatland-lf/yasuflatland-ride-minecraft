import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { SUV_PROFILE } from "../../src/domain/vehicle/kinds/suv/profile";
import { SUV_SPEC } from "../../src/domain/vehicle/kinds/suv/spec";
import { type Bone as GeometryBone, turnedCorners } from "../support/geometry";
import { dimension } from "../support/suvDimensions";

type Vec = [number, number, number];
type Bone = { name: string; pivot: Vec; locators?: Record<string, Vec> };
type Position = Vec | Record<string, Vec>;

const model = JSON.parse(
  readFileSync(
    "packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json",
    "utf8",
  ),
) as { "minecraft:geometry": [{ bones: Bone[] }] };
const roundUp = (value: number): number => Math.ceil(value * 100) / 100;
const cornersOf = (accept: (name: string) => boolean): Vec[] =>
  (model["minecraft:geometry"][0].bones as GeometryBone[])
    .filter((bone) => accept(bone.name))
    .flatMap((bone) =>
      (bone.cubes ?? []).flatMap((cube) =>
        turnedCorners(bone, cube).map(
          ([x, y, z]): Vec => [x / 16, y / 16, z / 16],
        ),
      ),
    );
const bone = (name: string): Bone => {
  const found = model["minecraft:geometry"][0].bones.find(
    (b) => b.name === name,
  );
  if (!found) throw new Error(`Missing bone ${name}`);
  return found;
};
const { animations } = JSON.parse(
  readFileSync("packs/yasu_ride_rp/animations/yasu_ride/suv.anim.json", "utf8"),
) as {
  animations: Record<
    string,
    { bones?: Record<string, { position?: Position }> }
  >;
};
const position = (animation: string, name: string): Position => {
  const value =
    animations[`animation.yasu_ride.suv.${animation}`]?.bones?.[name]?.position;
  if (!value) throw new Error(`Missing position for ${animation}/${name}`);
  return value;
};

it("orders the measured roof, wheel and longitudinal landmarks", () => {
  expect(dimension("WHEEL_CENTER_Y")).toBeLessThan(dimension("HARDTOP_TOP_Y"));
  expect(dimension("HARDTOP_TOP_Y")).toBeLessThan(
    dimension("ROOF_TENT_HOST_HEIGHT"),
  );
  expect(bone("wheel_fl").pivot[2]).toBeLessThan(bone("door_fl").pivot[2]);
  expect(bone("door_fl").pivot[2]).toBeLessThan(bone("door_rl").pivot[2]);
  expect(bone("door_rl").pivot[2]).toBeLessThan(bone("wheel_rl").pivot[2]);
});

it("joins the leaning pillars to both sides of the hardtop", () => {
  const paint = JSON.parse(
    readFileSync(
      "packs/yasu_ride_rp/models/entity/yasu_ride/suv_paint.geo.json",
      "utf8",
    ),
  ) as { "minecraft:geometry": [{ bones: GeometryBone[] }] };
  const body = paint["minecraft:geometry"][0].bones.find(
    ({ name }) => name === "body",
  );
  if (!body) throw new Error("Missing paint body");
  const pillars = (body.cubes ?? []).filter(
    (cube) =>
      cube.size[0] === 0.04 &&
      cube.size[1] > 11 &&
      cube.origin[2] < -17 &&
      cube.origin[2] + cube.size[2] > -10.5 &&
      Math.abs(cube.rotation?.[2] ?? 0) > 6,
  );
  // Each side has a painted plate and its surrounding outline.
  expect(pillars).toHaveLength(4);
  expect(pillars.map(({ origin }) => Math.sign(origin[0])).sort()).toEqual([
    -1, -1, 1, 1,
  ]);
  for (const pillar of pillars) {
    const top = Math.max(...turnedCorners(body, pillar).map(([, y]) => y));
    expect(top).toBeGreaterThan(38);
    expect(top).toBeLessThanOrEqual(dimension("HARDTOP_TOP_Y"));
  }
});

it("anchors wheel assemblies and hover locators to the exported axles", () => {
  for (const corner of ["fl", "fr", "rl", "rr"]) {
    const side = corner.endsWith("l") ? 1 : -1;
    const z = dimension("AXLE_Z") * (corner.startsWith("f") ? -1 : 1);
    const hub: Vec = [
      side * dimension("HALF_TRACK"),
      dimension("WHEEL_CENTER_Y"),
      z,
    ];
    expect(bone(`wheel_${corner}`).pivot).toEqual(hub);
    expect(bone(`arm_${corner}`).pivot).toEqual([
      side * dimension("WHEEL_INNER_X"),
      dimension("WHEEL_CENTER_Y"),
      z,
    ]);
    const glow = bone(`glow_${corner}`);
    expect(glow.pivot).toEqual([
      hub[0] + (position("wheels_folded", `wheel_${corner}`) as Vec)[0],
      0,
      z,
    ]);
    expect(glow.locators?.[`hover_${corner}`]).toEqual([
      glow.pivot[0],
      -dimension("GLOW_DROP"),
      z,
    ]);
    if (corner.startsWith("r")) {
      expect(bone(`prop_${corner}`).pivot).toEqual(hub);
      expect(bone(`sub_arm_${corner}`).pivot).toEqual([
        side * dimension("WHEEL_INNER_X"),
        dimension("WHEEL_CENTER_Y"),
        z,
      ]);
    }
  }
});

it("keeps hover and submarine animation offsets aligned with their assemblies", () => {
  for (const corner of ["fl", "fr", "rl", "rr"]) {
    const name = `wheel_${corner}`;
    const side = corner.endsWith("l") ? 1 : -1;
    const folded = position("wheels_folded", name) as Vec;
    expect(Math.sign(folded[0])).toBe(side);
    expect(folded[2]).toBe(0);
    expect(position("wheels_deploy", name)).toEqual({
      "0.0": [0, 0, 0],
      "1.0": folded,
    });
    expect(position("wheels_retract", name)).toEqual({
      "0.0": folded,
      "1.0": [0, 0, 0],
    });
    const hub = bone(name).pivot;
    const glow = bone(`glow_${corner}`).pivot;
    expect(hub[0] + folded[0]).toBeCloseTo(glow[0], 10);
    expect(
      hub[1] +
        folded[1] +
        (dimension("HALF_TRACK") - dimension("WHEEL_INNER_X")),
    ).toBeCloseTo(dimension("WHEEL_CENTER_Y") - dimension("ARM_THICK") / 2);
    if (corner.startsWith("r")) {
      const submerged = position("submerged", name) as Vec;
      expect(Math.sign(submerged[0])).toBe(side);
      expect(submerged.slice(1)).toEqual([0, 0]);
      for (const member of [name, `prop_${corner}`]) {
        expect(position("submerged", member)).toEqual(submerged);
        expect(position("dive", member)).toEqual({
          "0.0": [0, 0, 0],
          "0.5": submerged,
          "1.0": submerged,
        });
        expect(position("surface", member)).toEqual({
          "0.0": submerged,
          "0.5": submerged,
          "1.0": [0, 0, 0],
        });
      }
    }
  }
  // These bones use scale-only animation: translations would detach their axle pivots.
  for (const animation of Object.values(animations)) {
    for (const [name, channels] of Object.entries(animation.bones ?? {})) {
      if (/^(arm_|sub_arm_|glow_)/.test(name)) {
        expect(channels.position).toBeUndefined();
      }
    }
  }
});

it("keeps body dimensions with the snapshot seat positions (ADR 0215)", () => {
  const entity = JSON.parse(
    readFileSync("packs/yasu_ride_bp/entities/yasu_ride/suv.se.json", "utf8"),
  )["minecraft:entity"].components;
  const box = entity["minecraft:collision_box"];
  expect(box.width).toBe(2 * roundUp(dimension("SHELL_HALF_WIDTH") / 16));
  const shell = cornersOf(
    (name) => name === "body" || name.startsWith("door_"),
  );
  expect(box.width).toBe(
    2 * roundUp(Math.max(...shell.map(([x]) => Math.abs(x)))),
  );
  expect(box.height).toBe(
    Math.floor((dimension("HARDTOP_CROWN_FRONT_Y") / 16) * 100) / 100,
  );
  expect(SUV_SPEC.carHeight).toBe(box.height);
  expect(SUV_SPEC.hitboxFront).toBe(box.width / 2);
  expect(SUV_SPEC.floatDraft).toBeCloseTo(box.height * 0.75, 12);
  expect(SUV_SPEC.gearProbeOffset).toBeCloseTo(
    (box.width / 2) * (0.8 / 0.9),
    12,
  );
  expect(
    entity["minecraft:rideable"].seats.map(
      ({ position }: { position: Vec }) => position,
    ),
  ).toEqual([
    [-0.45625, 0.74, 0.15],
    [0.45625, 0.74, 0.15],
    [-0.6125, 0.74, -1.1125],
    [0.6125, 0.74, -1.1125],
  ]);
  const clearance = SUV_PROFILE.placement.clearance;
  expect(clearance).toEqual({ halfX: 1, halfZ: 1, height: 3 });
  const depth = Math.ceil(SUV_SPEC.carHeight);
  expect(depth).toBe(3);
  expect(-60 - depth - 1).toBeGreaterThanOrEqual(-64);
});

it("keeps the SUV spec values that mirror the model above the generator constants", () => {
  const blocks = (name: string): number => dimension(name) / 16;
  expect(SUV_SPEC.bodyHalfWidth).toBeGreaterThanOrEqual(blocks("HALF_TRACK"));
  expect(SUV_SPEC.roofTentRoofHeight).toBeCloseTo(
    blocks("ROOF_TENT_HOST_HEIGHT"),
    12,
  );
  expect(
    blocks("ROOF_TENT_HOST_HEIGHT") - SUV_SPEC.carHeight,
  ).toBeGreaterThanOrEqual(0);
  expect(
    blocks("ROOF_TENT_HOST_HEIGHT") - SUV_SPEC.carHeight,
  ).toBeLessThanOrEqual(0.3);
});

it("rounds enclosing probes upward from every rotated model corner (ADR 0217)", () => {
  const shellAndLamps = cornersOf(
    (name) =>
      name === "body" || name.startsWith("door_") || name === "headlights",
  );
  const wheels = cornersOf((name) => name.startsWith("wheel_"));
  expect(SUV_SPEC.bodyFront).toBe(
    roundUp(Math.max(...shellAndLamps.map(([, , z]) => -z))),
  );
  expect(SUV_SPEC.bodyRear).toBe(
    roundUp(Math.max(...shellAndLamps.map(([, , z]) => z))),
  );
  expect(SUV_SPEC.bodyHalfWidth).toBe(
    roundUp(
      Math.max(...[...shellAndLamps, ...wheels].map(([x]) => Math.abs(x))),
    ),
  );
  expect(SUV_SPEC.footprint).toBeGreaterThanOrEqual(
    roundUp(
      Math.max(...cornersOf(() => true).map(([x, , z]) => Math.hypot(x, z))),
    ),
  );
});
