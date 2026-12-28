import { dominantHorizontalAxis } from "../../domain/build/axis";
import { isShapeEntryOffered } from "../../domain/build/flow/menu";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import type { PlayerId } from "../../domain/shared/ids";
import type { ChooseHeighted } from "./chooseHeighted";
import type { AimReader } from "./ports/aim";
import type { BuildFeedback } from "./ports/feedback";

export class ChooseSideCylinder {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly feedback: BuildFeedback,
    private readonly aim: Pick<AimReader, "aim">,
    private readonly chooseHeighted: Pick<ChooseHeighted, "execute">,
  ) {}

  execute({ playerId }: { playerId: PlayerId }): void {
    const session = this.repo.get(playerId);
    if (
      !session ||
      !isShapeEntryOffered(session.flow, "sideCylinder", session.runningEdit)
    ) {
      this.feedback.showMessage(playerId, { message: "noSelection" });
      return;
    }
    const direction = this.aim.aim(playerId)?.ray.direction;
    const axis = direction ? dominantHorizontalAxis(direction) : "x";
    this.chooseHeighted.execute({
      playerId,
      kind: axis === "x" ? "sideCylinderX" : "sideCylinderZ",
    });
  }
}
