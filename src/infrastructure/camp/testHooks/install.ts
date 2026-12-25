import type { FoldLegacyTents } from "../../../application/camp/foldLegacyTents";
import type { FoldRoofTent } from "../../../application/camp/foldRoofTent";
import type { HitChair } from "../../../application/camp/hitChair";
import type { HitTable } from "../../../application/camp/hitTable";
import { PitchTent } from "../../../application/camp/pitchTent";
import { PlaceDutchOvenOnFirePit } from "../../../application/camp/placeDutchOvenOnFirePit";
import { PlaceItemOnTop } from "../../../application/camp/placeItemOnTop";
import { PlaceRoofTent } from "../../../application/camp/placeRoofTent";
import type { DutchOvenWorld } from "../../../application/camp/ports/dutchOven";
import type { GasLanternWorld } from "../../../application/camp/ports/gasLantern";
import type { TentWorld } from "../../../application/camp/ports/tent";
import type { RoofTentHostGuard } from "../../../application/camp/roofTentHostGuard";
import type { SwitchLantern } from "../../../application/camp/switchLantern";
import type { TakeDownTent } from "../../../application/camp/takeDownTent";
import type { UseTentFlap } from "../../../application/camp/useTentFlap";
import type { VehicleHostLookup } from "../../../application/shared/ports/vehicleHost";
import type { TopHostRegistry } from "../../shared/gear/tableTop/registry";
import { freeOfCharge } from "../../shared/testHooks/freePayment";
import type { BedrockRoofTentOccupantWorld } from "../bedrock/bedrockRoofTentOccupantWorld";
import type { BedrockRoofTentWorld } from "../bedrock/bedrockRoofTentWorld";
import { DUTCH_OVEN_ON_TOP, GAS_LANTERN_ON_TOP } from "../bedrock/topHosts";
import type { DynamicPropertyTentRegistry } from "../persistence/tentRegistry";
import { registerTestChairHit } from "./chairHit";
import { registerTestDutchOven } from "./dutchOven";
import { registerTestFirePit } from "./firePit";
import { registerTestGasLantern } from "./gasLantern";
import { registerTestGroundGear } from "./groundGear";
import { registerTestRoofTent } from "./roofTent";
import { registerTestTable } from "./table";
import { registerTestTent } from "./tent";
import { registerTestTentFlap } from "./tentFlap";
import { registerTestTentLantern } from "./tentLantern";

export interface CampTestHookParts {
  gear: {
    pitDeps: Parameters<typeof registerTestGroundGear>[0];
    topHosts: TopHostRegistry;
    hitChair: HitChair;
    hitTable: HitTable;
    ovens: DutchOvenWorld;
    gasLanternWorld: GasLanternWorld;
    dutchOvens: Parameters<typeof registerTestDutchOven>[0];
    firePits: Parameters<typeof registerTestFirePit>[0];
    gasLanterns: Parameters<typeof registerTestGasLantern>[0];
  };
  tent: {
    world: TentWorld;
    takeDownTent: TakeDownTent;
    registry: DynamicPropertyTentRegistry;
    foldLegacy: FoldLegacyTents;
    adoptLoaded: () => void;
    useFlap: UseTentFlap;
    lantern: SwitchLantern;
  };
  roof: {
    roofTents: BedrockRoofTentWorld;
    foldRoofTent: FoldRoofTent;
    roofGuard: RoofTentHostGuard;
    roofOccupants: BedrockRoofTentOccupantWorld;
    lookup: VehicleHostLookup;
  };
}

export function installCampTestHooks({
  gear,
  tent,
  roof,
}: CampTestHookParts): void {
  registerTestGroundGear(gear.pitDeps);
  registerTestChairHit(gear.hitChair);
  registerTestTable(gear.hitTable);
  const freeOvens = freeOfCharge(gear.ovens);
  registerTestDutchOven(gear.dutchOvens, gear.topHosts, {
    onFirePit: new PlaceDutchOvenOnFirePit(freeOvens),
    onTop: new PlaceItemOnTop(freeOvens, DUTCH_OVEN_ON_TOP),
  });
  registerTestFirePit(gear.firePits);
  registerTestGasLantern(
    gear.gasLanterns,
    gear.topHosts,
    new PlaceItemOnTop(freeOfCharge(gear.gasLanternWorld), GAS_LANTERN_ON_TOP),
  );
  registerTestTent(
    new PitchTent(freeOfCharge(tent.world)),
    tent.takeDownTent,
    tent.registry,
    tent.foldLegacy,
    tent.adoptLoaded,
  );
  registerTestTentFlap(tent.useFlap);
  registerTestTentLantern(tent.lantern);
  registerTestRoofTent(
    new PlaceRoofTent(freeOfCharge(roof.roofTents), roof.lookup),
    roof.foldRoofTent,
    roof.roofGuard,
    roof.roofOccupants,
    roof.lookup,
  );
}
