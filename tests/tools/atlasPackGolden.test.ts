import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("preserves uncached atlas sizes, origins and failures across refactors", async () => {
  const digest = await python.run(`import hashlib, json, os, random, sys
from unittest.mock import patch
sys.path.insert(0, 'tools')
from tool_loader import load_tool
m = load_tool('atlas_pack')

rng = random.Random(20261213)
requests = []
for _ in range(24):
    n = rng.randint(2, 24)
    sizes = tuple(m.Size(rng.randint(1, 48), rng.randint(1, 48)) for _ in range(n))
    gutter = rng.randint(0, 2)
    max_side = rng.choice([None, 128, 256])
    requests.append(m.PackRequest(sizes, gutter, max_side))
for n in (257, 300):
    sizes = tuple(m.Size(rng.choice((2, 4, 6, 8, 12)), rng.choice((2, 4, 6, 8, 12))) for _ in range(n))
    requests.append(m.PackRequest(sizes, 2, 512))
requests.append(m.PackRequest((m.Size(17, 1),), 0, 16))
results = []
with patch.dict(os.environ, YASU_ATLAS_PACK_CACHE='0'):
    for request in requests:
        try:
            packed = m.search(request)
            results.append([packed.size, packed.origins])
        except ValueError:
            results.append(None)
digest = hashlib.sha256(json.dumps(results, separators=(",", ":")).encode()).hexdigest()
print(digest)`);
  expect(digest.trim()).toBe(
    "7b4da2f579ab2cca1782d1ffd7491367e5ce66280700f26f278b69fc40acfe0c",
  );
});
