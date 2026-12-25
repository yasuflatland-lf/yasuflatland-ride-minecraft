import type { Cell } from "../../../../domain/shared/cells";
import type { DimensionId, VehicleId } from "../../../../domain/shared/ids";
import { registerLaidBlockGuard } from "../../../shared/laid/laidBlockGuard";

export function registerDockGuard(
  dockBlockOwner: (
    dimensionId: DimensionId,
    cell: Cell,
    typeId: string,
  ) => VehicleId | undefined,
): void {
  registerLaidBlockGuard(dockBlockOwner);
}
