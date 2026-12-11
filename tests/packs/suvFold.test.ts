import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SUV_BODY } from "../../src/domain/vehicle/kinds/suv/body";
import { SUV_SPEC } from "../../src/domain/vehicle/kinds/suv/spec";
import { type Bone, type Triple, turnedCorners } from "../support/geometry";
import { dimension } from "../support/suvDimensions";
import {
  bodyBoxes,
  innerWheelEdge,
  interpolate,
  type Keyframes,
  wheelCollisions,
  wheelPoints,
} from "../support/suvFold";

const bones = JSON.parse(
  readFileSync(
    "packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json",
    "utf8",
  ),
)["minecraft:geometry"][0].bones as Bone[];
type Channels = { rotation?: Triple; position?: Triple; scale?: Triple };
const { animations } = JSON.parse(
  readFileSync("packs/yasu_ride_rp/animations/yasu_ride/suv.anim.json", "utf8"),
) as {
  animations: Record<string, { bones: Record<string, unknown> }>;
};
const clip = <T = Channels>(name: string): Record<string, T> => {
  const animation = animations[`animation.yasu_ride.suv.${name}`];
  if (!animation) throw new Error(`Missing animation ${name}`);
  return animation.bones as Record<string, T>;
};
const body = bodyBoxes(bones);
const rollPivot = bones.find((bone) => bone.name === "root")?.pivot;
if (!rollPivot) throw new Error("Missing SUV roll pivot");
const [rollX, rollY] = rollPivot;
const sweptRadius = (points: Triple[][]): number =>
  Math.max(
    ...points.flat().map(([x, y, z]) => Math.hypot(x - rollX, y - rollY, z)),
  ) / 16;

describe("SUV wheel fold clearance", () => {
  for (const corner of ["fl", "fr", "rl", "rr"]) {
    it(`keeps wheel_${corner} clear of the body during the fold and hides its road shaft`, () => {
      const name = `wheel_${corner}`;
      const wheel = bones.find((b) => b.name === name);
      const folded = clip("wheels_folded")[name];
      const deploy = clip<Keyframes>("wheels_deploy")[name];
      if (!wheel?.pivot || !wheel.cubes?.length || !folded || !deploy)
        throw new Error(`Missing wheel ${name}`);
      const pivot = wheel.pivot;
      expect(clip("wheels")[`arm_${corner}`]?.scale).toEqual([0, 0, 0]);
      for (const t of [0.25, 0.5, 0.75, 1]) {
        const rotation =
          t === 1 ? folded.rotation : interpolate(deploy.rotation, t);
        const position =
          t === 1 ? folded.position : interpolate(deploy.position, t);
        if (!rotation || !position)
          throw new Error(`Missing fold transform ${name}`);
        const points = wheelPoints(bones, wheel, rotation, position);
        const collisions = wheelCollisions(points, body);
        expect(collisions, `${name} at t=${t}`).toEqual([]);
        expect(sweptRadius(points), `${name} at t=${t}`).toBeLessThanOrEqual(
          SUV_SPEC.footprint,
        );
        if (t === 1) {
          const side = Math.sign(pivot[0]);
          const inner = innerWheelEdge(points, side);
          expect(inner).toBeGreaterThan(dimension("SHELL_HALF_WIDTH"));
          expect(sweptRadius(points)).toBeCloseTo(
            SUV_BODY.farthestFoldedWheelCorner,
            6,
          );
        }
      }
    });
  }

  it.each(["rl", "rr"])(
    "clears the overfenders with the turned rear wheel_%s in submarine mode",
    (corner) => {
      const name = `wheel_${corner}`;
      const wheel = bones.find((bone) => bone.name === name);
      const { rotation, position } = clip("submerged")[name] ?? {};
      if (!wheel?.pivot || !wheel.cubes || !rotation || !position)
        throw new Error(`Missing submarine wheel geometry for ${name}`);
      const side = Math.sign(wheel.pivot[0]);
      const road = wheel.cubes.map((cube) => turnedCorners(wheel, cube));
      const width =
        Math.max(...road.flat().map(([x]) => side * x)) -
        innerWheelEdge(road, side);
      expect(width).toBeCloseTo(6.6);
      const turned = wheelPoints(bones, wheel, rotation, position);
      expect(innerWheelEdge(turned, side)).toBeGreaterThan(
        dimension("SHELL_HALF_WIDTH"),
      );
      expect(sweptRadius(turned)).toBeLessThanOrEqual(SUV_SPEC.footprint);
    },
  );
});
