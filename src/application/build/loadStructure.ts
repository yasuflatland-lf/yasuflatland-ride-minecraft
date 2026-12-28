import { borrowedClipboard } from "../../domain/build/clipboard/clipboard";
import { busyMessageOf } from "../../domain/build/session";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import type { PlayerId } from "../../domain/shared/ids";
import type { BuildFeedback } from "./ports/feedback";
import type { PlacerMemory } from "./ports/placerMemory";
import type { StandReader } from "./ports/stand";
import type { StructureCatalog } from "./ports/structureCatalog";
import type { SurveyStructures } from "./surveyStructures";

export class LoadStructure {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly catalog: Pick<StructureCatalog, "find">,
    private readonly memory: PlacerMemory,
    private readonly feedback: BuildFeedback,
    private readonly stand: StandReader,
    private readonly survey: Pick<SurveyStructures, "begin">,
  ) {}
  execute({
    playerId,
    name,
    typed,
  }: {
    playerId: PlayerId;
    name: string;
    typed: boolean;
  }): "loaded" | "notFound" | "busy" {
    const info = this.catalog.find(name);
    if (!info) {
      this.feedback.showMessage(playerId, { message: "structureNotFound" });
      return "notFound";
    }
    const { front, lift } = this.memory.placementOf(info.name);
    const clipboard = borrowedClipboard({
      ...info,
      front,
      lift,
    });
    const session = this.repo.getOrCreate(playerId);
    let result: "loaded" | "busy" = "busy";
    this.repo.update(session, (s) => {
      result = s.loadStructure(clipboard, this.stand.standOf(playerId));
      if (typed && result === "loaded") this.memory.noteTyped(info.name);
    });
    if (result === "busy")
      this.feedback.showMessage(playerId, {
        message: busyMessageOf(session.runningEdit),
      });
    else this.survey.begin(playerId);
    return result;
  }
}
