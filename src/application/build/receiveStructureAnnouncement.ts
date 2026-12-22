import { parseStructureAnnouncement } from "../../domain/build/placer/announcement";
import { BUILD_SPEC } from "../../domain/build/spec";
import type { Logger } from "../shared/ports/logger";
import type { AnnouncedStructures } from "./ports/announcedStructures";

export class ReceiveStructureAnnouncement {
  private warned = false;

  constructor(
    private readonly announced: Pick<AnnouncedStructures, "add">,
    private readonly logger: Logger,
  ) {}

  execute(message: string): void {
    const names = parseStructureAnnouncement(message);
    if (!names) return;
    if (!this.announced.add(names) && !this.warned) {
      this.warned = true;
      this.logger.warn(
        `Ignoring additional structure names beyond the limit of ${BUILD_SPEC.placerAnnouncedMemoryLimit} announced names.`,
      );
    }
  }
}
