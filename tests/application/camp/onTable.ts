import {
  CAMP_TABLE_HOST_TYPE,
  type HostedOnTopActions,
} from "../../../src/application/camp/hostedKind";
import type { TopRequest } from "../../../src/application/shared/placeOnTop";
import { CAMP_TABLE_TOP } from "../../../src/domain/camp/spec";
import type { TableId } from "../../../src/domain/camp/table";

export function placeOnCampTable(
  actions: Pick<HostedOnTopActions, "placeOnTop">,
  cmd: Omit<TopRequest, "hostType" | "host"> & { table: TableId },
) {
  return actions.placeOnTop(CAMP_TABLE_TOP, {
    ...cmd,
    hostType: CAMP_TABLE_HOST_TYPE,
    host: cmd.table,
  });
}
