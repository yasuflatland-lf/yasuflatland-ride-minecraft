import { isReading } from "../../domain/build/clipboard/clipboard";
import { DEFAULT_FRONT } from "../../domain/build/placer/memory";
import { StructureScan } from "../../domain/build/placer/scan";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import { BUILD_SPEC } from "../../domain/build/spec";
import type { StructureHandle } from "../../domain/build/structure/handle";
import type { PlayerId } from "../../domain/shared/ids";
import type { StructureReader } from "./ports/structureReader";

export class SurveyStructures {
  private readonly scans = new Map<
    PlayerId,
    { handle: StructureHandle; scan: StructureScan | undefined }
  >();

  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly reader: StructureReader,
  ) {}

  begin(playerId: PlayerId): void {
    this.scans.delete(playerId);
    const clipboard = this.repo.get(playerId)?.clipboard;
    if (!clipboard || !isReading(clipboard)) return;
    const { handle } = clipboard.contents;
    const cells = this.reader.open(handle);
    this.scans.set(playerId, {
      handle,
      scan:
        cells &&
        new StructureScan(cells, {
          findFront: true,
          ghostLimit: BUILD_SPEC.ghostLimit,
        }),
    });
  }

  step(): PlayerId[] {
    const settled: PlayerId[] = [];
    let remaining = BUILD_SPEC.scanCellsPerTick;
    let count = this.scans.size;
    for (const [playerId, { handle, scan }] of this.scans) {
      const session = this.repo.get(playerId);
      const budget = Math.ceil(remaining / count--);
      if (
        session?.clipboard?.contents.handle !== handle ||
        !isReading(session.clipboard)
      ) {
        this.scans.delete(playerId);
        continue;
      }
      if (scan) {
        if (remaining <= 0) continue;
        const finished = scan.step(budget);
        remaining -= budget - scan.remainingBudget;
        if (!finished) continue;
      }
      this.scans.delete(playerId);
      if (session.settleFront(handle, scan?.front ?? DEFAULT_FRONT))
        settled.push(playerId);
    }
    return settled;
  }
}
