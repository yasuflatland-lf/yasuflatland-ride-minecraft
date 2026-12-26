import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import type { PlayerId } from "../../domain/shared/ids";
import type { HidePreview } from "./hidePreview";
import type { PressGaps } from "./pressGaps";

export class EndBuildSession {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly hidePreview: Pick<HidePreview, "execute">,
    private readonly pressGaps: Pick<PressGaps, "forget">,
  ) {}

  execute(playerId: PlayerId): void {
    this.pressGaps.forget(playerId);
    this.hidePreview.execute(playerId);
    this.repo.remove(playerId);
  }
}
