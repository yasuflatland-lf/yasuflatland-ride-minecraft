import { beforeEach, describe, expect, it, vi } from "vitest";
import { asVehicleId } from "../../../../src/domain/shared/ids";
import { BedrockHeadlightWorld } from "../../../../src/infrastructure/vehicle/bedrock/bedrockHeadlightWorld";
import { EntityIndex } from "../../../../src/infrastructure/vehicle/bedrock/entityIndex";
import { HEADLIGHTS_PROPERTY } from "../../../../src/infrastructure/vehicle/bedrock/identifiers";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

function fixture() {
  const dimension = { playSound: vi.fn() };
  const vehicle = {
    id: "vehicle",
    isValid: true,
    location: { x: 1, y: 64, z: -2 },
    dimension,
    setProperty: vi.fn(),
  };
  fakeBedrock.world.getEntity.mockImplementation((id: string) =>
    id === vehicle.id ? vehicle : undefined,
  );
  return {
    dimension,
    vehicle,
    headlights: new BedrockHeadlightWorld(new EntityIndex()),
  };
}

describe("BedrockHeadlightWorld", () => {
  beforeEach(() => vi.resetAllMocks());

  it("refuses a missing or invalid vehicle without writing or clicking", () => {
    const { vehicle, headlights, dimension } = fixture();
    expect(headlights.setHeadlights(asVehicleId("missing"), true)).toBe(false);
    vehicle.isValid = false;
    expect(headlights.setHeadlights(asVehicleId(vehicle.id), true)).toBe(false);
    expect(vehicle.setProperty).not.toHaveBeenCalled();
    expect(dimension.playSound).not.toHaveBeenCalled();
  });

  it.each([true, false])("switches the headlights to %s with a click", (on) => {
    const { dimension, vehicle, headlights } = fixture();
    expect(headlights.setHeadlights(asVehicleId(vehicle.id), on)).toBe(true);
    expect(vehicle.setProperty).toHaveBeenCalledExactlyOnceWith(
      HEADLIGHTS_PROPERTY,
      on,
    );
    expect(dimension.playSound).toHaveBeenCalledExactlyOnceWith(
      "random.click",
      vehicle.location,
    );
  });
});
