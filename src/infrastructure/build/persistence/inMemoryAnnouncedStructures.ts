import type { AnnouncedStructures } from "../../../application/build/ports/announcedStructures";
import {
  type AnnouncedState,
  EMPTY_ANNOUNCED,
  withAnnounced,
} from "../../../domain/build/placer/announced";
import type { StructureName } from "../../../domain/build/placer/structureName";

export class InMemoryAnnouncedStructures implements AnnouncedStructures {
  private state: AnnouncedState = EMPTY_ANNOUNCED;

  add(names: readonly StructureName[]): boolean {
    this.state = withAnnounced(this.state, names);
    return (
      !this.state.dropped ||
      names.every((name) => this.state.names.includes(name))
    );
  }

  names(): readonly StructureName[] {
    return this.state.names;
  }

  droppedAny(): boolean {
    return this.state.dropped;
  }
}
