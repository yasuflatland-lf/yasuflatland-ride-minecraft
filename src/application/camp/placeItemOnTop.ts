import type { TopSurface } from "../../domain/shared/tableTop";
import {
  placeOnTop,
  type TopHostWorld,
  type TopOutcome,
  type TopRequest,
} from "../shared/placeOnTop";
import type { HostedItemKind } from "../shared/ports/hostedItem";

export class PlaceItemOnTop {
  constructor(
    private readonly topWorld: TopHostWorld,
    private readonly onTop: HostedItemKind,
  ) {}

  execute(surface: TopSurface, cmd: TopRequest): TopOutcome {
    return placeOnTop(this.topWorld, surface, this.onTop, cmd);
  }
}
