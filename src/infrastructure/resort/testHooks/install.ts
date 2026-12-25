import type { ShowStates } from "../../../application/resort/showStates";
import type { SwitchBeachChairForm } from "../../../application/resort/switchBeachChairForm";
import type { TakeBackBeachChair } from "../../../application/resort/takeBackBeachChair";
import type { TakeBackFurniture } from "../../../application/resort/takeBackFurniture";
import type { TakeBackParasol } from "../../../application/resort/takeBackParasol";
import type { UseWashstand } from "../../../application/resort/useWashstand";
import type { SpaceCheck } from "../../../application/shared/ports/space";
import type { TopHostRegistry } from "../../shared/gear/tableTop/registry";
import type { BedrockBeachChairWorld } from "../bedrock/bedrockBeachChairWorld";
import type { BedrockFurnitureWorld } from "../bedrock/bedrockFurnitureWorld";
import type { BedrockParasolWorld } from "../bedrock/bedrockParasolWorld";
import type { BedrockShowSound } from "../bedrock/bedrockShowSound";
import type { BedrockWashstandWorld } from "../bedrock/bedrockWashstandWorld";
import { registerTestBeachChair } from "./testBeachChair";
import { registerTestFurniture } from "./testFurniture";
import { registerTestParasol } from "./testParasol";
import { registerTestToilet } from "./testToilet";
import { registerTestWashstand } from "./testWashstand";

export interface ResortTestHookParts {
  deps: {
    topHosts: TopHostRegistry;
    isVehicleSpace: SpaceCheck;
    isCampSpace: SpaceCheck;
  };
  furniture: BedrockFurnitureWorld;
  takeFurniture: TakeBackFurniture;
  states: ShowStates;
  sound: BedrockShowSound;
  washstand: BedrockWashstandWorld;
  useWashstand: UseWashstand;
  chair: BedrockBeachChairWorld;
  takeChair: TakeBackBeachChair;
  form: SwitchBeachChairForm;
  parasol: BedrockParasolWorld;
  takeBackParasol: TakeBackParasol;
}

export function installResortTestHooks(parts: ResortTestHookParts): void {
  registerTestFurniture(parts.furniture, parts.takeFurniture, parts.deps);
  registerTestToilet(parts.states, parts.sound, parts.deps);
  registerTestWashstand(parts.washstand, parts.useWashstand);
  registerTestBeachChair(parts.chair, parts.takeChair, parts.deps, parts.form);
  registerTestParasol(parts.parasol, parts.takeBackParasol, parts.deps);
}
