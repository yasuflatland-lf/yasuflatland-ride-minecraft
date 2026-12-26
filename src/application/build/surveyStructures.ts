import { isReading } from "../../domain/build/clipboard/clipboard";
import type { GhostBlock } from "../../domain/build/ghost/block";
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
    {
      handle: StructureHandle;
      result: StructureScan | readonly GhostBlock[] | "tooMany" | undefined;
    }
  >();

  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly reader: StructureReader,
  ) {}

  begin(playerId: PlayerId): void {
    this.scans.delete(playerId);
    const clipboard = this.repo.get(playerId)?.clipboard;
    if (clipboard?.contents.kind !== "borrowed") return;
    const { handle } = clipboard.contents;
    const cells = this.reader.open(handle);
    this.scans.set(playerId, {
      handle,
      result:
        cells &&
        new StructureScan(cells, {
          findFront: isReading(clipboard),
          ghostLimit: BUILD_SPEC.ghostLimit,
        }),
    });
  }

  ghostsOf(playerId: PlayerId): readonly GhostBlock[] | "tooMany" | undefined {
    const contents = this.repo.get(playerId)?.clipboard?.contents;
    const entry = this.scans.get(playerId);
    if (
      contents?.kind !== "borrowed" ||
      contents.reading ||
      entry?.handle !== contents.handle ||
      entry.result instanceof StructureScan
    )
      return undefined;
    return entry.result;
  }

  step(): PlayerId[] {
    const settled: PlayerId[] = [];
    let remaining = BUILD_SPEC.scanCellsPerTick;
    const pending = [];
    for (const [playerId, entry] of this.scans) {
      const session = this.repo.get(playerId);
      const contents = session?.clipboard?.contents;
      if (
        !session ||
        contents?.kind !== "borrowed" ||
        contents.handle !== entry.handle
      ) {
        this.scans.delete(playerId);
      } else if (
        entry.result instanceof StructureScan ||
        entry.result === undefined
      ) {
        pending.push({ playerId, session, entry, scan: entry.result });
      }
    }
    let count = pending.length;
    for (const { playerId, session, entry, scan } of pending) {
      const budget = Math.ceil(remaining / count--);
      if (scan) {
        if (remaining <= 0) continue;
        const finished = scan.step(budget);
        remaining -= budget - scan.remainingBudget;
        if (!finished) continue;
        entry.result = scan.ghosts;
      } else {
        this.scans.delete(playerId);
      }
      if (
        isReading(session.clipboard) &&
        session.settleFront(entry.handle, scan?.front ?? DEFAULT_FRONT)
      )
        settled.push(playerId);
    }
    return settled;
  }
}
