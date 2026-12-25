import type { Entity } from "@minecraft/server";
import type { DutchOvenWorld } from "../../../application/camp/ports/dutchOven";
import type { GearOccupancy } from "../../../application/shared/ports/gearOccupancy";
import type { HostedKindId } from "../../../application/shared/ports/hostedItem";
import {
  asDutchOvenId,
  type DutchOvenId,
} from "../../../domain/camp/dutchOven";
import { asFirePitId, type FirePitId } from "../../../domain/camp/firePit";
import { DUTCH_OVEN_SPEC } from "../../../domain/camp/spec";
import type { Cell } from "../../../domain/shared/cells";
import {
  asDimensionId,
  type DimensionId,
  type PlayerId,
} from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import { loadedEntityIds } from "../../shared/engine/entities";
import { showHitsLeftHint } from "../../shared/engine/players";
import {
  fixedGiveBack,
  gearAdapter,
  isGearNear,
  spawnIn,
} from "../../shared/gear/gearEntity";
import { BedrockPaidGroundCells } from "../../shared/gear/groundCells";
import {
  type TopHostRegistry,
  topHostView,
} from "../../shared/gear/tableTop/registry";
import {
  DUTCH_OVEN_GROUND_EVENT,
  DUTCH_OVEN_HITS_LEFT_HINT,
  DUTCH_OVEN_HOST_PROPERTY,
  DUTCH_OVEN_HOSTED_EVENT,
  DUTCH_OVEN_ITEM,
  DUTCH_OVEN_SIMMERING_PROPERTY,
  DUTCH_OVEN_TYPE,
  FIRE_PIT_TYPE,
} from "../identifiers";
import { type FirePitCover, firePits } from "./firePitCovered";
import { hostExists, isHostAreaLoaded } from "./hostedEntities";

const ovens = gearAdapter<DutchOvenId>({
  typeIds: DUTCH_OVEN_TYPE,
  giveBackOf: fixedGiveBack(DUTCH_OVEN_ITEM, DUTCH_OVEN_SPEC.giveBack),
});

export function setOvenHost(
  oven: Entity,
  host: string,
  simmering: boolean,
): void {
  oven.setDynamicProperty(DUTCH_OVEN_HOST_PROPERTY, host);
  oven.setProperty(DUTCH_OVEN_SIMMERING_PROPERTY, simmering);
  // Entities do not provide a supporting block surface for another entity.
  oven.triggerEvent(
    host === "" ? DUTCH_OVEN_GROUND_EVENT : DUTCH_OVEN_HOSTED_EVENT,
  );
  oven.clearVelocity();
}

export class BedrockDutchOvenWorld
  extends BedrockPaidGroundCells
  implements DutchOvenWorld
{
  readonly topHost: DutchOvenWorld["topHost"];
  readonly itemsOnTop: DutchOvenWorld["itemsOnTop"];

  private readonly firePitCover: FirePitCover;

  constructor(deps: {
    occupancy: GearOccupancy;
    firePitCover: FirePitCover;
    topHosts: TopHostRegistry;
    isVehicleSpace(dimension: DimensionId, cell: Cell): boolean;
  }) {
    super(deps, DUTCH_OVEN_ITEM);
    this.firePitCover = deps.firePitCover;
    const view = topHostView(deps.topHosts);
    this.topHost = view.topHost;
    this.itemsOnTop = view.itemsOnTop;
  }

  hasDutchOvenNear(dimension: DimensionId, at: Vec3): boolean {
    return isGearNear(dimension, DUTCH_OVEN_TYPE, at, DUTCH_OVEN_SPEC.spacing);
  }

  spawnDutchOven(
    dimension: DimensionId,
    at: Vec3,
    yaw: number,
    setup?: (id: DutchOvenId) => void,
  ): DutchOvenId | undefined {
    const entity = spawnIn(
      dimension,
      DUTCH_OVEN_TYPE,
      at,
      yaw,
      setup && ((oven) => setup(asDutchOvenId(oven.id))),
    );
    return entity && asDutchOvenId(entity.id);
  }

  spawnHosted(
    _kind: HostedKindId,
    dimension: DimensionId,
    at: Vec3,
    yaw: number,
    host: string,
  ): DutchOvenId | undefined {
    const entity = spawnIn(dimension, DUTCH_OVEN_TYPE, at, yaw, (oven) =>
      setOvenHost(oven, host, false),
    );
    return entity && asDutchOvenId(entity.id);
  }

  firePit(id: FirePitId) {
    const pit = firePits.entity(id);
    return pit
      ? {
          dimension: asDimensionId(pit.dimension.id),
          at: pit.location,
          yaw: pit.getRotation().y,
        }
      : undefined;
  }

  isCovered(id: FirePitId): boolean {
    return this.firePitCover.isCovered(id);
  }

  setCovered(id: FirePitId, covered: boolean): void {
    this.firePitCover.setCovered(id, covered);
  }

  simmering(id: DutchOvenId): boolean | undefined {
    const oven = ovens.entity(id);
    return oven
      ? oven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY) === true
      : undefined;
  }

  setSimmering(id: DutchOvenId, value: boolean): void {
    const oven = ovens.entity(id);
    if (!oven) return;
    oven.setProperty(DUTCH_OVEN_SIMMERING_PROPERTY, value);
    oven.dimension.playSound(DUTCH_OVEN_SPEC.lidSound, oven.location);
  }

  host(id: DutchOvenId): string {
    const value = ovens
      .entity(id)
      ?.getDynamicProperty(DUTCH_OVEN_HOST_PROPERTY);
    return typeof value === "string" ? value : "";
  }

  setHost(id: DutchOvenId, host: string, simmering: boolean): void {
    const oven = ovens.entity(id);
    if (oven) setOvenHost(oven, host, simmering);
  }

  loadedOvens(): readonly DutchOvenId[] {
    return loadedEntityIds(DUTCH_OVEN_TYPE).map(asDutchOvenId);
  }

  loadedFirePits(): readonly FirePitId[] {
    return loadedEntityIds(FIRE_PIT_TYPE).map(asFirePitId);
  }

  hostExists(id: string): boolean {
    return hostExists(id);
  }

  isHostAreaLoaded(id: DutchOvenId): boolean {
    return isHostAreaLoaded(ovens.entity(id));
  }

  itemReturnOf = ovens.itemReturnOf;
  returnItem = ovens.returnItem;
  removeDutchOven = ovens.remove;

  showHitsLeft(player: PlayerId, hitsLeft: number): void {
    showHitsLeftHint(player, DUTCH_OVEN_HITS_LEFT_HINT, hitsLeft);
  }
}
