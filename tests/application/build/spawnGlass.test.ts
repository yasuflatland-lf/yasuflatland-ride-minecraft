import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { SpawnGlass } from "../../../src/application/build/spawnGlass";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { BUILD_KEPT_BLOCKS } from "../../../src/domain/build/edit/guard";
import { SPAWN_GLASS } from "../../../src/domain/build/spawnGlass";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { PLACE_KEPT_BLOCKS } from "../../../src/domain/shared/keptBlocks";
import { buildFixture } from "../../support/buildFixture";
import { cellKey, nether, overworld } from "./fakes";

const command = fc.record({
  playerId: fc.string().map(asPlayerId),
  dimensionId: fc.constantFrom(overworld, nether),
  cell: fc
    .record({ x: fc.integer(), y: fc.integer(), z: fc.integer() })
    .map(cellOf),
});
const replaceable = fc
  .constantFrom(
    "air",
    "water",
    "short_grass",
    "stone",
    "oak_slab",
    "grass_path",
    "farmland",
  )
  .map((name) => blockStateOf(`minecraft:${name}`));
const kept = fc
  .constantFrom(...PLACE_KEPT_BLOCKS, ...BUILD_KEPT_BLOCKS)
  .map((id) => blockStateOf(id));

function setup() {
  const { feedback, world: blocks } = buildFixture();
  const spawnGlass = new SpawnGlass(blocks, feedback);
  return { blocks, feedback, spawnGlass };
}

it("preserves kept and protected blocks and silently accepts existing glass", async () => {
  await fc.assert(
    fc.property(
      command,
      fc.oneof(kept, replaceable, fc.constant(SPAWN_GLASS)),
      fc.constantFrom("protectedCells", "laidCells"),
      (cmd, before, protection) => {
        const { blocks, feedback, spawnGlass } = setup();
        blocks.put(cmd.cell, before);
        blocks[protection].add(cellKey(cmd.cell));
        const unchanged = before === SPAWN_GLASS;
        expect(spawnGlass.execute(cmd)).toBe(
          unchanged ? "unchanged" : "refused",
        );
        expect(blocks.writes).toBe(0);
        expect(feedback.messages).toEqual(
          unchanged ? [] : [{ message: "spawnGlassRefused" }],
        );
      },
    ),
  );
});

it("refuses kept blocks even when the cell is editable", async () => {
  await fc.assert(
    fc.property(command, kept, (cmd, before) => {
      const { blocks, feedback, spawnGlass } = setup();
      blocks.put(cmd.cell, before);
      expect(spawnGlass.execute(cmd)).toBe("refused");
      expect(blocks.writes).toBe(0);
      expect(feedback.messages).toEqual([{ message: "spawnGlassRefused" }]);
    }),
  );
});

it("writes glass exactly once at the requested cell and dimension", async () => {
  await fc.assert(
    fc.property(command, replaceable, (cmd, before) => {
      const { blocks, feedback, spawnGlass } = setup();
      blocks.put(cmd.cell, before);
      const write = vi.spyOn(blocks, "setState");
      expect(spawnGlass.execute(cmd)).toBe("placed");
      expect(spawnGlass.execute(cmd)).toBe("unchanged");
      expect(write).toHaveBeenCalledExactlyOnceWith(
        cmd.dimensionId,
        cmd.cell,
        blockStateOf("minecraft:glass"),
      );
      expect(feedback.messages).toEqual([]);
    }),
  );
});

it.each(["unreadableCells", "refusedCells"] as const)(
  "reports a refusal for %s",
  async (failure) => {
    await fc.assert(
      fc.property(command, (cmd) => {
        const { blocks, feedback, spawnGlass } = setup();
        blocks[failure].add(cellKey(cmd.cell));
        const write = vi.spyOn(blocks, "setState");
        expect(spawnGlass.execute(cmd)).toBe("refused");
        expect(write).toHaveBeenCalledTimes(
          failure === "unreadableCells" ? 0 : 1,
        );
        expect(feedback.messages).toEqual([{ message: "spawnGlassRefused" }]);
      }),
    );
  },
);
