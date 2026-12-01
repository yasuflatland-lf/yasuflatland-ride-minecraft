import type { BlockState } from "../../src/domain/build/blockState";
import { sizeOf } from "../../src/domain/build/box";
import {
  adjustHeight,
  tapAir as applyAirTap,
  tapBlock as applyBlockTap,
  chooseHeighted,
  confirmLiveHeight,
} from "../../src/domain/build/flow/heightFlow";
import type { SelectedFlow } from "../../src/domain/build/flow/selectedFlow";
import {
  chooseStairs,
  fixStairGoal,
} from "../../src/domain/build/flow/stairFlow";
import type {
  BaseHeightFlow,
  BuildFlow,
  HeightStepFlow,
} from "../../src/domain/build/flow/state";
import { chooseTerrain } from "../../src/domain/build/flow/terrainFlow";
import type { HeightRange } from "../../src/domain/build/heightRange";
import type { Selection } from "../../src/domain/build/selection";
import type { HeightStepKind } from "../../src/domain/build/volume/kind";
import type { Cell } from "../../src/domain/shared/cells";
import type { DimensionId } from "../../src/domain/shared/ids";
import { OVERWORLD_RANGE } from "../helpers/buildHeightRange";

export function tapBlock(
  flow: BuildFlow,
  dimensionId: DimensionId,
  cell: Cell,
  material: BlockState,
  range = OVERWORLD_RANGE,
): BuildFlow {
  return applyBlockTap(flow, dimensionId, cell, material, range);
}

export function tapAir(
  flow: BuildFlow,
  end?: Cell,
  range = OVERWORLD_RANGE,
): BuildFlow {
  return applyAirTap(flow, end, range);
}

export function selectedBetween(input: {
  from: Cell;
  to: Cell;
  dimensionId: DimensionId;
  material: BlockState;
  range?: HeightRange;
}): SelectedFlow {
  const { from, to, dimensionId, material, range = OVERWORLD_RANGE } = input;
  const start = tapBlock({ kind: "idle" }, dimensionId, from, material, range);
  const end = tapAir(start, to, range);
  const selected = end.kind === "baseHeight" ? confirmLiveHeight(end) : end;
  if (selected.kind !== "selected") throw new Error("Expected selected box");
  return selected;
}

export function heightAimingOver(
  selected: SelectedFlow,
  range: HeightRange = OVERWORLD_RANGE,
): BaseHeightFlow {
  const aiming = adjustHeight(selected, range);
  if (aiming.kind !== "baseHeight") throw new Error("Expected base height");
  return aiming;
}

export function selectionFlows(
  from: Cell,
  dimensionId: DimensionId,
  material: BlockState,
) {
  const point1 = tapBlock({ kind: "idle" }, dimensionId, from, material);
  const baseHeight = tapAir(point1, { ...from, x: from.x + 1, z: from.z + 1 });
  const selected = confirmEndpointHeight(baseHeight);
  const stairAim = chooseStairs(
    tapAir(point1, { ...from, x: from.x + 1 }),
    "stairs",
  );
  if (stairAim.kind !== "stairAim") throw new Error("Expected stair row");
  const inProgress = [
    point1,
    baseHeight,
    chooseHeightedFlow(selected, "hip"),
    stairAim,
    fixStairGoal(stairAim, {
      row: stairAim.row,
      toward: "north",
      run: 1,
      rise: 1,
    }),
    chooseTerrain(selected, "fillBelow"),
  ];
  return { selected, inProgress };
}

export function chooseHeightedFlow(
  flow: BuildFlow,
  kind: HeightStepKind,
): HeightStepFlow {
  const result = chooseHeighted(flow, kind, OVERWORLD_RANGE);
  if ("refused" in result)
    throw new Error(`Expected height step for ${kind}: ${result.refused}`);
  return result.flow;
}

export function confirmEndpointHeight(flow: BuildFlow): BuildFlow {
  if (flow.kind !== "baseHeight") return flow;
  const original: BaseHeightFlow = {
    ...flow,
    liveHeight: sizeOf(flow.selection.box).y,
  };
  return confirmLiveHeight(original);
}

export function tappedSelection(selection: Selection, from: Cell, to: Cell) {
  const { dimensionId, material } = selection;
  return {
    selection,
    start: { dimensionId, cell: from, material },
    taps: { from, to },
  };
}
