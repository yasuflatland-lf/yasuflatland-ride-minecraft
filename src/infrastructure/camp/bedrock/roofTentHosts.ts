import type { HostLookup } from "../../../application/shared/ports/hostLookup";

/** Supplements the shared lookup with positive lifecycle evidence (ADR 0125). */
export class RoofTentHosts {
  private readonly removedIds = new Set<string>();
  constructor(private readonly source: HostLookup) {}

  readonly lookup: HostLookup = (id) => {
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
