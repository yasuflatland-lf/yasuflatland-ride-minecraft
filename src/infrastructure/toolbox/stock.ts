import {
  defineStock,
  type ToolboxStock,
  type ToolItemId,
} from "../../domain/toolbox/stock";

interface ToolboxIds {
  vehicles: readonly string[];
  building: readonly string[];
  warpTool: string;
  warpBlock: string;
  equipment: readonly string[];
}

const each = (id: string) => ({
  id: id as ToolItemId,
  supply: "each" as const,
});
const single = (id: string) => ({
  id: id as ToolItemId,
  supply: "single" as const,
});

export function toolboxStock(ids: ToolboxIds): ToolboxStock {
  return defineStock({
    vehicles: ids.vehicles.map(each),
    building: ids.building.map(single),
    warp: [single(ids.warpTool), each(ids.warpBlock)],
    equipment: ids.equipment.map(single),
  });
}
