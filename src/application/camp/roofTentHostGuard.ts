import { hostVerdict } from "../../domain/camp/roofTent/hostRule";
import { attempt, forEachIsolated } from "../shared/isolated";
import type { Logger } from "../shared/ports/logger";
import type { VehicleHostLookup } from "../shared/ports/vehicleHost";
import type { OccupantEjector, RoofTentWorld } from "./ports/roofTent";

export class RoofTentHostGuard {
  constructor(
    private readonly world: RoofTentWorld,
    private readonly vehicleHost: VehicleHostLookup,
    private readonly ejector: OccupantEjector,
    private readonly log: Logger,
  ) {}

  check(): void {
    attempt(
      () =>
        forEachIsolated(
          this.world.loaded(),
          (id) => {
            const host = this.world.hostOf(id);
            if (host.kind !== "vehicle") return;
            const state = this.vehicleHost(host.id);
            const verdict = hostVerdict({
              presence: state.status,
              driverPresent: state.status === "present" && state.driverPresent,
              moving: state.status === "present" && state.moving,
            });
            if (verdict !== "remove") return;
            this.ejector.eject(id);
            const itemReturn = this.world.itemReturnOf(
              id,
              this.world.ownerOf(id),
            );
            this.world.remove(id);
            if (itemReturn !== undefined) this.world.returnItem(itemReturn);
          },
          this.log,
          (id) => `roof tent ${id}`,
        ),
      this.log,
      "load roof tents",
    );
  }
}
