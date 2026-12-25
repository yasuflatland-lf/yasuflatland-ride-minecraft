import { beforeEach, describe, expect, it, vi } from "vitest";
import { asPlayerId, asVehicleId } from "../../../../src/domain/shared/ids";
import { Fleet } from "../../../../src/domain/vehicle/fleet/fleet";
import { fleetLimitOf } from "../../../../src/domain/vehicle/kinds/index";
import { FLEET_PROPERTY } from "../../../../src/infrastructure/vehicle/bedrock/identifiers";
import { DynamicPropertyFleetRepository } from "../../../../src/infrastructure/vehicle/persistence/dynamicPropertyFleetRepository";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

const stored = fakeBedrock.worldProperties;
vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

function repository() {
  const log = { warn: vi.fn<(message: string) => void>() };
  return { repo: new DynamicPropertyFleetRepository(log, fleetLimitOf), log };
}

beforeEach(() => stored.clear());

describe("DynamicPropertyFleetRepository (ADR 0038)", () => {
  it("loads an empty fleet when the world has no stored fleet", () => {
    const { repo, log } = repository();
    expect(repo.load().state()).toEqual({ order: [], evicted: [] });
    expect(log.warn).not.toHaveBeenCalled();
  });

  it("loads back the order and the evicted list it saved", () => {
    const { repo } = repository();
    const state = {
      order: [
        {
          id: asVehicleId("a"),
          kind: "suv" as const,
          owner: asPlayerId("player"),
        },
        { id: asVehicleId("b"), kind: "sportsboat" as const },
      ],
      evicted: [{ id: asVehicleId("c"), kind: "suv" as const }],
    };
    repo.save(Fleet.restore(state, fleetLimitOf));
    expect(stored.get(FLEET_PROPERTY)).toBe(
      JSON.stringify({ version: 3, ...state }),
    );
    expect(repo.load().state()).toEqual(state);
  });

  it("starts over with an empty fleet and warns when the stored fleet is malformed", () => {
    const { repo, log } = repository();
    stored.set(FLEET_PROPERTY, "{");
    expect(repo.load().state()).toEqual({ order: [], evicted: [] });
    expect(log.warn).toHaveBeenCalledOnce();
    expect(log.warn.mock.calls[0]?.[0]).toContain(FLEET_PROPERTY);
  });
});
