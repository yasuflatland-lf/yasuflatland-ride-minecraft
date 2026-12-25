import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { registerLaidLayerLifecycle } from "../../../../src/infrastructure/resort/bedrock/laidLayerLifecycle";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);

const step = fc.record({
  id: fc.constantFrom("a", "b", "other"),
  event: fc.constantFrom("remove", "load", "scan"),
  origin: fc.constantFrom("readable", "unloaded", "throws"),
  success: fc.boolean(),
});

it("retries pending removals until cleared or reloaded, only at readable origins", async () => {
  await fc.assert(
    fc.property(fc.array(step, { minLength: 5, maxLength: 40 }), (steps) => {
      resetFakeBedrock();
      const { events, system } = fakeBedrock;
      const loaded = new Set<string>();
      const pending = new Set<string>();
      const origins = new Map<string, string>();
      const remember = vi.fn();
      const clear = vi.fn();
      const { retryCleared } = registerLaidLayerLifecycle({
        owns: (type) => type === "gear",
        idOf: (entity) => entity.id,
        remember,
        isLoaded: (id) => {
          expect(id).not.toBe("other");
          return loaded.has(id);
        },
        clear,
        ownerAt: () => undefined,
      });
      function scan(success: boolean, retry: () => void) {
        const ready = [...pending].filter(
          (id) => origins.get(id) === "readable",
        );
        clear.mockReturnValue(success);
        retry();
        expect(clear.mock.calls.map(([id]) => id).sort()).toEqual(ready.sort());
        clear.mockClear();
        if (success) for (const id of ready) pending.delete(id);
      }
      for (const { id, event, origin, success } of steps) {
        origins.set(id, origin);
        const entity = {
          id,
          typeId: id === "other" ? "other" : "gear",
          location: { x: 1.5, y: 64, z: -0.5 },
          dimension: {
            getBlock() {
              if (origins.get(id) === "throws") throw new Error("unloaded");
              return origins.get(id) === "readable" ? {} : undefined;
            },
          },
        };
        remember.mockClear();
        if (event === "remove") {
          events.fire("world.beforeEvents.entityRemove", {
            removedEntity: entity,
          });
        } else if (event === "load") {
          events.fire("world.afterEvents.entityLoad", { entity });
        }
        if (id === "other" && event !== "scan") {
          expect(remember).not.toHaveBeenCalled();
          expect(system.run).not.toHaveBeenCalled();
          expect(clear).not.toHaveBeenCalled();
          continue;
        }
        if (event === "remove") {
          loaded.delete(id);
          pending.add(id);
          expect(clear).not.toHaveBeenCalled();
          expect(system.run).toHaveBeenCalledOnce();
          scan(success, system.run.mock.calls[0]?.[0]);
          system.run.mockClear();
        } else {
          if (event === "load") {
            loaded.add(id);
            pending.delete(id);
          }
          scan(success, retryCleared);
        }
        if (event !== "scan")
          expect(remember).toHaveBeenCalledExactlyOnceWith(entity);
      }
      loaded.clear();
      for (const id of origins.keys()) origins.set(id, "readable");
      scan(true, retryCleared);
      scan(true, retryCleared);
    }),
  );
});
