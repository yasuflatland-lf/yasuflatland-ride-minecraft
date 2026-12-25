import type { Cell } from "../../../domain/shared/cells";
import type { DimensionId } from "../../../domain/shared/ids";
import { litLevel } from "../../../domain/shared/laidCells";

export interface LightClaimant {
  levelAt(dimensionId: DimensionId, cell: Cell): number | undefined;
}

export class LightClaims {
  private readonly claimants = new Set<LightClaimant>();

  join(claimant: LightClaimant): void {
    this.claimants.add(claimant);
  }

  brightestOther(
    self: LightClaimant,
    dimensionId: DimensionId,
    cell: Cell,
  ): number | undefined {
    let brightest: number | undefined;
    for (const claimant of this.claimants) {
      if (claimant === self) continue;
      brightest = litLevel(brightest, claimant.levelAt(dimensionId, cell));
    }
    return brightest;
  }
}
