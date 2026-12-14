import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("declares camper source cube allocations and checks them against the area builders", async () => {
  await python.run(`
import sys
from unittest.mock import patch
sys.path.insert(0, "tools")
from area_budget import AreaOverBudget, check_allocation, collect_assemblies, load_areas

areas = load_areas("camper_", ("fridge", "front", "cab_seats", "shower", "cab"))
assert collect_assemblies(areas, "camper") == {"front_panels": 4, "cab_seats_back_rim": 24}

counts = {}
for name, module in areas.items():
    assert type(module.ALLOCATION) is int, name
    assert isinstance(module.ASSEMBLIES, dict), name
    counts[name] = sum(len(cubes) for cubes in module.build().values())
    if name not in ("fridge", "front", "cab_seats", "shower"):
        assert counts[name] == module.ALLOCATION, (name, counts[name], module.ALLOCATION)
check_allocation(counts, areas, "camper")

with patch.object(areas["fridge"], "ALLOCATION", counts["fridge"] - 1):
    try:
        check_allocation(counts, areas, "camper")
    except AreaOverBudget as error:
        assert str(error).startswith("camper area fridge built ")
    else:
        raise AssertionError("Accepted a camper area over its allocation")
`);
});
