import type { PlayerId } from "../../domain/shared/ids";
import type { EditJobs } from "./editJobs";
import type { BuildFeedback } from "./ports/feedback";

export class StopTerrain {
  constructor(
    private readonly jobs: EditJobs,
    private readonly feedback: BuildFeedback,
  ) {}

  execute({
    playerId,
    reason,
  }: {
    playerId: PlayerId;
    reason: "menu" | "dimension";
  }): void {
    const count = this.jobs.stopTerrain(playerId);
    if (count === undefined) return;
    if (reason === "menu")
      this.feedback.showMessage(playerId, { message: "editDoneCount", count });
    else
      this.feedback.showNotice(playerId, {
        notice: "terrainDimensionEnd",
        count,
      });
  }
}
