import { BUILD_SPEC } from "../spec";

const VERSION = 1;

export function parseStructureAnnouncement(
  message: string,
): string[] | undefined {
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

  const names: string[] = [];
  for (const entry of data.ids) {
    if (typeof entry !== "string") continue;
    const name = entry.trim();
    if (name.length > 0 && name.length <= BUILD_SPEC.placerNameMaxLength)
      names.push(name);
  }
  return names;
}
