// Feature composition root (ADR 0046).
// Only here may one feature's output reach another, in both directions (ADR 0122, 0129).

import { stockOf } from "../domain/toolbox/stock";
import { excludedEntityType } from "./build/excludedEntityType";
import { TOOLBOX_BUILD_ITEMS } from "./build/identifiers";
import { installBuild } from "./build/install";
import { installBuildTestHooks } from "./build/testHooks/install";
import { installCamp } from "./camp/install";
import { installCampTestHooks } from "./camp/testHooks/install";
import { installResort } from "./resort/install";
import { installResortTestHooks } from "./resort/testHooks/install";
import { GearOccupancyRegistry } from "./shared/gearOccupancy";
import { NAMESPACE } from "./shared/identifiers";
import { LightClaims } from "./shared/lightClaims";
import { TopHostRegistry } from "./shared/tableTop/registry";
import { installToolbox } from "./toolbox/install";
import {
  TOOLBOX_EQUIPMENT_ITEMS,
  TOOLBOX_VEHICLE_ITEMS,
} from "./vehicle/bedrock/identifiers";
import { installVehicles } from "./vehicle/install";
import {
  WARP_BLOCK_MENU_ENTRY,
  WARP_BLOCK_TYPE,
  WARP_TOOL_TYPE,
} from "./warp/identifiers";
import { installWarp } from "./warp/install";

export function bootstrap(): void {
  const occupancy = new GearOccupancyRegistry();
  const topHosts = new TopHostRegistry();
  const lightClaims = new LightClaims();
  // Camp installs second, so the vehicles read its space through this reference.
  // No event or tick runs before bootstrap returns, so nothing reads it unset (ADR 0129).
  let camp: ReturnType<typeof installCamp> | undefined;
  const vehicles = installVehicles({
    lightClaims,
    isCampSpace: (dimensionId, cell) =>
      camp?.isCampSpace(dimensionId, cell) ?? false,
    // The router asks the vehicle target first, then the tent lantern, then the Gas Lantern.
    laterSwitchTargets: () => camp?.switchTargets ?? [],
  });
  camp = installCamp({
    lightClaims,
    topHosts,
    occupancy,
    isVehicleSpace: vehicles.isVehicleSpace,
    vehicleHost: vehicles.vehicleHost,
  });
  const resort = installResort({
    topHosts,
    occupancy,
    isVehicleSpace: vehicles.isVehicleSpace,
    isCampSpace: camp.isCampSpace,
    placeHostedOnTop: camp.placeHostedOnTop,
  });
  const build = installBuild({
    isExcludedEntityType: excludedEntityType(vehicles.isFleetEntityType),
    isProtected: (d, c) =>
      vehicles.isVehicleSpace(d, c) || camp.isCampSpace(d, c),
    // Only a player's placement registers a warp point, so Copy must not
    // duplicate the block (docs/specs/warp.md, Registration).
    uncopyableBlockTypes: [WARP_BLOCK_TYPE],
  });
  if (__TEST_HOOKS__) {
    installBuildTestHooks(build);
    installResortTestHooks(resort);
    installCampTestHooks(camp);
  }
  installWarp();
  installToolbox({
    entries: { [WARP_BLOCK_TYPE]: WARP_BLOCK_MENU_ENTRY },
    stock: stockOf({
      vehicles: TOOLBOX_VEHICLE_ITEMS,
      building: TOOLBOX_BUILD_ITEMS,
      warpTool: WARP_TOOL_TYPE,
      warpBlock: WARP_BLOCK_TYPE,
      equipment: TOOLBOX_EQUIPMENT_ITEMS,
    }),
  });
  console.warn(`[${NAMESPACE}] loaded`);
}
