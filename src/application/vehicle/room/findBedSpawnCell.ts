import type { Cell } from "../../../domain/shared/cells";
import type { VehicleId } from "../../../domain/shared/ids";
import { CAMPER_ROOM } from "../../../domain/vehicle/kinds/index";
import type { VehicleRepository } from "../../../domain/vehicle/vehicleRepository";

interface FindBedSpawnCellCommand {
  vehicleId: VehicleId;
  cell: Cell;
}

export class FindBedSpawnCell {
  constructor(private readonly repo: VehicleRepository) {}

  execute(cmd: FindBedSpawnCellCommand): Cell | undefined {
    return this.repo
      .get(cmd.vehicleId)
      ?.capability(CAMPER_ROOM)
      ?.fixtures.bedSpawnCell(cmd.cell);
  }
}
