import type { GhostBlock } from "../../../domain/build/ghost/block";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { PreviewPart } from "../hidePreview";

export type GhostPlacement = Readonly<{
  dimensionId: DimensionId;
  blocks: readonly GhostBlock[];
}>;
export type GhostStatus = "spawning" | "whole" | "partial" | "refused";

export interface Ghosts extends PreviewPart {
  /** Calling again with the same object keeps the shown blocks; another object replaces them. */
  show(playerId: PlayerId, placement: GhostPlacement): GhostStatus;
}
