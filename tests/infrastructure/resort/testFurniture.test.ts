import { beforeEach, expect, it, vi } from "vitest";
import { TakeBackFurniture } from "../../../src/application/resort/takeBackFurniture";
import type { HostedKindId } from "../../../src/application/shared/ports/hostedItem";
import { asFurnitureId } from "../../../src/domain/resort/ids";
import { BedrockFurnitureWorld } from "../../../src/infrastructure/resort/bedrock/bedrockFurnitureWorld";
import { TEST_FURNITURE_TOP } from "../../../src/infrastructure/resort/testHooks/identifiers";
import { registerTestFurniture } from "../../../src/infrastructure/resort/testHooks/testFurniture";
import { TopHostRegistry } from "../../../src/infrastructure/shared/gear/tableTop/registry";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const onScriptEventReceive = fakeBedrock.events.signal(
  "system.afterEvents.scriptEventReceive",
).subscribe;
const { system } = fakeBedrock;

beforeEach(() => {
  resetFakeBedrock();
  fakeBedrock.world.getDimension.mockImplementation(() => ({
    id: "overworld",
  }));
});
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);

it("forwards a tabletop placement event only for the two kinds placed by dining table scenarios", () => {
  const deps = {
    topHosts: new TopHostRegistry(),
    occupancy: { isOccupied: () => false },
    isVehicleSpace: () => false,
    isCampSpace: () => false,
  };
  const adapter = new BedrockFurnitureWorld(deps);
  vi.spyOn(adapter, "ownerAt").mockReturnValue(asFurnitureId("table"));
  registerTestFurniture(adapter, new TakeBackFurniture(adapter), deps);
  const receive = onScriptEventReceive.mock.calls[0]?.[0];
  const event = {
    sourceType: "Server",
    id: TEST_FURNITURE_TOP,
    message: "test_item 0 64 1",
  };
  receive(event);
  expect(system.sendScriptEvent).not.toHaveBeenCalled();
  deps.topHosts.registerHosted({
    kind: "test_item" as HostedKindId,
    entityTypeId: "test:item",
    itemTypeId: "test:placer",
    hostProperty: "test:host",
    footprint: { halfX: 1, halfZ: 1 },
  });
  receive(event);
  expect(system.sendScriptEvent).not.toHaveBeenCalled();
  for (const kind of ["gas_lantern", "dutch_oven"]) {
    receive({ ...event, message: `${kind} 0 64 1` });
    expect(system.sendScriptEvent).toHaveBeenLastCalledWith(
      `yasu_ride:test_${kind}_on_top`,
      "dining_table table 0 0",
    );
  }
  expect(system.sendScriptEvent).toHaveBeenCalledTimes(2);
});
