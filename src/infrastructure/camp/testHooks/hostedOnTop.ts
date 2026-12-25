import {
  CAMP_TABLE_HOST_TYPE,
  type HostedOnTopActions,
} from "../../../application/camp/hostedKind";
import type { TableId } from "../../../domain/camp/table";
import type { LocalPoint } from "../../../domain/shared/tableTop";
import type { TopHostRegistry } from "../../shared/gear/tableTop/registry";
import { TEST_PLACER } from "../../shared/testHooks/freePayment";
import { testTableTopRequest } from "./tableTopAim";

function placeTestItem(
  hostType: string,
  request: { table: TableId; aim?: LocalPoint },
  registry: TopHostRegistry,
  actions: Pick<HostedOnTopActions, "placeOnTop">,
): void {
  const host = registry.host(hostType, request.table);
  if (host)
    actions.placeOnTop(host.type.surface, {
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
  actions: Pick<HostedOnTopActions, "placeOnTop">,
): void {
  placeTestItem(CAMP_TABLE_HOST_TYPE, request, registry, actions);
}

export function placeTestItemOnTop(
  message: string,
  registry: TopHostRegistry,
  actions: Pick<HostedOnTopActions, "placeOnTop">,
): void {
  const [hostType, ...parts] = message.trim().split(/\s+/);
  const request = testTableTopRequest(parts.join(" "));
  if (!hostType || !request) return;
  placeTestItem(hostType, request, registry, actions);
}
