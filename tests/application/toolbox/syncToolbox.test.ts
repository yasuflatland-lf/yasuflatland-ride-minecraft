import fc from "fast-check";
import { expect, it, vi } from "vitest";
import type { ToolboxInventory } from "../../../src/application/toolbox/ports";
import { SyncToolbox } from "../../../src/application/toolbox/syncToolbox";
import { asPlayerId } from "../../../src/domain/shared/ids";
import type { ToolItemId } from "../../../src/domain/toolbox/stock";
import type { PlayMode } from "../../../src/domain/toolbox/sync";

const player = asPlayerId("p");
const toolbox = "ride:toolbox" as ToolItemId;
const suv = "ride:suv" as ToolItemId;
const modes = fc.constantFrom<PlayMode>(
  "survival",
  "adventure",
  "creative",
  "spectator",
);

it("syncs carried toolboxes on joins, respawns and mode changes", () => {
  fc.assert(
    fc.property(
      modes,
      fc.integer({ min: 0, max: 3 }),
      fc.boolean(),
      fc.array(fc.oneof(modes, fc.constantFrom("join", "death", "loss")), {
        minLength: 1,
      }),
      (initialMode, owned, carriesSuv, events) => {
        let mode = initialMode;
        let items = Array<ToolItemId>(owned).fill(toolbox);
        if (carriesSuv) items.push(suv);
        const sync = new SyncToolbox(
          { modeOf: () => mode },
          {
            stacks: () => items.map((id, slot) => ({ slot, id, amount: 1 })),
            heldSlot: vi.fn(() => 0),
            clear(id, slots) {
              expect(id).toBe(player);
              expect(mode).toBe("creative");
              expect(slots.length).toBeGreaterThan(0);
              items = items.filter((_, slot) => !slots.includes(slot));
            },
            give(id, ids) {
              expect(id).toBe(player);
              expect(ids).toEqual([toolbox]);
              items.push(...ids);
            },
          },
          toolbox,
        );
        for (const event of events) {
          if (event === "loss" || event === "death") {
            items = items.filter((id) => id !== toolbox);
          }
          if (event === "loss") continue;
          if (event !== "join" && event !== "death") mode = event;
          const before = items.filter((id) => id === toolbox).length;
          sync.run(player);
          const after = items.filter((id) => id === toolbox).length;
          if (mode === "creative") expect(after).toBe(0);
          else if (mode === "spectator") expect(after).toBe(before);
          else expect(after).toBe(Math.max(1, before));
          expect(items.includes(suv)).toBe(carriesSuv);
        }
      },
    ),
  );
});

it("skips missing inventory and retries a failed give on the next trigger", () => {
  const give = vi.fn().mockImplementationOnce(() => {
    throw new Error("failed");
  });
  const stacks = vi
    .fn<ToolboxInventory["stacks"]>()
    .mockReturnValueOnce(undefined)
    .mockReturnValue([]);
  const sync = new SyncToolbox(
    { modeOf: () => "survival" },
    {
      stacks,
      heldSlot: vi.fn(() => 0),
      clear: vi.fn(),
      give,
    },
    toolbox,
  );
  sync.run(player);
  expect(give).not.toHaveBeenCalled();
  expect(() => sync.run(player)).toThrow("failed");
  sync.run(player);
  expect(give).toHaveBeenCalledTimes(2);
});
