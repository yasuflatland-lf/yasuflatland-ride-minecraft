import fc from "fast-check";
import { expect, it, vi } from "vitest";
import { GrantToolbox } from "../../../src/application/toolbox/grantToolbox";
import type { ToolboxInventory } from "../../../src/application/toolbox/ports";
import { asPlayerId } from "../../../src/domain/shared/ids";
import type { PlayMode } from "../../../src/domain/toolbox/grant";
import type { ToolItemId } from "../../../src/domain/toolbox/stock";

const player = asPlayerId("p");
const toolbox = "ride:toolbox" as ToolItemId;
const modes = fc.constantFrom<PlayMode>(
  "survival",
  "adventure",
  "creative",
  "spectator",
);

it("replaces missing toolboxes only on eligible joins, respawns and mode changes", () => {
  fc.assert(
    fc.property(
      modes,
      fc.boolean(),
      fc.array(fc.oneof(modes, fc.constantFrom("join", "death", "loss")), {
        minLength: 1,
      }),
      (initialMode, owned, events) => {
        let mode = initialMode;
        const items = owned ? [toolbox] : [];
        const grant = new GrantToolbox(
          { modeOf: () => mode },
          {
            stacks: () => items.map((id, slot) => ({ slot, id, amount: 1 })),
            heldSlot: vi.fn(() => 0),
            clear: vi.fn(),
            give(id, ids) {
              expect(id).toBe(player);
              expect(ids).toEqual([toolbox]);
              items.push(...ids);
            },
          },
          toolbox,
        );
        for (const event of events) {
          if (event === "loss" || event === "death") items.length = 0;
          if (event === "loss") continue;
          if (event !== "join" && event !== "death") mode = event;
          const before = items.length;
          grant.run(player);
          expect(items).toHaveLength(
            mode === "creative" || mode === "spectator" ? before : 1,
          );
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
  const grant = new GrantToolbox(
    { modeOf: () => "survival" },
    {
      stacks,
      heldSlot: vi.fn(() => 0),
      clear: vi.fn(),
      give,
    },
    toolbox,
  );
  grant.run(player);
  expect(give).not.toHaveBeenCalled();
  expect(() => grant.run(player)).toThrow("failed");
  grant.run(player);
  expect(give).toHaveBeenCalledTimes(2);
});
