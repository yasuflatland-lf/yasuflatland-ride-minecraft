import { type Cell, cellCenter, sameCell } from "../../shared/cells";
import type { DimensionId } from "../../shared/ids";
import type { Vec3 } from "../../shared/vec";
import { type CellBox, cellBox, edgePoints } from "../box";
import type { PasteTarget } from "../clipboard/clipboard";
import type { PastePlacement } from "../clipboard/placement";
import { cornerMarkerEdges, type MarkerEdge } from "../cornerMarker";
import { liveHeightBox } from "../flow/heightFlow";
import { type BuildFlow, dimensionOf } from "../flow/state";
import type { Facing } from "../rotation/facing";
import { BUILD_SPEC } from "../spec";
import { staircaseToward } from "../stairs/staircase";
import { endMarkerCell } from "../tapTarget";
import { volumeOf } from "../volume/geometry";
import { evenlyThinnedPoints, line } from "../wireframe";
import { pasteOutline } from "./pasteOutline";
import { stairPreviewPoints } from "./stairPreview";

export interface PreviewSet {
  startMarker: MarkerEdge[];
  tapMarker: MarkerEdge[];
  endMarker: MarkerEdge[];
  sharedMarker: MarkerEdge[];
  shape: Vec3[];
  roof: Vec3[];
  stairs: Vec3[];
  paste: Vec3[];
  pasteVertical: Vec3[];
  pasteFront: Vec3[];
}

export interface PreviewAim {
  blink: boolean;
  playerDimension?: DimensionId;
  end?: Cell;
  height?: number;
  ghosts?: boolean;
  pasteTarget?: Readonly<
    Pick<PasteTarget, "box" | "corner" | "front"> & {
      placement: PastePlacement["kind"];
    }
  >;
}

/**
 * Block centers along the box edges, plus extra points between neighbours
 * on the horizontal edges only, so the outline reads as a line from the side
 * without spending extra particles on the vertical edges.
 */
export function boxOutline(box: CellBox): Vec3[] {
  const budget = BUILD_SPEC.outlineMaxPoints;
  const points = withHorizontalMidpoints(box, edgePoints(box, budget));
  if (points.length <= budget) return points;
  // Thin the cells so the midpoints they bring still fit the budget.
  const cells = edgePoints(box, budget);
  const share = budget / points.length;
  return withHorizontalMidpoints(
    box,
    edgePoints(box, Math.floor(cells.length * share)),
  ).slice(0, budget);
}

function withHorizontalMidpoints(box: CellBox, cells: Cell[]): Vec3[] {
  const { min, max } = box;
  const onEnds = (value: number, lo: number, hi: number) =>
    value === lo || value === hi;
  const steps = BUILD_SPEC.outlineHorizontalSteps;
  const points: Vec3[] = [];
  for (const p of cells) {
    points.push(cellCenter(p, 0.5));
    const alongX =
      onEnds(p.y, min.y, max.y) && onEnds(p.z, min.z, max.z) && p.x < max.x;
    const alongZ =
      onEnds(p.x, min.x, max.x) && onEnds(p.y, min.y, max.y) && p.z < max.z;
    for (let k = 1; k < steps; k++) {
      const offset = 0.5 + k / steps;
      if (alongX) points.push({ x: p.x + offset, y: p.y + 0.5, z: p.z + 0.5 });
      if (alongZ) points.push({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + offset });
    }
  }
  return points;
}

export function endpointMarkers(
  start: Cell,
  end: Cell | undefined,
  blink: boolean,
): Pick<PreviewSet, "startMarker" | "endMarker" | "sharedMarker"> {
  if (end && sameCell(start, end))
    return {
      startMarker: [],
      endMarker: [],
      sharedMarker: cornerMarkerEdges(start),
    };
  return {
    startMarker: end || blink ? cornerMarkerEdges(start) : [],
    endMarker: end ? cornerMarkerEdges(end) : [],
    sharedMarker: [],
  };
}

function frontEdge(
  { min, max }: CellBox,
  front: Facing,
  feetY: number,
): Vec3[] {
  const y = feetY + BUILD_SPEC.frontLineHeight;
  const offset = BUILD_SPEC.frontLineOutset;
  const from = { x: min.x + 0.5, y, z: min.z + 0.5 };
  const to = { x: max.x + 0.5, y, z: max.z + 0.5 };
  if (front === "east" || front === "west") {
    from.x = to.x = front === "east" ? max.x + 1 + offset : min.x - offset;
  } else {
    from.z = to.z = front === "south" ? max.z + 1 + offset : min.z - offset;
  }
  return evenlyThinnedPoints(
    [line(from, to)],
    BUILD_SPEC.denseOutlinePerBlock,
    BUILD_SPEC.outlineMaxPoints,
  );
}

export function previewModel(
  flow: BuildFlow,
  aim: PreviewAim,
): { dimensionId: DimensionId | undefined; set: PreviewSet } {
  const set: PreviewSet = {
    startMarker: [],
    tapMarker: [],
    endMarker: [],
    sharedMarker: [],
    shape: [],
    roof: [],
    stairs: [],
    paste: [],
    pasteVertical: [],
    pasteFront: [],
  };
  const end = endMarkerCell(flow, aim.end);
  switch (flow.kind) {
    case "idle":
      break;
    case "point1":
      Object.assign(set, endpointMarkers(flow.start.cell, end, aim.blink));
      if (end) set.shape = boxOutline(cellBox(flow.start.cell, end));
      break;
    case "baseHeight":
      set.shape = boxOutline(liveHeightBox(flow));
      Object.assign(set, endpointMarkers(flow.taps.from, end, false));
      break;
    case "selected":
    case "terrainConfirm":
      set.shape = boxOutline(flow.selection.box);
      Object.assign(set, endpointMarkers(flow.taps.from, end, false));
      break;
    case "heightStep": {
      const height = flow.heightLocked
        ? flow.liveHeight
        : (aim.height ?? flow.liveHeight);
      const wireframe = volumeOf(flow.heightedKind).wireframe(
        {
          base: flow.base,
          kind: flow.heightedKind,
          height,
          roofStyle: flow.roofStyle,
        },
        BUILD_SPEC.outlineMaxPoints,
      );
      set.roof = wireframe;
      break;
    }
    case "stairAim": {
      if (!flow.goalTap) {
        Object.assign(
          set,
          endpointMarkers(flow.taps.from, flow.taps.to, false),
        );
        break;
      }
      const staircase = staircaseToward(flow.row, flow.goalTap.cell);
      if (staircase)
        set.stairs = stairPreviewPoints(staircase, BUILD_SPEC.outlineMaxPoints);
      break;
    }
    case "stairContents":
      set.stairs = stairPreviewPoints(
        flow.staircase,
        BUILD_SPEC.outlineMaxPoints,
      );
      break;
    case "pasteAim":
      if (aim.pasteTarget) {
        const { box, corner, front, placement } = aim.pasteTarget;
        if (corner) set.startMarker = cornerMarkerEdges(corner);
        if (placement === "corner" && flow.spot)
          set.tapMarker = cornerMarkerEdges(flow.spot.cell);
        if (front && flow.spot)
          set.pasteFront = frontEdge(box, front, flow.spot.cell.y);
        if (aim.ghosts) break;
        const { horizontal, vertical } = pasteOutline(
          box,
          BUILD_SPEC.outlineMaxPoints - set.pasteFront.length,
        );
        set.paste = horizontal;
        set.pasteVertical = vertical;
      }
      break;
  }
  return { dimensionId: dimensionOf(flow) ?? aim.playerDimension, set };
}
