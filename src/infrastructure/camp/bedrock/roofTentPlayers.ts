import type { RoofTentPlayers } from "../../../application/camp/ports/roofTentPlayers";
import { playerById, showActionBar } from "../../shared/engine/players";
import { ROOF_TENT_SEATED_HINT, ROOF_TENT_SNEAK_HINT } from "../identifiers";

export const bedrockRoofTentPlayers: RoofTentPlayers = {
  isOnline: (id) => playerById(id)?.isValid === true,

  isSneaking(id) {
    const player = playerById(id);
    return player?.isValid === true && player.isSneaking;
  },

  showHint(id, hint) {
    showActionBar(id, {
      translate:
        hint === "seated" ? ROOF_TENT_SEATED_HINT : ROOF_TENT_SNEAK_HINT,
    });
  },
};
