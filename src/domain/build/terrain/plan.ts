import type { PlanStep } from "../edit/change";
import { terrainEditBox } from "./area";
import { planFillBelow } from "./fillBelow";
import { planRemoveAbove } from "./removeAbove";
import type { TerrainRequest } from "./request";

export function terrainPlan(request: TerrainRequest): Iterable<PlanStep> {
  const { op, area, range, material, isFillable } = request;
  return op === "fillBelow"
    ? planFillBelow(area, material, isFillable, range.minY)
    : planRemoveAbove(terrainEditBox(op, area, range));
}
