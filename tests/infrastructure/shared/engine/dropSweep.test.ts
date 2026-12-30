import { type Entity, world } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import {
  DropSweep,
  registerDropSweep,
} from "../../../../src/infrastructure/shared/engine/dropSweep";
import { resetFakeBedrock } from "../../../support/fakeBedrock";

beforeEach(() => resetFakeBedrock());
vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule({
    EntityInitializationCause: { Loaded: "Loaded" },
  }),
);
it("sweeps spawned entities but not loaded ones", () => {
  const sweep = vi.fn();
  registerDropSweep(sweep);
  const callback = vi.mocked(world.afterEvents.entitySpawn.subscribe).mock
    .calls[0]?.[0];
  const entity = {} as never;
  callback?.({ entity, cause: "Spawned" } as never);
  callback?.({ entity, cause: "Loaded" } as never);
  expect(sweep).toHaveBeenCalledExactlyOnceWith(entity);
});

it.each([
  { typeId: "minecraft:cow", isValid: true },
  { typeId: "minecraft:item", isValid: false },
])(
  "leaves $typeId (valid: $isValid) inside a fresh box alone",
  (properties) => {
    const drops = new DropSweep(() => 10);
    const location = { x: 0, y: 0, z: 0 };
    drops.record("overworld", location, { x: 1, y: 1, z: 1 });
    const remove = vi.fn();
    const entity = {
      ...properties,
      location,
      dimension: { id: "overworld" },
      remove,
    };
    expect(drops.sweep(entity as unknown as Entity)).toBe(false);
    expect(remove).not.toHaveBeenCalled();
  },
);

it("a column of cells erased on one tick leaves one record", () => {
  const drops = new DropSweep(() => 10);
  for (let y = 319; y >= -64; y--) {
    drops.record("overworld", { x: 2, y, z: 3 }, { x: 3, y: y + 1, z: 4 });
  }
  expect(drops).toMatchObject({
    fills: [{ min: { y: -64 }, max: { y: 320 } }],
  });
});
