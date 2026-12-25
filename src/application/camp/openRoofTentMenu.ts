import type { RoofTentId } from "../../domain/camp/ids";
import {
  afterMenu,
  FIRST_MENU_POLL,
  pollMenu,
  reopensOnItemUse,
} from "../../domain/camp/roofTent/menuPoll";
import { ROOF_TENT_SPEC } from "../../domain/camp/spec";
import type { PlayerId } from "../../domain/shared/ids";
import type { RunLater } from "../shared/ports/runLater";
import type { RoofTentMenuForm } from "./ports/roofTentMenuForm";
import type { RoofTentOccupantWorld } from "./ports/roofTentOccupant";
import type { RoofTentPlayers } from "./ports/roofTentPlayers";

export class OpenRoofTentMenu {
  private readonly entries = new Map<PlayerId, object>();

  constructor(
    private readonly world: Pick<
      RoofTentOccupantWorld,
      "occupantOf" | "occupiedBy" | "isSeated"
    >,
    private readonly form: RoofTentMenuForm,
    private readonly players: Pick<RoofTentPlayers, "isOnline" | "showHint">,
    private readonly later: RunLater,
  ) {}

  afterEntry(playerId: PlayerId, tentId: RoofTentId): void {
    const entry = {};
    this.entries.set(playerId, entry);
    let state = FIRST_MENU_POLL;
    const current = () =>
      this.players.isOnline(playerId) &&
      this.entries.get(playerId) === entry &&
      this.world.occupantOf(tentId) === playerId;
    const finish = (hint: boolean) => {
      if (!current()) return;
      this.entries.delete(playerId);
      if (hint) this.players.showHint(playerId, "seated");
    };
    const poll = async (): Promise<void> => {
      if (!current()) {
        if (this.entries.get(playerId) === entry) this.entries.delete(playerId);
        return;
      }
      let step = pollMenu(state, this.world.isSeated(playerId, tentId));
      if (step.kind === "open") {
        const result = await this.form.show(playerId, tentId);
        if (!current()) {
          if (this.entries.get(playerId) === entry)
            this.entries.delete(playerId);
          return;
        }
        step = afterMenu(step.poll, result);
      }
      if (step.kind === "finish") {
        finish(step.hint);
        return;
      }
      state = step.poll;
      this.later(ROOF_TENT_SPEC.menuPollTicks, poll);
    };
    this.later(ROOF_TENT_SPEC.menuPollTicks, poll);
  }

  onItemUse(playerId: PlayerId, itemOpensOwnForm: boolean): void {
    const [tentId] = this.world.occupiedBy(playerId);
    if (tentId === undefined) return;
    const seated = this.world.isSeated(playerId, tentId);
    if (reopensOnItemUse({ seated, itemOpensOwnForm }))
      void this.form.show(playerId, tentId);
  }

  onTap(playerId: PlayerId, tentId: RoofTentId): void {
    void this.form.show(playerId, tentId);
  }
}
