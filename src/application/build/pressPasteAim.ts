import type { BlockTap } from "../../domain/build/blockTap";
import { isDeliberate } from "../../domain/build/flow/tapConfirm";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import type { PasteAt } from "./pasteAt";
import type { FacingReader } from "./ports/facing";
import type { BuildFeedback } from "./ports/feedback";
import type { ResolvePasteTarget } from "./resolvePasteTarget";

type PastePress = { playerId: PlayerId; quietTicks: number; tick: number };

export class PressPasteAim {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly paste: PasteAt,
    private readonly feedback: BuildFeedback,
    private readonly resolveTarget: ResolvePasteTarget,
    private readonly facing: FacingReader,
  ) {}

  tap(cmd: PastePress & { tap: BlockTap }): "pasted" | "refused" | "ignored" {
    const { playerId, tap, quietTicks } = cmd;
    const session = this.repo.get(playerId);
    if (session?.flow.kind !== "pasteAim" || !session.clipboard)
      return "ignored";
    const facing = session.flow.spot?.facing ?? this.facing.facingOf(playerId);
    if (session.tapPaste(tap, quietTicks, facing) !== "confirm")
      return "ignored";
    return this.commit({ ...cmd, dimensionId: tap.dimensionId });
  }

  execute(
    cmd: PastePress & {
      dimensionId: DimensionId;
      sneaking: boolean;
      intent?: "wand" | "place";
    },
  ): "aiming" | "pasted" | "refused" | "menu" | "ignored" {
    const session = this.repo.get(cmd.playerId);
    const placing = cmd.intent === "place";
    if (session?.flow.kind !== "pasteAim") {
      if (placing && session?.resumePasteAim()) {
        this.feedback.showMessage(cmd.playerId, {
          message: "pasteTapPosition",
        });
        return "aiming";
      }
      if (placing)
        this.feedback.showMessage(cmd.playerId, { message: "pasteInactive" });
      return "ignored";
    }
    if (!session.clipboard) {
      this.feedback.showMessage(cmd.playerId, {
        message: placing ? "pasteInactive" : "noClipboard",
      });
      return "ignored";
    }
    if (!placing && !cmd.sneaking) return "menu";
    if (!isDeliberate(cmd.quietTicks)) return "ignored";
    return this.commit(cmd);
  }

  hasTarget(playerId: PlayerId, tick: number): boolean {
    const dimensionId = this.spotDimension(playerId);
    return (
      dimensionId !== undefined &&
      this.resolveTarget.execute({ playerId, dimensionId, tick }).kind ===
        "target"
    );
  }

  confirm(cmd: {
    playerId: PlayerId;
    tick: number;
  }): "pasted" | "refused" | "ignored" {
    const dimensionId = this.spotDimension(cmd.playerId);
    if (dimensionId === undefined) {
      this.feedback.showMessage(cmd.playerId, { message: "pasteTapPosition" });
      return "ignored";
    }
    return this.commit({ ...cmd, dimensionId });
  }

  private spotDimension(playerId: PlayerId): DimensionId | undefined {
    const session = this.repo.get(playerId);
    if (session?.flow.kind === "pasteAim" && session.clipboard)
      return session.flow.spot?.dimensionId;
    return undefined;
  }

  private commit(cmd: {
    playerId: PlayerId;
    tick: number;
    dimensionId: DimensionId;
  }): "pasted" | "refused" | "ignored" {
    const { playerId, dimensionId, tick } = cmd;
    // Re-probe before committing in case the ground changed since the preview.
    const result = this.resolveTarget.execute({
      playerId,
      dimensionId,
      tick,
      fresh: true,
    });
    if (result.kind === "noTarget") {
      this.feedback.showMessage(playerId, { message: "pasteTapPosition" });
      return "ignored";
    }
    if (result.kind === "noGround") {
      this.feedback.showMessage(playerId, { message: "noGround" });
      return "refused";
    }
    return this.paste.execute({ playerId, dimensionId, target: result.target });
  }
}
