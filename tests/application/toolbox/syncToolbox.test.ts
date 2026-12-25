import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import type { ToolboxInventory } from "../../../src/application/toolbox/ports";
import { SyncToolbox } from "../../../src/application/toolbox/syncToolbox";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { TOOLBOX_SPEC } from "../../../src/domain/toolbox/spec";
import type { ToolItemId } from "../../../src/domain/toolbox/stock";
import { type PlayMode, toolboxChange } from "../../../src/domain/toolbox/sync";

const player = asPlayerId("p");
const toolbox = "ride:toolbox" as ToolItemId;
const suv = "ride:suv" as ToolItemId;
const modes = fc.constantFrom<PlayMode>(
  "survival",
  "adventure",
  "creative",
  "spectator",
);

it("grants only on a give decision and never clears carried items", async () => {
  await fc.assert(
    fc.property(modes, fc.boolean(), fc.boolean(), (mode, carried, atFeet) => {
      const give = vi.fn();
      const clear = vi.fn();
      const sync = new SyncToolbox(
        { modeOf: () => mode, near: vi.fn() },
        {
          stacks: () => (carried ? [{ slot: 0, id: toolbox, amount: 1 }] : []),
          heldSlot: vi.fn(),
          give,
          clear,
        },
        { liesNear: () => atFeet },
        toolbox,
      );
      sync.grantIfMissing(player);
      if (toolboxChange(mode, { carried, atFeet }) === "give") {
        expect(give).toHaveBeenCalledExactlyOnceWith(player, [toolbox]);
      } else {
        expect(give).not.toHaveBeenCalled();
      }
      expect(clear).not.toHaveBeenCalled();
    }),
  );
});

it("syncs carried and nearby toolboxes on joins, respawns and mode changes", async () => {
  await fc.assert(
    fc.property(
      modes,
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      fc.array(
        fc.oneof(
          modes,
          fc.constantFrom("join", "death", "loss", "walk away", "pick up"),
        ),
        { minLength: 1 },
      ),
      (initialMode, owned, carriesSuv, fullBag, events) => {
        let mode = initialMode;
        let items = owned ? [toolbox] : [];
        if (carriesSuv) items.push(suv);
        let full = fullBag;
        let nearby = 0;
        const liesNear = vi.fn(() => nearby > 0);
        const sync = new SyncToolbox(
          { modeOf: () => mode, near: vi.fn() },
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
              if (full) nearby += ids.length;
              else items.push(...ids);
            },
          },
          { liesNear },
          toolbox,
        );
        for (const event of events) {
          if (event === "walk away") {
            nearby = 0;
            continue;
          }
          if (event === "pick up") {
            full = false;
            items.push(...Array<ToolItemId>(nearby).fill(toolbox));
            nearby = 0;
            continue;
          }
          if (event === "loss" || event === "death") {
            items = items.filter((id) => id !== toolbox);
          }
          if (event === "loss") continue;
          if (event === "death") nearby = 0;
          if (event !== "join" && event !== "death") mode = event;
          const before = items.filter((id) => id === toolbox).length;
          const groundBefore = nearby;
          liesNear.mockClear();
          sync.run(player);
          const after = items.filter((id) => id === toolbox).length;
          if (before > 0) expect(liesNear).not.toHaveBeenCalled();
          else {
            expect(liesNear).toHaveBeenCalledExactlyOnceWith(
              player,
              toolbox,
              TOOLBOX_SPEC.atFeetRadius,
            );
          }
          if (mode === "creative") {
            expect(after).toBe(0);
            expect(nearby).toBe(groundBefore);
          } else if (mode === "spectator") {
            expect(after).toBe(before);
            expect(nearby).toBe(groundBefore);
          } else {
            expect(after + nearby).toBe(1);
            if (before + groundBefore > 0) {
              expect(after).toBe(before);
              expect(nearby).toBe(groundBefore);
            }
          }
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
    { modeOf: () => "survival", near: vi.fn() },
    {
      stacks,
      heldSlot: vi.fn(() => 0),
      clear: vi.fn(),
      give,
    },
    { liesNear: vi.fn(() => false) },
    toolbox,
  );
  sync.run(player);
  expect(give).not.toHaveBeenCalled();
  expect(() => sync.run(player)).toThrow("failed");
  sync.run(player);
  expect(give).toHaveBeenCalledTimes(2);
});
