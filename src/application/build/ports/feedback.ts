import type { BlockState } from "../../../domain/build/blockState";
import type { Size } from "../../../domain/build/box";
import type { PreviewSet } from "../../../domain/build/preview/preview";
import type { Facing4 } from "../../../domain/shared/facing";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";

export type PlainMessage =
  | "pasteInactive"
  | "structureReading"
  | "structureNotFound"
  | "pasteTapPosition"
  | "placeTapPosition"
  | "cutRestored"
  | "cutIncomplete"
  | "removing"
  | "pointSet"
  | "heightAim"
  | "stairTapGoal"
  | "noStairGoal"
  | "materialRefused"
  | "fillMaterialRefused"
  | "endCleared"
  | "startCleared"
  | "selectionCleared"
  | "noSelection"
  | "roofAboveWorld"
  | "busy"
  | "busyTerrain"
  | "noClipboard"
  | "noGround"
  | "spawnGlassRefused"
  | "nothingToUndo"
  | "pasteFailed"
  | "pasteIncomplete"
  | "pasteBlocked"
  | "rotateBlocked"
  | "rotateFailed"
  | "rotateIncomplete"
  | "copyUnreadable"
  | "undoFailed";

export type CountedMessage =
  | "tooLarge"
  | "endSet"
  | "copied"
  | "editDone"
  | "editDoneCount"
  | "undoDone"
  | "rotateTooLarge"
  | "rotateDone";

/** Action bar message. Partial Undo shows restored `count` then `skippedCount`. */
export type BuildMessage =
  | { readonly message: PlainMessage }
  | { readonly message: CountedMessage; readonly count: number }
  | { readonly message: "building"; readonly material: BlockState }
  | {
      readonly message: "terrainProgress";
      readonly count: number;
      readonly pendingChunks: number;
    }
  | {
      readonly message: "undoDonePartial";
      readonly count: number;
      readonly skippedCount: number;
    };

export type BuildMessageId = BuildMessage["message"];

export type BuildMode =
  | Readonly<{
      kind: "placeReading" | "placeShown" | "placeHidden";
      name: string;
      size: Size;
    }>
  | Readonly<{
      kind: "pasteReady" | "pasteAimed";
      size: Size;
      blockCount: number;
      degrees: Facing4;
    }>;

export type BuildNotice =
  | Readonly<{ notice: "terrainWaiting"; chunks: number }>
  | Readonly<{
      notice: "terrainDone" | "terrainIdleEnd" | "terrainDimensionEnd";
      count: number;
    }>;

export interface BuildFeedback {
  showNotice(playerId: PlayerId, notice: BuildNotice): void;
  /** Chat message so the undo gesture stays visible beyond the action bar. */
  showUndoHint(playerId: PlayerId): void;
  showMessage(playerId: PlayerId, message: BuildMessage): void;
  showSize(
    playerId: PlayerId,
    size: { x: number; y: number; z: number },
    aiming?: boolean,
  ): void;
  showMode(playerId: PlayerId, mode: BuildMode): void;
  drawPreview(
    playerId: PlayerId,
    dimensionId: DimensionId | undefined,
    set: PreviewSet,
  ): void;
}
