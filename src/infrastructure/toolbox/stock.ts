import {
  defineStock,
  type StockItem,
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

function each(id: string): StockItem {
  return { id: id as ToolItemId, supply: "each" };
}

function single(id: string): StockItem {
  return { id: id as ToolItemId, supply: "single" };
}

export function toolboxStock(ids: ToolboxIds): ToolboxStock {
  return defineStock({
    vehicles: ids.vehicles.map(each),
    building: ids.building.map(single),
    warp: [single(ids.warpTool), each(ids.warpBlock)],
    equipment: ids.equipment.map(single),
  });
}
