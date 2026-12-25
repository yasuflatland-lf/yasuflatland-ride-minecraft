import type { RoofTentMenuForm } from "../../../../application/camp/ports/roofTentMenuForm";
import {
  ROOF_TENT_CHOICES,
  type RoofTentMenu,
} from "../../../../application/camp/roofTentMenu";
import type { MenuResult } from "../../../../domain/camp/roofTent/menuPoll";
import { playerById } from "../../../shared/engine/players";
import { chooseFromFormResult } from "../../../shared/forms/choiceForm";
import { createExclusiveGuard } from "../../../shared/forms/exclusiveForm";
import {
  ROOF_TENT_MENU_BUTTONS,
  ROOF_TENT_MENU_TITLE,
} from "../../identifiers";

export function createRoofTentMenu(menu: RoofTentMenu): RoofTentMenuForm {
  const exclusive = createExclusiveGuard("Roof tent menu");
  return {
    async show(playerId, tentId) {
      const player = playerById(playerId);
      if (!player) return "unavailable";
      let result: MenuResult = "unavailable";
      await exclusive(player, async () => {
        const answer = await chooseFromFormResult(
          player,
          ROOF_TENT_MENU_TITLE,
          ROOF_TENT_CHOICES.map((id) => ({
            id,
            textKey: ROOF_TENT_MENU_BUTTONS[id],
          })),
        );
        if (answer.status !== "answered") {
          result =
            answer.status === "cancelled" || answer.status === "unanswered"
              ? "dismissed"
              : answer.status;
          return;
        }
        result = "answered";
        menu.choose({ playerId, tentId }, answer.choice);
      });
      return result;
    },
  };
}
