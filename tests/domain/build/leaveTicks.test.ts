import { expect, it } from "vitest";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { beginPasteAim } from "../../../src/domain/build/flow/paste";
import {
  type BuildFlow,
  leaveTicksOf,
} from "../../../src/domain/build/flow/state";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { selectionFlows } from "../../support/buildSelection";

const { selected, inProgress } = selectionFlows(
  cellOf({ x: 0, y: 64, z: 0 }),
  asDimensionId("minecraft:overworld"),
  blockStateOf("minecraft:stone"),
);
const flows: BuildFlow[] = [
  { kind: "idle" },
  ...inProgress,
  selected,
  beginPasteAim(),
];
const expected = {
  idle: BUILD_SPEC.modeLeaveTicks,
  point1: BUILD_SPEC.modeLeaveTicks,
  baseHeight: BUILD_SPEC.selectionLeaveTicks,
  selected: BUILD_SPEC.selectionLeaveTicks,
  heightStep: BUILD_SPEC.selectionLeaveTicks,
  terrainConfirm: BUILD_SPEC.selectionLeaveTicks,
  stairAim: BUILD_SPEC.selectionLeaveTicks,
  stairContents: BUILD_SPEC.selectionLeaveTicks,
  pasteAim: BUILD_SPEC.selectionLeaveTicks,
} satisfies Record<BuildFlow["kind"], number>;

it.each(Object.entries(expected))(
  "uses the leave delay for %s",
  (kind, ticks) => {
    const flow = flows.find((flow) => flow.kind === kind);
    if (!flow) throw new Error(`Missing fixture for ${kind}`);
    expect(leaveTicksOf(flow)).toBe(ticks);
  },
);
