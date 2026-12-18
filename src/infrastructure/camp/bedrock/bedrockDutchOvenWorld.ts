import { type Entity, world } from "@minecraft/server";
import type { DutchOvenWorld } from "../../../application/camp/ports/dutchOven";
import type { HostedKindId } from "../../../application/shared/ports/hostedItem";
import {
  asDutchOvenId,
  type DutchOvenId,
} from "../../../domain/camp/dutchOven";
import { asFirePitId, type FirePitId } from "../../../domain/camp/firePit";
import { DUTCH_OVEN_SPEC } from "../../../domain/camp/spec";
import {
  asDimensionId,
  type DimensionId,
  type PlayerId,
} from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import {
  entityOfType,
  hasEntityNear,
  spawnWithRollback,
} from "../../shared/entities";
import { giveBack, giveBackReceiver } from "../../shared/gearEntity";
import { BedrockPaidGroundCells } from "../../shared/groundCells";
import { showHitsLeftHint } from "../../shared/players";
import {
  type TopHostRegistry,
  topHostView,
} from "../../shared/tableTop/registry";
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
import { type FirePitCover, firePitEntity } from "./firePitCovered";
import {
  hostExists,
  isHostAreaLoaded,
  loadedEntityIds,
} from "./hostedEntities";

function dutchOven(id: DutchOvenId) {
  return entityOfType(world, id, DUTCH_OVEN_TYPE);
}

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
    firePitCover: FirePitCover;
    topHosts: TopHostRegistry;
    isVehicleSpace(dimension: DimensionId, cell: Vec3): boolean;
  }) {
    super(
      (dimension, cell) => deps.isVehicleSpace(dimension, cell),
      DUTCH_OVEN_ITEM,
    );
    this.firePitCover = deps.firePitCover;
    const view = topHostView(deps.topHosts);
    this.topHost = view.topHost;
    this.itemsOnTop = view.itemsOnTop;
  }

  hasDutchOvenNear(dimension: DimensionId, at: Vec3): boolean {
    return (
      hasEntityNear(dimension, DUTCH_OVEN_TYPE, at, DUTCH_OVEN_SPEC.spacing) ??
      true
    );
  }

  spawnDutchOven(
    dimension: DimensionId,
    at: Vec3,
    yaw: number,
    setup?: (id: DutchOvenId) => void,
  ): DutchOvenId | undefined {
    const entity = spawnWithRollback(
      world.getDimension(dimension),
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
    const entity = spawnWithRollback(
      world.getDimension(dimension),
      DUTCH_OVEN_TYPE,
      at,
      yaw,
      (oven) => setOvenHost(oven, host, false),
    );
    return entity && asDutchOvenId(entity.id);
  }

  firePit(id: FirePitId) {
    const pit = firePitEntity(id);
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
    const oven = dutchOven(id);
    return oven
      ? oven.getProperty(DUTCH_OVEN_SIMMERING_PROPERTY) === true
      : undefined;
  }

  setSimmering(id: DutchOvenId, value: boolean): void {
    const oven = dutchOven(id);
    if (!oven) return;
    oven.setProperty(DUTCH_OVEN_SIMMERING_PROPERTY, value);
    oven.dimension.playSound(DUTCH_OVEN_SPEC.lidSound, oven.location);
  }

  host(id: DutchOvenId): string {
    const value = dutchOven(id)?.getDynamicProperty(DUTCH_OVEN_HOST_PROPERTY);
    return typeof value === "string" ? value : "";
  }

  setHost(id: DutchOvenId, host: string, simmering: boolean): void {
    const oven = dutchOven(id);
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
    return isHostAreaLoaded(dutchOven(id));
  }

  dropItem(id: DutchOvenId, hitter?: PlayerId): void {
    const entity = dutchOven(id);
    if (entity)
      giveBack(
        entity,
        DUTCH_OVEN_ITEM,
        giveBackReceiver(DUTCH_OVEN_SPEC.giveBack, hitter),
      );
  }

  removeDutchOven(id: DutchOvenId): void {
    dutchOven(id)?.remove();
  }

  showHitsLeft(player: PlayerId, hitsLeft: number): void {
    showHitsLeftHint(player, DUTCH_OVEN_HITS_LEFT_HINT, hitsLeft);
  }
}
