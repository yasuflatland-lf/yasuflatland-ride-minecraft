import { beforeEach, expect, it, vi } from "vitest";
import { FirePitCover } from "../../../../src/infrastructure/camp/bedrock/firePitCovered";
import {
  registerTestGroundGear,
  TEST_GROUND_GEAR_PLACE,
} from "../../../../src/infrastructure/camp/testHooks/groundGear";
import { installResort } from "../../../../src/infrastructure/resort/install";
import {
  TEST_BEACH_CHAIR_PLACE,
  TEST_FURNITURE_PLACE,
  TEST_PARASOL_PLACE,
} from "../../../../src/infrastructure/resort/testHooks/identifiers";
import { GearOccupancyRegistry } from "../../../../src/infrastructure/shared/gear/gearOccupancy";
import { TopHostRegistry } from "../../../../src/infrastructure/shared/gear/tableTop/registry";
import { TEST_PLACER } from "../../../../src/infrastructure/shared/testHooks/freePayment";
import {
  fakeBedrock,
  fireScriptEvent,
  resetFakeBedrock,
} from "../../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
vi.mock("../../../../src/infrastructure/shared/forms/choiceForm", () => ({
  chooseFromFormResult: vi.fn(),
}));

beforeEach(resetFakeBedrock);

it.each([
  [TEST_GROUND_GEAR_PLACE, "low_chair 0 0 0 0"],
  [TEST_GROUND_GEAR_PLACE, "fire_pit 0 0 0 0"],
  [TEST_FURNITURE_PLACE, "dining_chair 0 0 0 0"],
  [TEST_BEACH_CHAIR_PLACE, "0 0 0 0"],
  [TEST_PARASOL_PLACE, "0 0 0 0"],
] as const)("places %s %s without looking up an inventory", (id, message) => {
  const entity = { id: "placed", setRotation: vi.fn() };
  const runCommand = vi.fn();
  fakeBedrock.world.getDimension.mockReturnValue({
    runCommand,
    getEntities: () => (runCommand.mock.calls.length ? [entity] : []),
    getBlock: ({ y }: { y: number }) => ({
      isAir: y > 0,
      typeId: y > 0 ? "minecraft:air" : "minecraft:stone",
    }),
    getBlockFromRay: ({ x, z }: { x: number; z: number }) => ({
      face: "Up",
      faceLocation: { y: 0 },
      block: { location: { x: Math.floor(x), y: 0, z: Math.floor(z) } },
    }),
  });
  const deps = {
    occupancy: new GearOccupancyRegistry(),
    isVehicleSpace: () => false,
  };
  if (id === TEST_GROUND_GEAR_PLACE)
    registerTestGroundGear({ ...deps, firePitCover: new FirePitCover() });
  else
    installResort({
      ...deps,
      topHosts: new TopHostRegistry(),
      isCampSpace: () => false,
      placeHostedOnTop: () => false,
    });
  fireScriptEvent(fakeBedrock.events, id, message);
  expect(runCommand).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/^summon /),
  );
  expect(entity.setRotation).toHaveBeenCalledTimes(1);
  expect(fakeBedrock.world.getEntity).not.toHaveBeenCalledWith(TEST_PLACER);
});
