import { execFileSync } from "node:child_process";

const suvRoofTentHost: {
  half_width: number;
  half_depth: number;
  shell_half_width: number;
  hardtop_center_z: number;
} = JSON.parse(
  execFileSync(
    "python3",
    [
      "-I",
      "-c",
      `
import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
print(json.dumps(load_tool('gen_roof_tent').SUV_HOST._asdict()))
`,
    ],
    { encoding: "utf8" },
  ),
);

export const SUV_PACK_CONTRACT = {
  roofTentShellHalfWidth: suvRoofTentHost.shell_half_width / 16,
  roofTentHardtopHalfWidth: suvRoofTentHost.half_width / 16,
  roofTentHardtopHalfDepth: suvRoofTentHost.half_depth / 16,
  roofTentHardtopCenterZ: suvRoofTentHost.hardtop_center_z / 16,
} as const;

export const CAMPER_PACK_CONTRACT = {
  bumperBoxY: 0.5,
  hiddenHitboxSize: 0.1,
} as const;

export const TENT_PACK_CONTRACT = {
  ceilingLight: 4,
  lanternLight: 15,
  tarpHalfWidth: 3.5,
  tarpTop: 3,
} as const;

export const ROOF_TENT_PACK_CONTRACT = {
  // The 0.35-block offset follows Java's ridingOffset convention. Bedrock's offset is unmeasured.
  seatRiderOffset: 0.35,
  standingEyeHeight: 1.62,
  eyeBelowRidge: 0.2,
  groundShellRidge: 19 / 16,
} as const;

export const BULLDOZER_PACK_CONTRACT = {
  monitorGroup: "yasu_build:building_tools",
} as const;

export const SPORTSBOAT_PACK_CONTRACT = {
  monitorGroup: "yasu_ride:sportsboat_equipment",
} as const;
