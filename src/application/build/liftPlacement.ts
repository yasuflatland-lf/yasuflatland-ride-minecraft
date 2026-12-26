import { liftOf } from "../../domain/build/clipboard/clipboard";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import type { PlayerId } from "../../domain/shared/ids";
import type { PlacerMemory } from "./ports/placerMemory";

export class LiftPlacement {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly memory: PlacerMemory,
  ) {}
  execute({
    playerId,
    delta,
  }: {
    playerId: PlayerId;
    delta: 1 | -1;
  }): "lifted" | "ignored" {
    const session = this.repo.get(playerId);
    if (!session?.liftPaste(delta) || !session.clipboard) return "ignored";
    const clipboard = session.clipboard;
    const { handle } = clipboard.contents;
    this.memory.remember(handle, {
      ...this.memory.placementOf(handle),
      lift: liftOf(clipboard),
    });
    return "lifted";
  }
}
