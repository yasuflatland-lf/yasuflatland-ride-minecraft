import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { PressUndo } from "../../../src/application/build/pressUndo";
import { StepBackSelection } from "../../../src/application/build/stepBackSelection";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { stepBackSelection } from "../../../src/domain/build/flow/stepBack";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { structureClipboard } from "../../support/buildClipboard";
import {
  aimLiveHeight,
  enterHeightStep,
  enterStairContents,
  enterTerrainConfirm,
  holdClipboard,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { FakeFeedback, FakeSessions, nether } from "./fakes";

it("routes to edit undo exactly when the flow has no selection step to reverse", async () => {
  const coord = fc.integer({ min: -100, max: 100 });
  await fc.assert(
    fc.property(
      fc.record({ x: coord, y: coord, z: coord }),
      fc.integer({ min: 1, max: 20 }),
      (cell, size) => {
        const playerId = asPlayerId("p");
        const repo = new FakeSessions();
        const feedback = new FakeFeedback();
        const session = repo.getOrCreate(playerId);
        const corners = {
          dimensionId: nether,
          from: cellOf(cell),
          to: cellOf({ ...cell, x: cell.x + size, z: cell.z + size }),
          material: blockStateOf("minecraft:stone"),
        };
        const row = { ...corners, to: cellOf({ ...cell, x: cell.x + size }) };
        const goal = cellOf({ ...cell, y: cell.y + 2, z: cell.z + 3 });
        const undo = { execute: vi.fn(() => ({})) };
        const press = new PressUndo(
          new StepBackSelection(repo, feedback),
          undo,
        );
        const setups = [
          () =>
            startAt(session, {
              dimensionId: nether,
              cell: corners.from,
              material: corners.material,
            }),
          () => aimLiveHeight(session, { ...corners, height: 1 }),
          () => selectBetween(session, row),
          () => {
            selectBetween(session, row);
            session.openSelectionMenu();
          },
          () => {},
          () => selectBetween(session, corners),
          () => {
            const selected = selectBetween(session, corners);
            session.confirmBox(selected.selection, "selected", selected.taps);
          },
          () => {
            const selected = selectBetween(session, corners);
            session.confirmBox(selected.selection, "selected", selected.taps);
          },
          () => {
            selectBetween(session, corners);
            session.adjustHeight(OVERWORLD_RANGE);
          },
          () => {
            selectBetween(session, corners);
            enterHeightStep(session, "gable");
          },
          () => {
            selectBetween(session, corners);
            enterTerrainConfirm(session, "fillBelow");
          },
          () => {
            selectBetween(session, row);
            session.chooseStairs("stairs");
          },
          () => {
            selectBetween(session, row);
            enterStairContents(session, "stairs", goal);
          },
          () => {
            const selected = selectBetween(session, corners);
            holdClipboard(
              session,
              selected.selection,
              structureClipboard(selected.selection.box),
            );
          },
        ];
        for (const setup of setups) {
          undo.execute.mockClear();
          session.clearSelection();
          setup();
          const flow = session.flow;
          const expected = stepBackSelection(flow);
          expect(press.execute({ playerId })).toBe(
            expected ? "stepped" : "undone",
          );
          expect(undo.execute).toHaveBeenCalledTimes(expected ? 0 : 1);
          if (!expected)
            expect(undo.execute).toHaveBeenCalledWith({ playerId });
        }
      },
    ),
  );
});
