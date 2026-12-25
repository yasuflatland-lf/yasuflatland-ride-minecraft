import { forEachIsolated } from "../shared/isolated";
import type { Logger } from "../shared/ports/logger";
import type { HostedKindPort } from "./ports/hostedKind";

/** Removes items whose tabletop or fixed-spot host is gone, with no drop (ADR 0185). */
export class HostedItemsGuard {
  constructor(
    private readonly kinds: readonly HostedKindPort[],
    private readonly log: Logger,
  ) {}

  check(): void {
    forEachIsolated(
      this.kinds,
      (kind) =>
        forEachIsolated(
          kind.loaded(),
          (id) => this.checkItem(kind, id),
          this.log,
          (id) => `hosted item ${id}`,
        ),
      this.log,
      () => "load hosted items",
    );
  }

  private checkItem(kind: HostedKindPort, id: string): void {
    const host = kind.host(id);
    // Vehicle hosts use their own presence and driving rules (ADR 0200).
    if (host.kind === "ground" || host.kind === "vehicle") return;
    // An unloaded host reads as missing, so only a loaded host area can prove it gone.
    if (kind.isHostAreaLoaded(id) && !kind.hostExists(host.id)) kind.remove(id);
  }
}
