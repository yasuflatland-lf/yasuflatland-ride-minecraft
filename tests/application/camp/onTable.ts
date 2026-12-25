import { CAMP_TABLE_HOST_TYPE } from "../../../src/application/camp/hostedKind";
import type { PlaceItemOnTop } from "../../../src/application/camp/placeItemOnTop";
import type { TopRequest } from "../../../src/application/shared/placeOnTop";
import { CAMP_TABLE_TOP } from "../../../src/domain/camp/spec";
import type { TableId } from "../../../src/domain/camp/table";

export function placeOnCampTable(
  onTop: PlaceItemOnTop,
  cmd: Omit<TopRequest, "hostType" | "host"> & { table: TableId },
) {
  return onTop.execute(CAMP_TABLE_TOP, {
    ...cmd,
    hostType: CAMP_TABLE_HOST_TYPE,
    host: cmd.table,
  });
}
