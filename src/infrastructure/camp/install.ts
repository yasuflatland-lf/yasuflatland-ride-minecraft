import type { SpaceCheck } from "../../application/shared/ports/space";
import type { VehicleHostLookup } from "../../application/shared/ports/vehicleHost";
import { SleepInBed } from "../../application/shared/sleepInBed";
import { BedrockBedWorld } from "../shared/bedrockBedWorld";
import { playerById } from "../shared/engine/players";
import type { GearOccupancyRegistry } from "../shared/gear/gearOccupancy";
import type { TopHostRegistry } from "../shared/gear/tableTop/registry";
import type { LightClaims } from "../shared/laid/lightClaims";
import { campGearSource } from "./bedrock/campGearCells";
import { installCampGear } from "./gear/install";
import { installRoofTents } from "./roofTent/install";
import { createTents, installTents } from "./tent/install";
import { installCampTestHooks } from "./testHooks/install";

/**
 * `isVehicleSpace` comes from the vehicle feature through bootstrap, since camp
 * cannot import it, and `switchTargets` goes back through it to the vehicles'
 * switch router (ADR 0046).
 */
export function installCamp(deps: {
  occupancy: GearOccupancyRegistry;
  lightClaims: LightClaims;
  topHosts: TopHostRegistry;
  isVehicleSpace: SpaceCheck;
  vehicleHost: VehicleHostLookup;
}) {
  const gear = installCampGear(deps);
  const beds = new BedrockBedWorld({ player: playerById });
  const sleep = new SleepInBed(beds);
  const tents = createTents(deps);
  // Pitched tents reserve camp space independently of gear occupancy (ADR 0129).
  const isCampSpace: SpaceCheck = (d, c) => tents.world.isCampSpace(d, c);
  const roof = installRoofTents({ ...deps, isCampSpace, beds, sleep });
  deps.occupancy.register(campGearSource(roof.roofTents));
  const tent = installTents(tents, {
    sleep,
    laterLaidBlockOwners: [roof.ceilingOwner],
  });
  if (__TEST_HOOKS__) installCampTestHooks({ gear, tent, roof });
  return {
    isCampSpace,
    placeHostedOnTop: gear.placeHostedOnTop,
    switchTargets: [tent.lanternSwitchTarget, gear.gasLanternSwitchTarget],
  };
}
