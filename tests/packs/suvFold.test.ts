import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Bone, Triple } from "../support/geometry";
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
        if (t === 1) {
          const side = Math.sign(pivot[0]);
          const inner = innerWheelEdge(points, side);
          expect(inner).toBeGreaterThan(dimension("OVERFENDER_HALF_WIDTH"));
        }
      }
    });
  }
});
