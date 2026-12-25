import type { RawInput } from "../../../domain/vehicle/driveInput";
import type { VehicleRepository } from "../../../domain/vehicle/vehicleRepository";
import type { EntityIndex } from "../bedrock/entityIndex";
import { registerTestBoost } from "./testBoost";
import { registerTestBoostCrew } from "./testBoostCrew";
import { registerTestEquipment } from "./testEquipment";
import { registerTestHeldItem } from "./testHeldItem";
import { registerTestInput } from "./testInput";
import { registerTestNav } from "./testNav";
import { registerTestNavMap } from "./testNavMap";
import { registerTestRadar } from "./testRadar";
import type { VehicleTestStore } from "./vehicleTestStore";

interface VehicleTestHookParts {
  repo: VehicleRepository;
  index: EntityIndex;
  registerKindTestHooks: () => void;
  testInputs: VehicleTestStore<RawInput>;
  testHeldItems: VehicleTestStore<string>;
}

export function installVehicleTestHooks(parts: VehicleTestHookParts): void {
  parts.registerKindTestHooks();
  registerTestBoost(parts.repo);
  registerTestRadar(parts.repo, parts.index);
  registerTestBoostCrew(parts.repo);
  registerTestEquipment(parts.repo);
  registerTestInput(parts.testInputs);
  registerTestHeldItem(parts.testHeldItems);
  registerTestNav(parts.repo);
  registerTestNavMap();
}
