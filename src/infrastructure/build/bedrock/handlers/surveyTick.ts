import { system } from "@minecraft/server";
import type { ShowPreview } from "../../../../application/build/showPreview";
import type { SurveyStructures } from "../../../../application/build/surveyStructures";

export function registerSurveyTick(
  survey: SurveyStructures,
  preview: ShowPreview,
): void {
  system.runInterval(() => {
    for (const playerId of survey.step())
      preview.refresh(playerId, system.currentTick);
  }, 1);
}
