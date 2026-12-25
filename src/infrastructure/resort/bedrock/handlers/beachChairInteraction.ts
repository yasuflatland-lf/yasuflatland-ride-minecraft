import type { Player } from "@minecraft/server";
import type { BeachChairMenu } from "../../../../application/resort/beachChairMenu";
import type { SwitchBeachChairForm } from "../../../../application/resort/switchBeachChairForm";
import {
  CHAIR_MENU_CHOICES,
  chairPress,
} from "../../../../domain/resort/beachChair";
import { asBeachChairId } from "../../../../domain/resort/ids";
import { asPlayerId } from "../../../../domain/shared/ids";
import { heldDye } from "../../../shared/dyes";
import { chooseFromFormResult } from "../../../shared/forms/choiceForm";
import { createExclusiveGuard } from "../../../shared/forms/exclusiveForm";
import { subscribeGearInteract } from "../../../shared/gear/gearInteract";
import { BEACH_CHAIR, BEACH_CHAIR_FOLDED } from "../../identifiers";

export function registerBeachChairInteraction(
  form: SwitchBeachChairForm,
  menu: BeachChairMenu,
  isHostedItem: (typeId: string | undefined) => boolean,
): void {
  const exclusive = createExclusiveGuard("Beach chair menu");
  const show = async (player: Player, chair: string) => {
    await exclusive(player, async () => {
      const answer = await chooseFromFormResult(
        player,
        "yasu_ride.beach_chair.menu.title",
        CHAIR_MENU_CHOICES.map((choice) => ({
          id: choice,
          textKey: `yasu_ride.beach_chair.menu.${choice}`,
        })),
      );
      if (answer.status === "answered")
        menu.choose(answer.choice, {
          id: asBeachChairId(chair),
          player: asPlayerId(player.id),
        });
    });
  };
  subscribeGearInteract({
    typeIds: new Set([BEACH_CHAIR]),
    claims(target, player) {
      if (heldDye(player)) return false;
      const folded = target.getProperty(BEACH_CHAIR_FOLDED) === true;
      const item = player
        .getComponent("minecraft:inventory")
        ?.container?.getItem(player.selectedSlotIndex);
      const action = chairPress({
        folded,
        holdsHostedItem: isHostedItem(item?.typeId),
      });
      return action === "leave" ? false : action;
    },
    run(press, _target, action) {
      if (action === "unfold")
        form.unfold({
          id: asBeachChairId(press.entityId),
          player: press.playerId,
        });
      else void show(press.player, press.entityId);
    },
  });
}
