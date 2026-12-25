import type { RoofTentId } from "../../domain/camp/ids";
import {
  disarm,
  type FootWatch,
  NEW_FOOT_WATCH,
  pollFoot,
  pressOutcome,
} from "../../domain/camp/roofTent/entry";
import type { PlayerId } from "../../domain/shared/ids";
import { TickScopedSet } from "../../domain/shared/tickScoped";
import type { EnterRoofTent } from "./enterRoofTent";
import type { OpenRoofTentMenu } from "./openRoofTentMenu";
import type { RoofTentOccupantWorld } from "./ports/roofTentOccupant";
import type { RoofTentPlayers } from "./ports/roofTentPlayers";
import type { WatchRoofTentOccupants } from "./watchRoofTentOccupants";

export class RoofTentEntry {
  private readonly pressed = new TickScopedSet<PlayerId>();
  private readonly feet = new Map<PlayerId, FootWatch>();

  constructor(
    private readonly enter: EnterRoofTent,
    private readonly watch: WatchRoofTentOccupants,
    private readonly menu: OpenRoofTentMenu,
    private readonly world: Pick<RoofTentOccupantWorld, "occupantOf">,
    private readonly players: Pick<RoofTentPlayers, "showHint">,
  ) {}

  claimPress(playerId: PlayerId, tick: number): boolean {
    return this.pressed.add(tick, playerId);
  }

  press(cmd: {
    playerId: PlayerId;
    tentId: RoofTentId;
    fromFoot: boolean;
    sneaking: boolean;
    atFoot: boolean;
    inReach: boolean;
  }): void {
    const { playerId, tentId, fromFoot } = cmd;
    const outcome = pressOutcome({
      fromFoot,
      isOccupant: !fromFoot && this.world.occupantOf(tentId) === playerId,
      sneaking: cmd.sneaking,
      atFoot: cmd.atFoot,
      inReach: cmd.inReach,
    });
    if (outcome === "menu") {
      this.watch.track(playerId, tentId);
      this.menu.onTap(playerId, tentId);
    } else if (outcome === "sneakHint")
      this.players.showHint(playerId, "sneak");
    else if (outcome === "enter") this.enterAndTrack(playerId, tentId);
  }

  pollFoot(cmd: {
    playerId: PlayerId;
    sneaking: boolean;
    riding: boolean;
    tentsAtFoot: readonly RoofTentId[];
    seesHint: boolean;
    tick: number;
  }): void {
    const { playerId, tentsAtFoot } = cmd;
    const previous = this.feet.get(playerId) ?? NEW_FOOT_WATCH;
    const tentId = tentsAtFoot.find(
      (id) => this.world.occupantOf(id) === undefined,
    );
    const { watch, effect } = pollFoot(previous, {
      sneaking: cmd.sneaking,
      riding: cmd.riding,
      atAnyFoot: tentsAtFoot.length > 0,
      freeTentAtFoot: tentId !== undefined,
      seesHint: cmd.seesHint,
      tick: cmd.tick,
    });
    if (effect === "sneakHint") this.players.showHint(playerId, "sneak");
    this.feet.set(playerId, watch);
    if (
      effect === "enter" &&
      tentId !== undefined &&
      this.claimPress(playerId, cmd.tick)
    )
      this.enterAndTrack(playerId, tentId);
  }

  private enterAndTrack(playerId: PlayerId, tentId: RoofTentId): void {
    if (!this.enter.execute({ playerId, tentId })) return;
    this.feet.set(playerId, disarm(this.feet.get(playerId) ?? NEW_FOOT_WATCH));
    this.watch.track(playerId, tentId, true);
    this.menu.afterEntry(playerId, tentId);
  }
}
