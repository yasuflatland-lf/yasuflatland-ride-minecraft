import { world } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import { registerCutDrops } from "../../../../src/infrastructure/vehicle/bedrock/handlers/cutDrops";
import { resetFakeBedrock } from "../../../support/fakeBedrock";

beforeEach(() => resetFakeBedrock());
vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule({
    EntityInitializationCause: { Loaded: "Loaded" },
  }),
);
it("sweeps spawned entities but not loaded ones", () => {
  const sweep = vi.fn();
  registerCutDrops(sweep);
  const callback = vi.mocked(world.afterEvents.entitySpawn.subscribe).mock
    .calls[0]?.[0];
  const entity = {} as never;
  callback?.({ entity, cause: "Spawned" } as never);
  callback?.({ entity, cause: "Loaded" } as never);
  expect(sweep).toHaveBeenCalledExactlyOnceWith(entity);
});
