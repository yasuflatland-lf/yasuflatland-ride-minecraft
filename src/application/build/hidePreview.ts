import type { PlayerId } from "../../domain/shared/ids";

export interface PreviewPart {
  hide(playerId: PlayerId): void;
}

export class HidePreview {
  constructor(private readonly parts: readonly PreviewPart[]) {}

  execute(playerId: PlayerId): void {
    for (const part of this.parts) part.hide(playerId);
  }
}
