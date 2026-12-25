import {
  DutchOvenActions,
  dutchOvenHostedKind,
} from "../../../application/camp/dutchOven";
import { FirePitActions } from "../../../application/camp/firePit";
import {
  GasLanternActions,
  gasLanternHostedKind,
} from "../../../application/camp/gasLantern";
import { HitChair } from "../../../application/camp/hitChair";
import { HitTable } from "../../../application/camp/hitTable";
import { PlaceChair } from "../../../application/camp/placeChair";
import { PlaceTable } from "../../../application/camp/placeTable";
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
  const firePits = new FirePitActions(new BedrockFirePitWorld(pitDeps));
  const ovens = new BedrockDutchOvenWorld(pitDeps);
  const dutchOvens = new DutchOvenActions(ovens, DUTCH_OVEN_ON_TOP);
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
  const gasLanterns = new GasLanternActions(
    gasLanternWorld,
    GAS_LANTERN_ON_TOP,
  );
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
    gasLanternSwitchTarget: gasLanternSwitchTarget(gasLanterns),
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
