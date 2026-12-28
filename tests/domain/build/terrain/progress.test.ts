import * as fc from "fast-check";
import { expect, it } from "vitest";
import { blockStateOf } from "../../../../src/domain/build/blockState";
import { beginPasteAim } from "../../../../src/domain/build/flow/paste";
import type { BuildFlow } from "../../../../src/domain/build/flow/state";
import { showsTerrainProgress } from "../../../../src/domain/build/terrain/progress";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { selectionFlows } from "../../../support/buildSelection";

it("reserves the action bar for the preview HUD and for other features outside build mode", () => {
  const { selected, inProgress } = selectionFlows(
    cellOf({ x: 0, y: 64, z: 0 }),
    asDimensionId("overworld"),
    blockStateOf("minecraft:stone"),
  );
  const flows: BuildFlow[] = [
    { kind: "idle" },
    selected,
    ...inProgress,
    beginPasteAim(),
  ];
  const visibleInBuildMode: Record<BuildFlow["kind"], boolean> = {
    idle: true,
    point1: true,
    selected: true,
    terrainConfirm: true,
    stairAim: true,
    stairContents: true,
    baseHeight: false,
    heightStep: false,
    pasteAim: false,
  };
  expect(flows.map((flow) => flow.kind).sort()).toEqual(
    Object.keys(visibleInBuildMode).sort(),
  );

  fc.assert(
    fc.property(
      fc.constantFrom(...flows),
      fc.boolean(),
      (flow, isInBuildMode) => {
        expect(showsTerrainProgress({ isInBuildMode, flow })).toBe(
          isInBuildMode && visibleInBuildMode[flow.kind],
        );
      },
    ),
    {
      examples: flows.flatMap((flow) => [
        [flow, true],
        [flow, false],
      ]),
    },
  );
});
