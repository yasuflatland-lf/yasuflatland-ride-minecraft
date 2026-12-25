import type { GasLanternWorld } from "../../../application/camp/ports/gasLantern";
import type { GearOccupancy } from "../../../application/shared/ports/gearOccupancy";
import type { HostedKindId } from "../../../application/shared/ports/hostedItem";
import {
  asGasLanternId,
  type GasLanternId,
  type GasLanternLight,
  gasLanternLightCells,
} from "../../../domain/camp/gasLantern";
import { GAS_LANTERN_SPEC } from "../../../domain/camp/spec";
import type { Cell } from "../../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import { SWITCH_CLICK_SOUND } from "../../../domain/shared/soundId";
import type { Vec3 } from "../../../domain/shared/vec";
import { allDimensions } from "../../shared/engine/dimensions";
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
import type { CellLayer } from "../../shared/laid/laidCells";
import {
  GAS_LANTERN_HITS_LEFT_HINT,
  GAS_LANTERN_HOST_PROPERTY,
  GAS_LANTERN_HOSTED_EVENT,
  GAS_LANTERN_ITEM,
  GAS_LANTERN_LIT_PROPERTY,
  GAS_LANTERN_TYPE,
} from "../identifiers";
import { hostExists, isHostAreaLoaded } from "./hostedEntities";

const lanterns = gearAdapter<GasLanternId>({
  typeIds: GAS_LANTERN_TYPE,
  giveBackOf: fixedGiveBack(GAS_LANTERN_ITEM, GAS_LANTERN_SPEC.giveBack),
});

export class BedrockGasLanternWorld
  extends BedrockPaidGroundCells
  implements GasLanternWorld
{
  readonly topHost: GasLanternWorld["topHost"];
  readonly itemsOnTop: GasLanternWorld["itemsOnTop"];

  constructor(
    vehicles: {
      occupancy: GearOccupancy;
      topHosts: TopHostRegistry;
      isVehicleSpace(dimension: DimensionId, cell: Cell): boolean;
    },
    private readonly light: CellLayer<GasLanternId, GasLanternLight>,
  ) {
    super(vehicles, GAS_LANTERN_ITEM);
    const view = topHostView(vehicles.topHosts);
    this.topHost = view.topHost;
    this.itemsOnTop = view.itemsOnTop;
  }

  hasGasLanternNear(dimension: DimensionId, at: Vec3): boolean {
    return isGearNear(
      dimension,
      GAS_LANTERN_TYPE,
      at,
      GAS_LANTERN_SPEC.spacing,
    );
  }

  spawnGasLantern(
    dimension: DimensionId,
    at: Vec3,
    yaw: number,
  ): GasLanternId | undefined {
    const entity = spawnIn(dimension, GAS_LANTERN_TYPE, at, yaw);
    return entity && asGasLanternId(entity.id);
  }

  spawnHosted(
    _kind: HostedKindId,
    dimension: DimensionId,
    at: Vec3,
    yaw: number,
    host: string,
  ): GasLanternId | undefined {
    const entity = spawnIn(dimension, GAS_LANTERN_TYPE, at, yaw, (lantern) => {
      lantern.setDynamicProperty(GAS_LANTERN_HOST_PROPERTY, host);
      // Entities do not provide a supporting block surface for another entity.
      lantern.triggerEvent(GAS_LANTERN_HOSTED_EVENT);
      lantern.clearVelocity();
    });
    return entity && asGasLanternId(entity.id);
  }

  isLit(id: GasLanternId): boolean | undefined {
    const entity = lanterns.entity(id);
    return entity
      ? entity.getProperty(GAS_LANTERN_LIT_PROPERTY) === true
      : undefined;
  }

  setLit(id: GasLanternId, on: boolean): void {
    const entity = lanterns.entity(id);
    if (!entity) return;
    entity.setProperty(GAS_LANTERN_LIT_PROPERTY, on);
    entity.dimension.playSound(SWITCH_CLICK_SOUND, entity.location);
  }

  // A property set this tick can still read back as the old value, so a
  // switch passes the state it just set instead of reading it again.
  relayLight(id: GasLanternId, lit?: boolean): void {
    const entity = lanterns.entity(id);
    if (!entity) return;
    const on = lit ?? entity.getProperty(GAS_LANTERN_LIT_PROPERTY) === true;
    this.light.lay(id, entity, gasLanternLightCells(on, entity.location));
  }

  clearLight(id: GasLanternId): void {
    this.light.lay(id, lanterns.entity(id), []);
  }

  relayLoaded(): void {
    const live = new Set<GasLanternId>();
    for (const dimension of allDimensions()) {
      for (const entity of dimension.getEntities({ type: GAS_LANTERN_TYPE })) {
        const id = asGasLanternId(entity.id);
        live.add(id);
        this.relayLight(id);
      }
    }
    this.light.clearGone(live);
  }

  itemReturnOf = lanterns.itemReturnOf;
  returnItem = lanterns.returnItem;
  removeGasLantern = lanterns.remove;

  loadedGasLanterns(): readonly GasLanternId[] {
    return loadedEntityIds(GAS_LANTERN_TYPE).map(asGasLanternId);
  }

  host(id: GasLanternId): string {
    const value = lanterns
      .entity(id)
      ?.getDynamicProperty(GAS_LANTERN_HOST_PROPERTY);
    return typeof value === "string" ? value : "";
  }

  isHostAreaLoaded(id: GasLanternId): boolean {
    return isHostAreaLoaded(lanterns.entity(id));
  }

  hostExists(hostId: string): boolean {
    return hostExists(hostId);
  }

  showHitsLeft(player: PlayerId, hitsLeft: number): void {
    showHitsLeftHint(player, GAS_LANTERN_HITS_LEFT_HINT, hitsLeft);
  }
}
