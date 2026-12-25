import { volume } from "../../domain/build/box";
import { clipboardOf } from "../../domain/build/clipboard/clipboard";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import { BUILD_SPEC } from "../../domain/build/spec";
import type { BoxAction, BoxActionCommand } from "./boxAction";
import type { BuildFeedback } from "./ports/feedback";
import type { BuildStructureStore } from "./ports/structures";

export class CopyBox implements BoxAction {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly structures: BuildStructureStore,
    private readonly feedback: BuildFeedback,
  ) {}

  execute(cmd: BoxActionCommand): boolean {
    const { playerId, selection } = cmd;
    const session = this.repo.getOrCreate(playerId);
    if (session.isEditing) {
      this.feedback.showMessage(playerId, { message: "busy" });
      return false;
    }
    const { dimensionId, box } = selection;
    const count = volume(box);
    if (count > BUILD_SPEC.maxCopyVolume) {
      this.feedback.showMessage(playerId, { message: "tooLarge", count });
      return false;
    }
    const handle = this.structures.capture(dimensionId, box, playerId, "copy");
    if (handle === "tooLarge" || handle === "unreadable") {
      if (handle === "tooLarge")
        this.feedback.showMessage(playerId, { message: "tooLarge", count });
      else this.feedback.showMessage(playerId, { message: "copyUnreadable" });
      return false;
    }
    const clipboard = clipboardOf({
      selection,
      facing: cmd.facing,
      point1: cmd.point1,
      handle,
    });
    this.repo.update(session, (current) => {
      current.completeCopy(selection, clipboard);
    });
    this.feedback.showMessage(playerId, {
      message: "copied",
      count: clipboard.blockCount,
    });
    return true;
  }
}
