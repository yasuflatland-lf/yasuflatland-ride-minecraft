import { decideWrite } from "../../domain/build/edit/decideWrite";
import { SPAWN_GLASS } from "../../domain/build/spawnGlass";
import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import type { BuildBlockWorld } from "./ports/blocks";
import type { BuildFeedback } from "./ports/feedback";

export class SpawnGlass {
  constructor(
    private readonly blocks: Pick<
      BuildBlockWorld,
      "stateAt" | "setState" | "mayEdit"
    >,
    private readonly feedback: Pick<BuildFeedback, "showMessage">,
  ) {}

  execute({
    playerId,
    dimensionId,
    cell,
  }: {
    playerId: PlayerId;
    dimensionId: DimensionId;
    cell: Cell;
  }): "placed" | "unchanged" | "refused" {
    const before = this.blocks.stateAt(dimensionId, cell);
    const decision = decideWrite(
      before,
      { cell, after: SPAWN_GLASS },
      "irreversible",
      () => this.blocks.mayEdit(dimensionId, cell),
    );
    if (decision === "unchanged") return "unchanged";
    if (
      decision === "write" &&
      this.blocks.setState(dimensionId, cell, SPAWN_GLASS)
    )
      return "placed";
    this.feedback.showMessage(playerId, { message: "spawnGlassRefused" });
    return "refused";
  }
}
