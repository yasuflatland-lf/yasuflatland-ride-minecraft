import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { SUV_SEATS } from "../../src/domain/vehicle/kinds/suv/seats";
import { defined } from "../support/defined";
import { seatPivotToPlace } from "./suvSeats.support";

const TOLERANCE_BLOCKS = 1e-3;

it("matches every SUV seat place to the rideable and model bone", () => {
  const entity = JSON.parse(
    readFileSync("packs/yasu_ride_bp/entities/yasu_ride/suv.se.json", "utf8"),
  )["minecraft:entity"];
  const geometry = JSON.parse(
    readFileSync(
      "packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json",
      "utf8",
    ),
  )["minecraft:geometry"][0];
  const seats: { position: [number, number, number] }[] =
    entity.components["minecraft:rideable"].seats;
  const bones: {
    name: string;
    parent?: string;
    pivot: [number, number, number];
  }[] = geometry.bones;
  expect(seats).toHaveLength(SUV_SEATS.places.length);
  for (const [index, place] of SUV_SEATS.places.entries()) {
    const bone = defined(
      bones.find(({ name }) => name === `seat_${index}`),
      `seat_${index}`,
    );
    const position = defined(seats[index], `rideable seat ${index}`).position;
    expect(bone.parent).toBe("body");
    const modelPlace = seatPivotToPlace(bone.pivot, index);
    expect(Math.abs(position[0] - place.x)).toBeLessThanOrEqual(
      TOLERANCE_BLOCKS,
    );
    expect(Math.abs(position[2] - place.z)).toBeLessThanOrEqual(
      TOLERANCE_BLOCKS,
    );
    expect(Math.abs(modelPlace.x - place.x)).toBeLessThanOrEqual(
      TOLERANCE_BLOCKS,
    );
    expect(Math.abs(modelPlace.z - place.z)).toBeLessThanOrEqual(
      TOLERANCE_BLOCKS,
    );
  }
});
