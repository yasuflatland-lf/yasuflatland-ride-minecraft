import type { VehicleHostLookup } from "../../../application/shared/ports/vehicleHost";

/** Supplements the shared lookup with positive lifecycle evidence (ADR 0125). */
export class RoofTentHosts {
  private readonly removedIds = new Set<string>();
  constructor(private readonly source: VehicleHostLookup) {}

  readonly lookup: VehicleHostLookup = (id) => {
    if (this.removedIds.has(id)) return { status: "removed" };
    return this.source(id);
  };
  removed(id: string): void {
    this.removedIds.add(id);
  }
  found(id: string): void {
    this.removedIds.delete(id);
  }
}
