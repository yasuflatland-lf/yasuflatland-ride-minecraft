import { volume } from "../../domain/build/box";
import { isUsableMaterial } from "../../domain/build/edit/guard";
import { takesPointTap } from "../../domain/build/flow/heightFlow";
import { startOf } from "../../domain/build/flow/state";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import type { BuildBlockWorld } from "./ports/blocks";
import type { BuildFeedback } from "./ports/feedback";

export class SetPoint {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly world: BuildBlockWorld,
    private readonly feedback: BuildFeedback,
  ) {}
  execute(cmd: {
    playerId: PlayerId;
    dimensionId: DimensionId;
    cell: Cell;
  }): void {
    const session = this.repo.getOrCreate(cmd.playerId);
    if (!takesPointTap(session.flow)) return;
    const start = startOf(session.flow);
    const starting = start?.dimensionId !== cmd.dimensionId;
    const material = starting
      ? this.world.stateAt(cmd.dimensionId, cmd.cell)
      : start.material;
    if (!isUsableMaterial(material)) {
      this.feedback.showMessage(cmd.playerId, { message: "materialRefused" });
      return;
    }
    const next = session.tapBlock(
      cmd.dimensionId,
      cmd.cell,
      material,
      this.world.heightRange(cmd.dimensionId),
    );
    if (next.kind === "baseHeight") {
      this.feedback.showMessage(cmd.playerId, { message: "heightAim" });
      return;
    }
    this.feedback.showMessage(
      cmd.playerId,
      next.kind === "selected"
        ? { message: "endSet", count: volume(next.selection.box) }
        : { message: "pointSet" },
    );
  }
}
