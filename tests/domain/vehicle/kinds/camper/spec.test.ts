import { expect, it } from "vitest";
import { CAMPER_PROFILE } from "../../../../../src/domain/vehicle/kinds/camper/profile";
import {
  deckSeats,
  departure,
} from "../../../../../src/domain/vehicle/kinds/camper/roomCells";
import {
  CEILING_LAYER,
  INSIDE_LAYERS,
  ROOF_LAYER,
} from "../../../../../src/domain/vehicle/kinds/camper/roomGeometry";
import {
  CAMPER_SPEC,
  CAMPER_TRANSFORMING,
} from "../../../../../src/domain/vehicle/kinds/camper/spec";
import { MOTION } from "../../../../../src/domain/vehicle/motion/constants";

it("covers the maximum travel under boosted flight at minimum friction", () => {
  expect(CAMPER_SPEC.bodyGuardMaxTravel).toBeGreaterThanOrEqual(
    (CAMPER_SPEC.maxSpeed * MOTION.boostFlightScale) / MOTION.frictionMin,
  );
});

it("keeps the step lanes inside the body and the profile's rear on the spec", () => {
  expect(CAMPER_TRANSFORMING.stepLaneOffset).toBeGreaterThan(0);
  expect(CAMPER_TRANSFORMING.stepLaneOffset).toBeLessThan(
    CAMPER_PROFILE.body.halfWidth,
  );
  expect(CAMPER_PROFILE.body.rear).toBe(CAMPER_SPEC.bodyRear);
});

it("keeps parking slack below half a block and the low ground threshold above it", () => {
  expect(CAMPER_SPEC.parkFeetSlack).toBeGreaterThanOrEqual(0);
  expect(CAMPER_SPEC.parkFeetSlack).toBeLessThan(0.5);
  expect(CAMPER_SPEC.parkLowGround).toBeGreaterThan(0.5);
  expect(CAMPER_SPEC.parkLowGround).toBeLessThan(1);
});

it("positions the four parked seats and the toilet at their exact rises", () => {
  const pose = { x: 0.5, y: 0, z: 0.5, yaw: 0 };
  expect(deckSeats(pose).map(({ y }) => y)).toEqual([
    0.98, 0.98, 0.68, 0.68, 0.68,
  ]);
});

it("uses the parked room's standing heights for departure and driver hints", () => {
  const pose = { x: 0.5, y: 0, z: 0.5, yaw: 0 };
  const [minFeet, maxFeet] = CAMPER_SPEC.roomFeet;
  expect(departure(pose).boxes[0]).toMatchObject({
    min: { y: minFeet },
    max: { y: maxFeet },
  });
  expect(CAMPER_PROFILE.hints?.driverSeat?.feet).toEqual(CAMPER_SPEC.roomFeet);

  const [firstLayer, ...remainingLayers] = INSIDE_LAYERS;
  let previousLayer: number = firstLayer;
  for (const layer of remainingLayers) {
    expect(layer).toBeGreaterThan(previousLayer);
    previousLayer = layer;
  }
  expect(CEILING_LAYER).toBeGreaterThan(previousLayer);
  expect(ROOF_LAYER).toBeGreaterThan(CEILING_LAYER);
});
