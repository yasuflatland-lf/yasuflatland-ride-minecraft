// Keeps the world's pitched tents in a world dynamic property, so the limit and
// the camp space survive /reload and server restarts (ADR 0131).
import { world } from "@minecraft/server";
import type { TentId } from "../../../domain/camp/tent";
import {
  readTents,
  serializeTents,
  type TentEntry,
  withoutTent,
  withTent,
} from "../../../domain/camp/tentRegistry";
import { NAMESPACE } from "../../shared/identifiers";
import { TENTS_PROPERTY, TENTS_REBUILDING_PROPERTY } from "../identifiers";

export class DynamicPropertyTentRegistry {
  private list: readonly TentEntry[] | undefined;
  private rebuildingMode = false;

  get rebuilding(): boolean {
    this.all();
    return this.rebuildingMode;
  }

  forgetCacheForTest(): void {
    this.list = undefined;
  }

  all(): readonly TentEntry[] {
    // Read on first use: world properties cannot be read in early execution,
    // when the script loads.
    if (!this.list) {
      const read = readTents(world.getDynamicProperty(TENTS_PROPERTY));
      this.rebuildingMode =
        read.kind === "damaged" ||
        world.getDynamicProperty(TENTS_REBUILDING_PROPERTY) === true;
      this.list = read.entries;
      if (read.kind === "damaged")
        console.warn(
          `[${NAMESPACE}] tent registry unreadable; rebuilding from loaded tents`,
        );
    }
    return this.list;
  }

  add(entry: TentEntry): void {
    this.save(withTent(this.all(), entry));
  }

  remove(id: TentId): void {
    if (!this.all().some((e) => e.id === id)) return;
    this.save(withoutTent(this.all(), id));
  }

  // The cache follows the property only after the write lands, so a failed
  // write leaves the two in step.
  private save(list: TentEntry[]): void {
    // Persist the mode first so a reload cannot mistake a partial rebuild for a complete list.
    if (this.rebuildingMode)
      world.setDynamicProperty(TENTS_REBUILDING_PROPERTY, true);
    world.setDynamicProperty(TENTS_PROPERTY, serializeTents(list));
    this.list = list;
  }
}
