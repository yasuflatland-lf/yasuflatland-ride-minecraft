import { HitChair } from "../../../application/camp/hitChair";
import { HitDutchOven } from "../../../application/camp/hitDutchOven";
import { HitFirePit } from "../../../application/camp/hitFirePit";
import { HitGasLantern } from "../../../application/camp/hitGasLantern";
import { HitTable } from "../../../application/camp/hitTable";
import {
  dutchOvenHostedKind,
  gasLanternHostedKind,
} from "../../../application/camp/hostedKind";
import { PlaceChair } from "../../../application/camp/placeChair";
import { PlaceDutchOven } from "../../../application/camp/placeDutchOven";
import { PlaceDutchOvenOnFirePit } from "../../../application/camp/placeDutchOvenOnFirePit";
import { PlaceFirePit } from "../../../application/camp/placeFirePit";
import { PlaceGasLantern } from "../../../application/camp/placeGasLantern";
import { PlaceItemOnTop } from "../../../application/camp/placeItemOnTop";
import { PlaceTable } from "../../../application/camp/placeTable";
import { SwitchGasLantern } from "../../../application/camp/switchGasLantern";
import { ToggleDutchOvenLid } from "../../../application/camp/toggleDutchOvenLid";
import { ToggleFirePit } from "../../../application/camp/toggleFirePit";
import { UncoverEmptyFirePits } from "../../../application/camp/uncoverEmptyFirePits";
import { HostedItemsGuard } from "../../../application/shared/hostedItemsGuard";
import type { SpaceCheck } from "../../../application/shared/ports/space";
import type { VehicleHostLookup } from "../../../application/shared/ports/vehicleHost";
import { consoleLogger } from "../../shared/consoleLogger";
import type { GearOccupancyRegistry } from "../../shared/gear/gearOccupancy";
import type { PlaceHostedOnTop } from "../../shared/gear/tableTop/hosted";
import type { TopHostRegistry } from "../../shared/gear/tableTop/registry";
import type { LightClaims } from "../../shared/laid/lightClaims";
import { BedrockChairWorld } from "../bedrock/bedrockChairWorld";
import { BedrockDutchOvenWorld } from "../bedrock/bedrockDutchOvenWorld";
import { BedrockFirePitWorld } from "../bedrock/bedrockFirePitWorld";
import { BedrockGasLanternWorld } from "../bedrock/bedrockGasLanternWorld";
import { BedrockTableWorld } from "../bedrock/bedrockTableWorld";
import { FirePitCover } from "../bedrock/firePitCovered";
import { createGasLanternLight } from "../bedrock/gasLanternLight";
import { gasLanternSwitchTarget } from "../bedrock/gasLanternSwitch";
import { registerDutchOven } from "../bedrock/handlers/dutchOven";
import { registerFirePit } from "../bedrock/handlers/firePit";
import { registerGasLantern } from "../bedrock/handlers/gasLantern";
import { registerChairHits } from "../bedrock/handlers/hits";
import { registerChairPlacement } from "../bedrock/handlers/placement";
import { registerTable } from "../bedrock/handlers/table";
import {
  DUTCH_OVEN_ON_TOP,
  GAS_LANTERN_ON_TOP,
  registerCampTopHosts,
} from "../bedrock/topHosts";

export function installCampGear(deps: {
  occupancy: GearOccupancyRegistry;
  lightClaims: LightClaims;
  topHosts: TopHostRegistry;
  isVehicleSpace: SpaceCheck;
  vehicleHost: VehicleHostLookup;
}) {
  registerCampTopHosts(deps.topHosts);
  const chairs = new BedrockChairWorld(deps);
  const hitChair = new HitChair(chairs);
  registerChairPlacement(new PlaceChair(chairs));
  registerChairHits(hitChair);
  const tables = new BedrockTableWorld(deps);
  const hitTable = new HitTable(tables);
  registerTable(new PlaceTable(tables), hitTable);
  const pitDeps = { ...deps, firePitCover: new FirePitCover() };
  const firePitWorld = new BedrockFirePitWorld(pitDeps);
  const firePits = {
    place: new PlaceFirePit(firePitWorld),
    toggle: new ToggleFirePit(firePitWorld),
    hit: new HitFirePit(firePitWorld),
  };
  const ovens = new BedrockDutchOvenWorld(pitDeps);
  const dutchOvens = {
    place: new PlaceDutchOven(ovens),
    onFirePit: new PlaceDutchOvenOnFirePit(ovens),
    onTop: new PlaceItemOnTop(ovens, DUTCH_OVEN_ON_TOP),
    toggleLid: new ToggleDutchOvenLid(ovens),
    hit: new HitDutchOven(ovens),
    uncover: new UncoverEmptyFirePits(ovens),
  };
  const gasLanternWorld = new BedrockGasLanternWorld(
    deps,
    createGasLanternLight(deps.lightClaims),
  );
  const placeOvenOnTop = registerDutchOven(
    dutchOvens,
    new HostedItemsGuard(
      [dutchOvenHostedKind(ovens), gasLanternHostedKind(gasLanternWorld)],
      consoleLogger,
    ),
    deps.topHosts,
  );
  registerFirePit(firePits);
  const gasLanterns = {
    place: new PlaceGasLantern(gasLanternWorld),
    onTop: new PlaceItemOnTop(gasLanternWorld, GAS_LANTERN_ON_TOP),
    switchLantern: new SwitchGasLantern(gasLanternWorld),
    hit: new HitGasLantern(gasLanternWorld),
  };
  const placeLanternOnTop = registerGasLantern(
    gasLanterns,
    gasLanternWorld,
    deps.topHosts,
  );
  const placeHostedOnTop: PlaceHostedOnTop = (player, host) =>
    placeLanternOnTop(player, host) || placeOvenOnTop(player, host);

  return {
    pitDeps,
    placeHostedOnTop,
    gasLanternSwitchTarget: gasLanternSwitchTarget(gasLanterns.switchLantern),
    topHosts: deps.topHosts,
    hitChair,
    hitTable,
    ovens,
    gasLanternWorld,
    dutchOvens,
    firePits,
    gasLanterns,
  };
}
