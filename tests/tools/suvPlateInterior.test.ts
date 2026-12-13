import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

const interior = `
import hashlib, json, sys
from pathlib import Path
sys.path.insert(0, "tools")
import plate_kit
import suv_plate_interior as interior
from suv_plate_model import SuvKit, _forward_depth
kit = SuvKit().area("interior")
interior.build(kit)
cubes, tags = kit.cubes, kit.tags

`;

it("matches the frozen interior plates, texture bytes and tags", async () => {
  const hashes = JSON.parse(
    await worker.run(
      interior +
        `
generated = plate_kit.to_json(cubes)["cubes"]
# Restore the prototype's reversed depth and texture U for the frozen comparison.
mirrored = {79, 80, 106, 107, 125, 131}
records = plate_kit.to_json([_forward_depth(c) if i in mirrored else c for i,c in enumerate(cubes)])["cubes"]
metadata = [dict(area=t.area, region=t.region, density=t.density, **{"pass":t.pass_}) for t in tags]
# The full prototype is private. CI pins the same loaded interior records independently of other areas.
folder = Path("spike/suv-plates/frozen-interior")
if folder.exists():
    raw = (folder/"cubes.json").read_bytes()
    assert hashlib.sha256(raw).hexdigest() == "361469d03c34f8679450d826a8471755aefd70883c32fcc392853d0084e15e16"
    source = json.loads(raw)["cubes"]
    labels = json.loads((folder/"tags.json").read_text())
    assert len(source) == len(labels)
    assert list(zip(records, metadata)) == [(c,t) for c,t in zip(source, labels) if t["area"] == "interior"]
def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",",":")).encode()).hexdigest()
print(json.dumps([len(records), len(metadata), digest(generated), digest(records), digest(metadata)]))
`,
    ),
  );
  expect(hashes).toEqual([
    189,
    189,
    "9e2315729d8bcf8732fb96641b6407781470fa78e8b1dac598250887bcfa3d5a",
    "0a7a13861391939db88d78590092606a331ac55796d1adf19651fa47fdc2051a",
    "1b931b07795495070d420ea88e7793ee71dee9cf10198bb8149c03852ba9894f",
  ]);
});

it("registers compound rotations before pass splitting", async () => {
  const counts = JSON.parse(
    await worker.run(
      interior +
        `
import suv_plate_export as export
grouped = [export.plate_export.source_cube(c)._replace(group=t.assembly) for c,t in zip(cubes,tags)]
export.passes.check_assemblies(grouped, interior.ASSEMBLIES, frame=export.FRAME)
print(json.dumps(interior.ASSEMBLIES))
`,
    ),
  );
  expect(counts).toEqual({
    interior_bucket: 23,
    interior_bench: 29,
    interior_cage: 15,
    interior_front_card: 5,
    interior_rear_card: 9,
    interior_dash: 7,
    interior_steering: 16,
    interior_console: 4,
  });
});

it("keeps seated heads under the lining and the driver's eye above the dashboard", async () => {
  await worker.run(
    interior +
      `
from suv_plate_dims import roof, ROOF_LINING_DROP, CUSHION_Y
geometry = json.loads(Path("packs/yasu_ride_test_rp/models/entity/yasu_ride_test/suv_plate.geo.json").read_text())
seats = {b["name"]: b["locators"][b["name"]] for b in geometry["minecraft:geometry"][0]["bones"]
         if b["name"].startswith("seat_")}
assert seats == {"seat_0": [-7.3,12.8,-2.4], "seat_1": [7.3,12.8,-2.4],
                 "seat_2": [-6.6,12.8,17.8], "seat_3": [6.6,12.8,17.8]}
# Same seated origin, grown head and clearance as tests/packs/model.test.ts.
for x,y,z in seats.values():
    head = y + (24 + 8 + 0.5) * 0.9375 - 0.4 * 16
    forward = z - (4 + 0.5) * 0.9375 - 0.5
    assert head + 0.5 <= roof(forward) - ROOF_LINING_DROP - 0.06
    assert abs(CUSHION_Y - (y - 6.4 + 11.25 - 1.875 + 0.3)) < 1e-6
driver, height, _ = seats["seat_0"]
def top(c):
    return c.center[1] + sum(abs(axis[1]) * width / 2 for axis,width in zip(c.basis,c.size))
assert height + (1.62 - 0.4) * 16 > max(top(c) for c,t in zip(cubes,tags) if t.assembly == "interior_dash")
wheel = next(c for c,t in zip(cubes,tags) if t.region == "interior.steering.spokes")
assert abs(wheel.center[0] + driver) < 1e-6
pads = [c for c,t in zip(cubes,tags) if t.region.endswith(".base2")]
assert len(pads) == 4 and all(abs(c.center[1] - CUSHION_Y) < 1e-6 for c in pads)
`,
  );
});

it("mounts each mirrored card on its moving door and shares its trim", async () => {
  await worker.run(
    interior +
      `
from collections import Counter
cards = [(c,t) for c,t in zip(cubes,tags) if t.assembly.endswith("_card")]
assert Counter(c.group for c,t in cards) == {"door_fl":5, "door_fr":5, "door_rl":6, "door_rr":6}
for c,t in cards:
    assert (c.center[0] < 0) == c.group.endswith("l")
    assert (t.assembly == "interior_front_card") == c.group.startswith("door_f")
    assert sum(other == t and mate.tex == c.tex for mate,other in cards) == 2
`,
  );
});
