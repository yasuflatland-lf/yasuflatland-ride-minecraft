import { blockTapOf } from "../../src/domain/build/blockTap";
import { sizeOf } from "../../src/domain/build/box";
import type { Clipboard } from "../../src/domain/build/clipboard/clipboard";
import type { BuildFlow, BuildStart } from "../../src/domain/build/flow/state";
import type { Taps } from "../../src/domain/build/flow/taps";
import type { HeightRange } from "../../src/domain/build/heightRange";
import type { Selection } from "../../src/domain/build/selection";
import type { BuildSession } from "../../src/domain/build/session";
import type { StairOp } from "../../src/domain/build/stairs/contents";
import type { TerrainOp } from "../../src/domain/build/terrain/area";
import type { HeightStepKind } from "../../src/domain/build/volume/kind";
import type { Cell } from "../../src/domain/shared/cells";
import { layerRay } from "../../src/infrastructure/build/testHooks/layerRay";
import { OVERWORLD_RANGE } from "../helpers/buildHeightRange";

type Corners = Omit<BuildStart, "cell"> & Taps & { range?: HeightRange };

function requireFlow<K extends BuildFlow["kind"]>(
  session: BuildSession,
  kind: K,
) {
  const flow = session.flow;
  if (flow.kind !== kind) throw new Error(`Expected ${kind}, got ${flow.kind}`);
  return flow as Extract<BuildFlow, { kind: K }>;
}

export function startAt(
  session: BuildSession,
  { dimensionId, cell, material }: BuildStart,
) {
  session.tapBlock(dimensionId, cell, material, OVERWORLD_RANGE);
  return requireFlow(session, "point1");
}

function tapCorners(
  session: BuildSession,
  { dimensionId, from, to, material, range = OVERWORLD_RANGE }: Corners,
) {
  startAt(session, { dimensionId, cell: from, material });
  session.tapBlock(dimensionId, to, material, range);
}

export function selectBetween(session: BuildSession, corners: Corners) {
  tapCorners(session, corners);
  if (session.flow.kind === "baseHeight")
    session.confirmTappedSpan(corners.range ?? OVERWORLD_RANGE);
  return requireFlow(session, "selected");
}

export function aimLiveHeight(
  session: BuildSession,
  corners: Corners & { height: number },
) {
  const { range = OVERWORLD_RANGE, height } = corners;
  tapCorners(session, corners);
  if (session.flow.kind === "selected") session.adjustHeight(range);
  const { baseBox, selection } = requireFlow(session, "baseHeight");
  const size = sizeOf(baseBox);
  // Live aiming anchors the ray at the original top layer. Pitch 45 degrees
  // and move the origin one block away from the center per layer of change.
  const rise = height - sizeOf(selection.box).y;
  session.aimHeight(
    {
      origin: {
        x: baseBox.min.x + size.x / 2 - Math.abs(rise),
        y: selection.box.max.y + 0.5,
        z: baseBox.min.z + size.z / 2,
      },
      direction: {
        x: rise === 0 ? 1 : Math.SQRT1_2,
        y: Math.sign(rise) * Math.SQRT1_2,
        z: 0,
      },
    },
    range,
  );
  const flow = requireFlow(session, "baseHeight");
  if (flow.liveHeight !== height)
    throw new Error(`Expected height ${height}, got ${flow.liveHeight}`);
  return flow;
}

export function enterHeightStep(
  session: BuildSession,
  kind: HeightStepKind,
  {
    range = OVERWORLD_RANGE,
    height,
  }: { range?: HeightRange; height?: number } = {},
) {
  requireFlow(session, "selected");
  session.chooseHeighted(kind, range);
  const flow = requireFlow(session, "heightStep");
  if (!flow.heightLocked && height !== undefined)
    session.aimHeight(layerRay(flow.base, height), range);
  return requireFlow(session, "heightStep");
}

export function enterTerrainConfirm(session: BuildSession, op: TerrainOp) {
  requireFlow(session, "selected");
  session.chooseTerrain(op, () => OVERWORLD_RANGE);
  return requireFlow(session, "terrainConfirm");
}

export function enterStairContents(
  session: BuildSession,
  op: StairOp,
  goal: Cell,
) {
  requireFlow(session, "selected");
  session.chooseStairs(op);
  const { start } = requireFlow(session, "stairAim");
  session.tapStairGoal(blockTapOf(start.dimensionId, goal), 20);
  session.confirmStairGoal(20);
  return requireFlow(session, "stairContents");
}

export function holdClipboard(
  session: BuildSession,
  selection: Selection,
  clipboard: Clipboard,
) {
  session.completeCopy(selection, clipboard);
  return requireFlow(session, "pasteAim");
}

export function aimSelectedHeight(
  session: BuildSession,
  height: number,
  range = OVERWORLD_RANGE,
) {
  requireFlow(session, "selected");
  session.adjustHeight(range);
  const { baseBox, selection } = requireFlow(session, "baseHeight");
  const size = sizeOf(baseBox);
  const rise = height - sizeOf(selection.box).y;
  session.aimHeight(
    {
      origin: {
        x: baseBox.min.x + size.x / 2 - Math.abs(rise),
        y: selection.box.max.y + 0.5,
        z: baseBox.min.z + size.z / 2,
      },
      direction: {
        x: rise === 0 ? 1 : Math.SQRT1_2,
        y: Math.sign(rise) * Math.SQRT1_2,
        z: 0,
      },
    },
    range,
  );
  const flow = requireFlow(session, "baseHeight");
  if (flow.liveHeight !== height)
    throw new Error(`Expected height ${height}, got ${flow.liveHeight}`);
  return flow;
}

export function confirmStairContents(session: BuildSession, goal: Cell) {
  const { start } = requireFlow(session, "stairAim");
  session.tapStairGoal(blockTapOf(start.dimensionId, goal), 20);
  session.confirmStairGoal(20);
  return requireFlow(session, "stairContents");
}
