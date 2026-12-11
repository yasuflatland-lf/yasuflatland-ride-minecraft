import { execFileSync } from "node:child_process";
import { it } from "vitest";

it("maps both corner lamps and the centre brake plate with their frozen regions", () => {
  execFileSync("python3", [
    "-I",
    "-c",
    `import sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
snapshot = load_tool('suv_snapshot')
bones = load_tool('suv_bones')
parts = bones.assign(snapshot.load())['tail_lights']
assert len(parts) == 3
faces = [f for part in parts for f in part.faces if f]
assert {f.map for f in faces} == bones.TAIL_LENS_REGIONS
assert all(f.face == 'pz' and f.emissive > 0 for f in faces)
assert sum(part.size[0] > 4 * part.size[1] for part in parts) == 1
`,
  ]);
});
