import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

const setup = `
import json, sys
from pathlib import Path
sys.path.insert(0, "tools")
import plate_kit
import suv_plate_interior as interior
from suv_plate_model import SuvKit
`;

const interior =
  setup +
  `
kit = SuvKit().area("interior")
interior.build(kit)
cubes, tags = kit.cubes, kit.tags
`;

const components = `
from importlib import import_module
names = "seats cage cards dash cluster center steering console".split()
modules = [import_module("suv_plate_" + name) for name in names]
`;

it("interleaves the 219 component records in the original cabin order", async () => {
  await worker.run(
    interior +
      components +
      `
def records(kit):
    return list(zip(plate_kit.to_json(kit.cubes)["cubes"], kit.tags, strict=True))

def build(module):
    part = SuvKit().area("interior")
    module.build(part)
    return records(part)

seats, cage, cards, dash, cluster, center, steering, console = map(build, modules)
left = seats[:49] + cage[:7] + cards[:11]
right = seats[49:] + cage[7:14] + cards[11:]
assert len(cubes) == 219
assert records(kit) == left + right + cage[14:] + dash + cluster + center + steering + console
`,
  );
});

it("shares the windscreen opening with its seal", async () => {
  await worker.run(
    setup +
      `
from suv_plate_dims import SCREEN_APERTURE, SCREEN_SEAL
assert SCREEN_SEAL == SCREEN_APERTURE
`,
  );
});

it("keeps component imports independent", async () => {
  await worker.run(
    setup +
      components +
      `
import ast
for module in modules:
    tree = ast.parse(Path(module.__file__).read_text())
    imports = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imports.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            imports.add(node.module or "")
            imports.update(alias.name for alias in node.names)
    forbidden = {other.__name__ for other in modules if other != module}
    for name in imports:
        assert not forbidden.intersection(name.split(".")), (module.__name__, name)
`,
  );
});

it("limits each component to its own cockpit zones", async () => {
  await worker.run(
    setup +
      components +
      `
import ast
import suv_plate_cockpit as cockpit
owned = {
    "center": {"SCREEN", "SLOT_VENT", "CLIMATE", "SWITCHES"},
    "cluster": {"CLUSTER"},
    "dash": {"START_BUTTON", "DASH_FACE"},
}
zones = {key for key, value in vars(cockpit).items() if isinstance(value, cockpit.Zone)}
assert zones == set().union(*owned.values()), zones
for name, module in zip(names, modules, strict=True):
    nodes = list(ast.walk(ast.parse(Path(module.__file__).read_text())))
    aliases = {a.asname or a.name for n in nodes if isinstance(n, ast.Import)
               for a in n.names if a.name == cockpit.__name__}
    used = {a.name for n in nodes if isinstance(n, ast.ImportFrom)
            and n.module == cockpit.__name__ for a in n.names}
    used.update(n.attr for n in nodes if isinstance(n, ast.Attribute)
                and isinstance(n.value, ast.Name) and n.value.id in aliases)
    forbidden = used - {"Zone", "DASH_FACE_Z"} - owned.get(name, set())
    assert not forbidden, (module.__name__, forbidden)
`,
  );
});

it("combines the component budgets and assembly registrations", async () => {
  await worker.run(
    setup +
      components +
      `
assert sum(m.ALLOCATION for m in modules) <= interior.ALLOCATION == 250
assert interior.ASSEMBLIES == {key: count for m in modules for key, count in m.ASSEMBLIES.items()}
`,
  );
});

it("registers compound rotations before pass splitting", async () => {
  await worker.run(
    interior +
      `
import suv_plate_export as export
grouped = [export.plate_export.source_cube(c)._replace(group=t.assembly) for c,t in zip(cubes,tags)]
export.passes.check_assemblies(grouped, interior.ASSEMBLIES, frame=export.FRAME)
`,
  );
});

it("keeps seated heads under the lining and the driver's eye above the dashboard", async () => {
  await worker.run(
    interior +
      `
from suv_plate_dims import roof, ROOF_LINING_DROP, CUSHION_Y
geometry = json.loads(Path("packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json").read_text())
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
assert height + (1.62 - 0.4) * 16 > max(top(c) for c,t in zip(cubes,tags) if t.assembly in {"interior_dash", "interior_cluster", "interior_center"})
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
