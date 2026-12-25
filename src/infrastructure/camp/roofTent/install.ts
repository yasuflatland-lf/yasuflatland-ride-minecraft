import { system } from "@minecraft/server";
import { EnterRoofTent } from "../../../application/camp/enterRoofTent";
import { FoldRoofTent } from "../../../application/camp/foldRoofTent";
import { LeaveRoofTent } from "../../../application/camp/leaveRoofTent";
import { OpenRoofTentMenu } from "../../../application/camp/openRoofTentMenu";
import { PlaceRoofTent } from "../../../application/camp/placeRoofTent";
import { RoofTentEntry } from "../../../application/camp/roofTentEntry";
import { RoofTentHostGuard } from "../../../application/camp/roofTentHostGuard";
import { RoofTentMenu } from "../../../application/camp/roofTentMenu";
import {
  ClearRoofTentSpawn,
  RoofTentCleanup,
} from "../../../application/camp/roofTentRemoved";
import { SleepInRoofTent } from "../../../application/camp/sleepInRoofTent";
import { WatchRoofTentOccupants } from "../../../application/camp/watchRoofTentOccupants";
import { GiveStarterItem } from "../../../application/shared/giveStarterItem";
import type { SpaceCheck } from "../../../application/shared/ports/space";
import type { VehicleHostLookup } from "../../../application/shared/ports/vehicleHost";
import { Repaint } from "../../../application/shared/repaint";
import type { SleepInBed } from "../../../application/shared/sleepInBed";
import type { RoofTentId } from "../../../domain/camp/ids";
import { ROOF_TENT_SPEC } from "../../../domain/camp/spec";
import type { BedrockBedWorld } from "../../shared/bedrockBedWorld";
import { consoleLogger } from "../../shared/consoleLogger";
import { BedrockVariantPaintWorld } from "../../shared/dyes";
import type { GearOccupancyRegistry } from "../../shared/gearOccupancy";
import {
  BedrockStarterItemWorld,
  registerStarterItem,
} from "../../shared/starterItem";
import { BedrockRoofTentOccupantWorld } from "../bedrock/bedrockRoofTentOccupantWorld";
import { BedrockRoofTentWorld } from "../bedrock/bedrockRoofTentWorld";
import { registerRoofTentEnter } from "../bedrock/handlers/roofTentEnter";
import { registerRoofTentHits } from "../bedrock/handlers/roofTentHits";
import { registerRoofTentLifecycle } from "../bedrock/handlers/roofTentLifecycle";
import { createRoofTentMenu } from "../bedrock/handlers/roofTentMenu";
import { registerRoofTentOccupantCleanup } from "../bedrock/handlers/roofTentOccupantCleanup";
import { registerRoofTentPlacement } from "../bedrock/handlers/roofTentPlacement";
import {
  createEntranceReach,
  createHostedTents,
} from "../bedrock/roofTentAccess";
import { RoofTentHosts } from "../bedrock/roofTentHosts";
import { bedrockRoofTentPlayers } from "../bedrock/roofTentPlayers";
import {
  ROOF_TENT_ITEM,
  ROOF_TENT_STARTER_RECEIVED_PROPERTY,
  ROOF_TENT_TYPE,
} from "../identifiers";

export function installRoofTents(deps: {
  occupancy: GearOccupancyRegistry;
  isVehicleSpace: SpaceCheck;
  isCampSpace: SpaceCheck;
  vehicleHost: VehicleHostLookup;
  beds: BedrockBedWorld;
  sleep: SleepInBed;
}) {
  registerStarterItem(
    new GiveStarterItem(
      new BedrockStarterItemWorld(
        ROOF_TENT_ITEM,
        ROOF_TENT_STARTER_RECEIVED_PROPERTY,
      ),
    ),
  );
  const driverOverrides = new Map<string, string>();
  const roofHosts = new RoofTentHosts(deps.vehicleHost, driverOverrides);
  const roofOccupants = new BedrockRoofTentOccupantWorld(
    roofHosts.lookup,
    deps.isVehicleSpace,
    deps.isCampSpace,
  );
  const leave = new LeaveRoofTent(roofOccupants);
  const cleanup = new RoofTentCleanup(
    roofOccupants,
    leave,
    new ClearRoofTentSpawn(roofOccupants, deps.beds, consoleLogger),
  );
  const roofTents = new BedrockRoofTentWorld({
    occupancy: deps.occupancy,
    isVehicleSpace: deps.isVehicleSpace,
    isCampSpace: deps.isCampSpace,
    spawned: (entity, yaw) => roofOccupants.remember(entity, true, yaw),
    beforeRemove: (id) => cleanup.removed(id),
  });
  const placeRoofTent = new PlaceRoofTent(roofTents, roofHosts.lookup);
  const foldRoofTent = new FoldRoofTent(roofTents);
  const roofGuard = new RoofTentHostGuard(
    roofTents,
    roofHosts.lookup,
    leave,
    consoleLogger,
  );
  const sleep = new SleepInRoofTent(roofOccupants, deps.sleep);

  const watch = new WatchRoofTentOccupants(
    roofOccupants,
    leave,
    bedrockRoofTentPlayers,
    () => roofTents.loaded(),
  );
  registerRoofTentOccupantCleanup(watch);
  const menu = new OpenRoofTentMenu(
    roofOccupants,
    createRoofTentMenu(new RoofTentMenu(roofOccupants, sleep, leave)),
    bedrockRoofTentPlayers,
    (delay, run) => system.runTimeout(run, delay),
  );
  const entry = new RoofTentEntry(
    new EnterRoofTent(roofOccupants),
    watch,
    menu,
    roofOccupants,
    bedrockRoofTentPlayers,
  );
  registerRoofTentEnter(
    entry,
    menu,
    createEntranceReach(roofHosts.lookup),
    createHostedTents(roofHosts.lookup),
  );
  registerRoofTentPlacement(placeRoofTent, roofHosts.lookup);
  registerRoofTentHits(
    foldRoofTent,
    new Repaint(
      new BedrockVariantPaintWorld<RoofTentId>(
        ROOF_TENT_TYPE,
        ROOF_TENT_SPEC.defaultPaint,
      ),
    ),
  );
  registerRoofTentLifecycle(
    roofOccupants,
    roofGuard,
    roofHosts,
    cleanup,
    (id) => roofTents.isRemoving(id),
  );
  return {
    ceilingOwner: roofOccupants.ceilingOwner.bind(roofOccupants),
    roofTents,
    placeRoofTent,
    foldRoofTent,
    roofGuard,
    roofOccupants,
    lookup: roofHosts.lookup,
    driverOverrides,
  };
}
