import { AIR } from "../blockState";
import type { CellBox } from "../box";
import type { PlanStep } from "../edit/change";
import { uniformPattern } from "../edit/pattern";
import { cellsOfShape, shapeOf } from "../shape/shape";

export function* planRemoveAbove(box: CellBox | undefined): Iterable<PlanStep> {
  if (!box) return;
  const shape = shapeOf(box.min, box.max);
  const pattern = uniformPattern(AIR);
  for (const cell of cellsOfShape(shape, "fill"))
    yield { cell, after: pattern.stateAt(cell) };
}
