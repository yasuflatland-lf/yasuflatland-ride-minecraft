import {
  frontOf,
  isBorrowed,
  isReading,
  liftOf,
} from "../../domain/build/clipboard/clipboard";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import type { PlayerId } from "../../domain/shared/ids";
import type { BuildFeedback } from "./ports/feedback";
import type { PlacerMemory } from "./ports/placerMemory";

export class RotatePasteAim {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly memory: PlacerMemory,
    private readonly feedback: BuildFeedback,
  ) {}

  execute(cmd: { playerId: PlayerId }): "rotated" | "ignored" {
    const session = this.repo.get(cmd.playerId);
    if (session?.flow.kind !== "pasteAim" || !session.clipboard) {
      this.feedback.showMessage(cmd.playerId, { message: "pasteInactive" });
      return "ignored";
    }
    if (isReading(session.clipboard)) {
      this.feedback.showMessage(cmd.playerId, { message: "structureReading" });
      return "ignored";
    }
    session.rotatePaste();
    const clipboard = session.clipboard;
    if (isBorrowed(clipboard))
      this.memory.remember(clipboard.contents.handle, {
        front: frontOf(clipboard),
        lift: liftOf(clipboard),
      });
    return "rotated";
  }
}
