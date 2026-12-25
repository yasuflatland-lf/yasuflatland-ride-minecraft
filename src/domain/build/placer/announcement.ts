import { parseStructureName, type StructureName } from "./structureName";

const VERSION = 1;

export function parseStructureAnnouncement(
  message: string,
): StructureName[] | undefined {
  let data: unknown;
  try {
    data = JSON.parse(message);
  } catch {
    return undefined;
  }
  if (
    typeof data !== "object" ||
    data === null ||
    Array.isArray(data) ||
    !("v" in data) ||
    data.v !== VERSION ||
    !("ids" in data) ||
    !Array.isArray(data.ids)
  )
    return undefined;

  const names: StructureName[] = [];
  for (const entry of data.ids) {
    if (typeof entry !== "string") continue;
    const name = parseStructureName(entry);
    if (name) names.push(name);
  }
  return names;
}
