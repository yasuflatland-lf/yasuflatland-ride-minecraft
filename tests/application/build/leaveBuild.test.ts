import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { CopyBox } from "../../../src/application/build/copyBox";
import { CopySelection } from "../../../src/application/build/copySelection";
import { LeaveBuild } from "../../../src/application/build/leaveBuild";
import { UpdateBuildModes } from "../../../src/application/build/updateBuildModes";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { selectionOf } from "../../../src/domain/build/selection";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { structureClipboard } from "../../support/buildClipboard";
import { selectBetween, startAt } from "../../support/buildSession";
import { FakeFeedback, FakeSessions, FakeTapTargets, overworld } from "./fakes";
import { FakeStructureStore } from "./fakes/structureStore";

it("reports noSelection on utility Copy after leaving idle build mode", () => {
  const repo = new FakeSessions();
  const playerId = asPlayerId("builder");
  const session = repo.getOrCreate(playerId);
  const cell = cellOf({ x: 0, y: 64, z: 0 });
  session.confirmBox(
    selectionOf(
      overworld,
      cellBox(cell, cell),
      blockStateOf("minecraft:stone"),
    ),
  );
  expect(session.flow.kind).toBe("idle");

  new LeaveBuild(repo, new FakeTapTargets()).execute(playerId);
  const feedback = new FakeFeedback();
  new CopySelection(
    repo,
    new CopyBox(repo, new FakeStructureStore(), feedback),
    feedback,
    { facingOf: () => "east" },
  ).execute({ playerId });
  expect(feedback.messages).toEqual([{ message: "noSelection" }]);
  expect(session.clipboard).toBeUndefined();
});

it.each([
  ["selected", BUILD_SPEC.modeLeaveTicks],
  ["point1", BUILD_SPEC.modeLeaveTicks],
  ["baseHeight", BUILD_SPEC.modeLeaveTicks],
  ["pasteAim", BUILD_SPEC.modeLeaveTicks],
] as const)("leaves %s on nonholding tick %i", (kind, leaveTick) => {
  const repo = new FakeSessions();
  const playerId = asPlayerId("builder");
  const leave = new LeaveBuild(repo, new FakeTapTargets());
  const execute = vi.spyOn(leave, "execute");
  const modes = new UpdateBuildModes(repo, leave);
  modes.execute([{ playerId, held: "wand" }]);
  const session = repo.getOrCreate(playerId);
  session.tapBlock(
    overworld,
    cellOf({ x: 0, y: 64, z: 0 }),
    blockStateOf("minecraft:stone"),
    OVERWORLD_RANGE,
  );
  if (kind === "selected")
    session.tapAir(cellOf({ x: 2, y: 64, z: 0 }), OVERWORLD_RANGE);
  if (kind === "baseHeight")
    session.tapAir(cellOf({ x: 2, y: 64, z: 2 }), OVERWORLD_RANGE);
  if (kind === "pasteAim") {
    const cell = cellOf({ x: 0, y: 64, z: 0 });
    const box = cellBox(cell, cell);
    const stone = blockStateOf("minecraft:stone");
    session.completeCopy(
      selectionOf(overworld, box, stone),
      structureClipboard(box, () => stone),
    );
  }
  expect(session.flow.kind).toBe(kind);

  for (let tick = 1; tick < leaveTick; tick++) {
    modes.execute([{ playerId, held: "none" }]);
    expect(execute).not.toHaveBeenCalled();
  }
  modes.execute([{ playerId, held: "none" }]);
  expect(execute).toHaveBeenCalledExactlyOnceWith(playerId);
  expect(session.flow.kind).toBe("idle");
});

it("clears the selection on an item switch while retaining history", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: -100, max: 100 }), (x) => {
      const repo = new FakeSessions();
      const id = asPlayerId("builder");
      const session = repo.getOrCreate(id);
      const cell = cellOf({ x, y: 60, z: 0 });
      const stone = blockStateOf("minecraft:stone");
      const history = {
        dimensionId: overworld,
        changes: [
          { cell, before: stone, after: blockStateOf("minecraft:dirt") },
        ],
      };
      session.finishEdit(history, "undoable");
      selectBetween(session, {
        dimensionId: overworld,
        from: cell,
        to: cell,
        material: stone,
      });
      const targets = new FakeTapTargets();
      targets.show(id, { dimensionId: overworld, cell });
      new LeaveBuild(repo, targets).execute(id);
      expect(targets.placements.has(id)).toBe(false);
      expect(session.flow).toEqual({ kind: "idle" });
      expect(session.takeUndo()).toEqual({ kind: "cells", record: history });
    }),
  );
});

it("hides on mode exit when the flow reached idle before the next preview", () => {
  const repo = new FakeSessions();
  const playerId = asPlayerId("builder");
  const targets = new FakeTapTargets();
  const modes = new UpdateBuildModes(repo, new LeaveBuild(repo, targets));
  for (let tick = 0; tick < BUILD_SPEC.modeEnterTicks; tick++)
    modes.execute([{ playerId, held: "wand" }]);
  const session = repo.getOrCreate(playerId);
  const cell = cellOf({ x: 0, y: 60, z: 0 });
  startAt(session, {
    dimensionId: overworld,
    cell,
    material: blockStateOf("minecraft:stone"),
  });
  targets.show(playerId, { dimensionId: overworld, cell });
  session.clearSelection();

  for (let tick = 0; tick < BUILD_SPEC.modeLeaveTicks; tick++)
    modes.execute([{ playerId, held: "none" }]);

  expect(modes.isInBuildMode(playerId)).toBe(false);
  expect(targets.placements.has(playerId)).toBe(false);
});
