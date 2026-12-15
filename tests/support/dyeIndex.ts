import { afterAll } from "vitest";
import { startPythonWorker } from "./pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

export async function loadDyeIndex(): Promise<Record<string, number>> {
  return JSON.parse(
    await worker.run(`import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
print(json.dumps({d.name: d.index for d in load_tool('dye_palette').DYES}))`),
  );
}
