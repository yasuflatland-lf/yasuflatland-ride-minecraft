import * as fc from "fast-check";
import { expect, it } from "vitest";
import { blockStateOf } from "../../../../src/domain/build/blockState";
import {
  adjustHeight,
  confirmLiveHeight,
  confirmTappedSpan,
  setHeight,
} from "../../../../src/domain/build/flow/heightFlow";
import { beginPasteAim } from "../../../../src/domain/build/flow/paste";
import {
  chooseStairs,
  fixStairGoal,
} from "../../../../src/domain/build/flow/stairFlow";
import {
  type BuildFlow,
  startOf,
} from "../../../../src/domain/build/flow/state";
import {
  backToAiming,
  stepBackSelection,
  withoutStepBack,
} from "../../../../src/domain/build/flow/stepBack";
import { chooseTerrain } from "../../../../src/domain/build/flow/terrainFlow";
import { staircaseToward } from "../../../../src/domain/build/stairs/staircase";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { OVERWORLD_RANGE } from "../../../helpers/buildHeightRange";
import { cell, nearCell } from "../../../support/arbitraries";
import {
  chooseHeightedFlow,
  tapAir,
  tapBlock,
} from "../../../support/buildSelection";

const material = blockStateOf("minecraft:stone");
const dimension = asDimensionId("minecraft:nether");

it("reverses every fresh end tap to the exact original first point", async () => {
  await fc.assert(
    // Nearby taps exercise aligned and level selections as well as boxes.
    fc.property(nearCell, nearCell, (start, end) => {
      const point = tapBlock(
        { kind: "idle" },
        dimension,
        cellOf(start),
        material,
      );
      const flow = tapAir(point, cellOf(end));
      const result = stepBackSelection(flow);
      expect(result).toEqual({ flow: point, cleared: "end" });
      expect(result && startOf(result.flow)).toBe(startOf(point));
      expect(stepBackSelection(point)).toEqual({
        flow: { kind: "idle" },
        cleared: "start",
      });
      const stripped = withoutStepBack(flow);
      expect(stripped).not.toHaveProperty("freshEnd");
      expect(withoutStepBack(stripped)).toBe(stripped);
      expect(stepBackSelection(stripped)).toBeUndefined();
      expect(stepBackSelection(withoutStepBack(point))).toEqual(
        stepBackSelection(point),
      );
    }),
  );
});

it("does not step back confirmed heights, adjusted heights or operation flows", async () => {
  await fc.assert(
    fc.property(cell, fc.integer({ min: 1, max: 20 }), (start, size) => {
      const point = tapBlock(
        { kind: "idle" },
        dimension,
        cellOf(start),
        material,
      );
      const base = tapAir(
        point,
        cellOf({
          ...start,
          x: start.x + size,
          z: start.z + size,
        }),
      );
      expect(base.kind).toBe("baseHeight");
      if (base.kind !== "baseHeight") throw new Error("Expected base height");
      const selected = confirmLiveHeight(base);
      const line = tapAir(point, cellOf({ ...start, x: start.x + size }));
      const stairAim = chooseStairs(line, "stairs");
      if (stairAim.kind !== "stairAim") throw new Error("Expected stair aim");
      const stairs = staircaseToward(
        stairAim.row,
        cellOf({
          ...start,
          y: start.y + 2,
          z: start.z + 3,
        }),
      );
      if (!stairs) throw new Error("Expected staircase");
      const operations = [
        chooseHeightedFlow(selected, "gable"),
        chooseTerrain(selected, "fillBelow"),
        stairAim,
        fixStairGoal(stairAim, stairs),
      ];
      const flows: BuildFlow[] = [
        { kind: "idle" },
        beginPasteAim(),
        selected,
        confirmTappedSpan(base, OVERWORLD_RANGE),
        adjustHeight(selected, OVERWORLD_RANGE),
        ...operations,
      ];
      for (const flow of flows) expect(stepBackSelection(flow)).toBeUndefined();
      for (const flow of operations) {
        expect(backToAiming(flow)).toEqual(point);
        expect(startOf(flow)).toBe(startOf(point));
      }
      expect(stepBackSelection(setHeight(base, size))?.flow).toEqual(point);
    }),
  );
});
