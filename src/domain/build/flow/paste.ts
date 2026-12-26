import type { BlockTap } from "../blockTap";
import type { PasteSpot } from "../clipboard/spot";
import type { Facing } from "../rotation/facing";
import {
  NO_TURN,
  nextQuarterTurn,
  type QuarterTurn,
} from "../rotation/quarterTurn";

export type PasteAim = {
  readonly kind: "pasteAim";
  readonly manualTurn: QuarterTurn;
  readonly spot?: PasteSpot;
};

export function beginPasteAim(spot?: PasteSpot): PasteAim {
  return Object.freeze({
    kind: "pasteAim",
    manualTurn: NO_TURN,
    ...(spot ? { spot } : {}),
  });
}

export function rotatePasteAim(aim: PasteAim): PasteAim {
  return Object.freeze({ ...aim, manualTurn: nextQuarterTurn(aim.manualTurn) });
}

export function tapPasteAim(
  aim: PasteAim,
  tap: BlockTap,
  facing: Facing,
): PasteAim {
  const spot = Object.freeze({
    dimensionId: tap.dimensionId,
    cell: tap.cell,
    ...(tap.face === undefined ? {} : { face: tap.face }),
    facing: aim.spot?.facing ?? facing,
  });
  return Object.freeze({ ...aim, spot });
}

export function afterPaste(aim: PasteAim): PasteAim {
  return Object.freeze({ kind: "pasteAim", manualTurn: aim.manualTurn });
}
