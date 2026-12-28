import type { BuildFlow } from "../flow/state";

// The preview HUD owns the action bar for dimensions and paste guidance.
const progressByFlow: Record<BuildFlow["kind"], boolean> = {
  idle: true,
  point1: true,
  baseHeight: false,
  selected: true,
  heightStep: false,
  terrainConfirm: true,
  stairAim: true,
  stairContents: true,
  pasteAim: false,
};

export function showsTerrainProgress(state: {
  isInBuildMode: boolean;
  flow: BuildFlow;
}): boolean {
  return state.isInBuildMode && progressByFlow[state.flow.kind];
}
