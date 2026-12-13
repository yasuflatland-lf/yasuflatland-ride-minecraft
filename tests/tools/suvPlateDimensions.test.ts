import { readFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";
import { SUV_SPEC } from "../../src/domain/vehicle/kinds/suv/spec";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

it("matches the shipped SUV, seat probe and tent to the assembled envelope", async () => {
  const e = JSON.parse(
    await worker.run(`
import json,sys
sys.path.insert(0, "tools")
from gen_roof_tent import SUV_HOST
from suv_plate_envelope import envelope
e = envelope()
assert SUV_HOST == e.roof_tent
print(json.dumps(e._asdict()))
`),
  );
  expect(SUV_SPEC).toMatchObject({
    hitboxFront: e.hitbox_front,
    carHeight: e.collision_height,
    stepLaneOffset: e.step_lane_offset,
    gearProbeOffset: e.gear_probe_offset,
    bodyFront: e.body_front,
    bodyHalfWidth: e.body_half_width,
    footprint: e.footprint,
    floatDraft: e.float_draft,
    submarineStepProbeDrop: e.submarine_step_probe_drop,
    gearDownHeight: e.gear_down_height,
    roofTentRoofHeight: e.roof_tent_roof_height,
  });
  for (const [actual, measured] of [
    [SUV_SPEC.roofTentAnchorX, e.roof_tent_anchor[0]],
    [SUV_SPEC.roofTentAnchorZ, e.roof_tent_anchor[1]],
    [SUV_SPEC.roofTentEntranceX, e.roof_tent_entrance[0]],
    [SUV_SPEC.roofTentEntranceZ, e.roof_tent_entrance[1]],
  ])
    expect(actual).toBeCloseTo(measured, 12);
  for (const path of [
    "yasu_ride_bp/entities/yasu_ride/suv",
    "yasu_ride_test_bp/entities/yasu_ride_test/seat_probe",
  ]) {
    const components = JSON.parse(
      readFileSync(`packs/${path}.se.json`, "utf8"),
    )["minecraft:entity"].components;
    expect(components["minecraft:collision_box"]).toEqual({
      width: e.collision_width,
      height: e.collision_height,
    });
    expect(
      components["minecraft:rideable"].seats.map(
        (seat: { position: number[] }) => seat.position,
      ),
    ).toEqual(e.seats);
  }
});
