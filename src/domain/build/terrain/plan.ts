import type { EditPlan } from "../edit/change";
import { planFillBelow } from "./fillBelow";
import { planRemoveAbove } from "./removeAbove";
import type { TerrainRequest } from "./request";

export type TerrainPlan = Readonly<{
  steps: EditPlan;
  pendingChunks(): number;
}>;

export function terrainPlan(request: TerrainRequest): TerrainPlan {
  if (request.op === "removeAbove") return planRemoveAbove(request);
  const { area, range, material, isFillable } = request;
  return {
    steps: planFillBelow(area, material, isFillable, range.minY),
    pendingChunks: () => 0,
  };
}
