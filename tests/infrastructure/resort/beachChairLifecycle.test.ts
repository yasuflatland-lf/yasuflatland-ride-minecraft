import { beforeEach, expect, it, vi } from "vitest";
import { LieOnBeachChair } from "../../../src/application/resort/lieOnBeachChair";
import { BEACH_CHAIR_SPEC } from "../../../src/domain/resort/spec";
import { BedrockBeachChairWorld } from "../../../src/infrastructure/resort/bedrock/bedrockBeachChairWorld";
import { registerBeachChairLifecycle } from "../../../src/infrastructure/resort/bedrock/handlers/beachChairLifecycle";
import { BEACH_CHAIR } from "../../../src/infrastructure/resort/identifiers";
import { TopHostRegistry } from "../../../src/infrastructure/shared/gear/tableTop/registry";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { system } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => {
  resetFakeBedrock();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
function fixture() {
  const chairs = new Map([
    ["overworld", "lounge chair"],
    ["nether", "red chair"],
    ["the_end", "purple chair"],
  ]);
  fakeBedrock.world.getDimension.mockImplementation((name: string) => ({
    getEntities: ({ type }: { type: string }) => {
      const id = chairs.get(name);
      return type === BEACH_CHAIR && id ? [{ id }] : [];
    },
  }));
  const riders = new LieOnBeachChair(
    new BedrockBeachChairWorld({
      topHosts: new TopHostRegistry(),
      occupancy: { isOccupied: () => false },
      isVehicleSpace: () => false,
      isCampSpace: () => false,
    }),
    { warn: vi.fn() },
  );
  const refresh = vi.spyOn(riders, "refresh").mockImplementation(() => {});
  registerBeachChairLifecycle(riders);
  return { refresh, chairs };
}

it("scans all loaded dimensions at the dismount interval after reload", () => {
  const f = fixture();
  expect(system.runInterval).toHaveBeenCalledExactlyOnceWith(
    expect.any(Function),
    BEACH_CHAIR_SPEC.dismountScanTicks,
  );
  system.runInterval.mock.calls[0]?.[0]();
  expect(f.refresh).toHaveBeenCalledOnce();
  expect(new Set(f.refresh.mock.calls[0]?.[0])).toEqual(
    new Set(f.chairs.values()),
  );
  f.chairs.clear();
  system.runInterval.mock.calls[0]?.[0]();
  expect(f.refresh).toHaveBeenLastCalledWith([]);
});
