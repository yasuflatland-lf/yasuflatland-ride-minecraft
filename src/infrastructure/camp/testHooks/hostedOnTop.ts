import { CAMP_TABLE_HOST_TYPE } from "../../../application/camp/hostedKind";
import type { PlaceItemOnTop } from "../../../application/camp/placeItemOnTop";
import type { TableId } from "../../../domain/camp/table";
import type { LocalPoint } from "../../../domain/shared/tableTop";
import type { TopHostRegistry } from "../../shared/gear/tableTop/registry";
import { TEST_PLACER } from "../../shared/testHooks/freePayment";
import { testTableTopRequest } from "./tableTopAim";

function placeTestItem(
  hostType: string,
  request: { table: TableId; aim?: LocalPoint },
  registry: TopHostRegistry,
  onTop: PlaceItemOnTop,
): void {
  const host = registry.host(hostType, request.table);
  if (host)
    onTop.execute(host.type.surface, {
      hostType,
      host: request.table,
      aim: request.aim,
      player: TEST_PLACER,
      slot: 0,
    });
}

export function placeTestItemOnTable(
  request: { table: TableId; aim?: LocalPoint },
  registry: TopHostRegistry,
  onTop: PlaceItemOnTop,
): void {
  placeTestItem(CAMP_TABLE_HOST_TYPE, request, registry, onTop);
}

export function placeTestItemOnTop(
  message: string,
  registry: TopHostRegistry,
  onTop: PlaceItemOnTop,
): void {
  const [hostType, ...parts] = message.trim().split(/\s+/);
  const request = testTableTopRequest(parts.join(" "));
  if (!hostType || !request) return;
  placeTestItem(hostType, request, registry, onTop);
}
