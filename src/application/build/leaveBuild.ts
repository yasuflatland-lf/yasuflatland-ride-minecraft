import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import type { PlayerId } from "../../domain/shared/ids";
import type { HidePreview } from "./hidePreview";

export class LeaveBuild {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly hidePreview: Pick<HidePreview, "execute">,
  ) {}

  execute(playerId: PlayerId): void {
    this.hidePreview.execute(playerId);
    this.repo.update(this.repo.get(playerId), (session) =>
      session.leaveBuildMode(),
    );
  }
}
