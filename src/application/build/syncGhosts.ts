import { sameBox } from "../../domain/build/box";
import type {
  Clipboard,
  PasteTarget,
} from "../../domain/build/clipboard/clipboard";
import { type GhostBlock, placedGhosts } from "../../domain/build/ghost/block";
import type { StructureHandle } from "../../domain/build/structure/handle";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import type { GhostPlacement, GhostStatus, Ghosts } from "./ports/ghosts";
import type { SurveyStructures } from "./surveyStructures";

export class SyncGhosts {
  // Each completed survey owns a distinct array, even on reload of the same handle.
  private readonly cache = new WeakMap<
    readonly GhostBlock[],
    {
      handle: StructureHandle;
      target: PasteTarget;
      placement: GhostPlacement;
    }
  >();

  constructor(
    private readonly survey: Pick<SurveyStructures, "ghostsOf">,
    private readonly ghosts: Ghosts,
  ) {}

  execute({
    playerId,
    clipboard,
    dimensionId,
    target,
  }: {
    playerId: PlayerId;
    clipboard: Clipboard | undefined;
    dimensionId: DimensionId | undefined;
    target: PasteTarget | undefined;
  }): GhostStatus | "none" {
    const blocks = target && this.survey.ghostsOf(playerId);
    if (
      !target ||
      !dimensionId ||
      clipboard?.contents.kind !== "borrowed" ||
      !blocks ||
      blocks === "tooMany" ||
      blocks.length === 0
    ) {
      this.ghosts.hide(playerId);
      return "none";
    }
    const { handle } = clipboard.contents;
    let cached = this.cache.get(blocks);
    if (
      cached?.handle !== handle ||
      cached.placement.dimensionId !== dimensionId ||
      cached.target.turn !== target.turn ||
      !sameBox(cached.target.box, target.box)
    ) {
      const placement = {
        dimensionId,
        blocks: placedGhosts(
          blocks,
          clipboard.size,
          target.turn,
          target.box.min,
        ),
      };
      cached = { handle, target, placement };
      this.cache.set(blocks, cached);
    }
    return this.ghosts.show(playerId, cached.placement);
  }
}
