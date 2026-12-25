import type { AnnouncedStructures } from "../../../application/build/ports/announcedStructures";
import {
  type AnnouncedNames,
  EMPTY_ANNOUNCED_NAMES,
  withAnnounced,
} from "../../../domain/build/placer/announced";
import type { StructureName } from "../../../domain/build/placer/structureName";

export class InMemoryAnnouncedStructures implements AnnouncedStructures {
  private state: AnnouncedNames = EMPTY_ANNOUNCED_NAMES;

  add(names: readonly StructureName[]): boolean {
    const result = withAnnounced(this.state, names);
    this.state = result.state;
    return !result.dropped;
  }

  names(): readonly StructureName[] {
    return this.state;
  }
}
