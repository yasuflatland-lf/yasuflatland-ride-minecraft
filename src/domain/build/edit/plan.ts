// Lazy edit plans, so a 100,000-cell edit is never held in memory at once.
// The edit job rechecks protection when applying each write.
import { AIR, type BlockState } from "../blockState";
import type { HeightRange } from "../heightRange";
import { oppositeFacing } from "../rotation/facing";
import { cellsOfShape, type Shape, type ShapeStyle } from "../shape/shape";
import { stairDescending, stairFlatTop, stairMaterialOf } from "../stair";
import { type StairRole, stairCells } from "../stairs/roles";
import type { Staircase } from "../stairs/staircase";
import { placementOf } from "../volume/geometry";
import type { FillStyle } from "../volume/kind";
import type { HeightedSpec } from "../volume/types";
import type { PlannedChange } from "./change";
import type { Pattern } from "./pattern";

export function* planShape(
  shape: Shape,
  style: ShapeStyle,
  pattern: Pattern,
): Iterable<PlannedChange> {
  for (const cell of cellsOfShape(shape, style))
    yield { cell, after: pattern.stateAt(cell) };
}

export function* planHeighted(
  spec: HeightedSpec,
  fill: FillStyle,
  pattern: Pattern,
): Iterable<PlannedChange> {
  for (const cell of placementOf(spec.kind).cells(spec, fill))
    yield { cell, after: pattern.stateAt(cell) };
}

export function* planStairs(
  s: Staircase,
  roles: ReadonlySet<StairRole>,
  material: BlockState,
  range: HeightRange,
): Iterable<PlannedChange> {
  const stair = stairMaterialOf(material);
  const lowerEnd = s.rise > 0 ? oppositeFacing(s.toward) : s.toward;
  const noseState = stair ? stairDescending(stair, lowerEnd) : material;
  const flatState = stair ? stairFlatTop(stair) : material;
  for (const { cell, role, nose } of stairCells(s, roles, range)) {
    const after =
      role === "step" || role === "below"
        ? nose
          ? noseState
          : flatState
        : AIR;
    yield { cell, after };
  }
}
