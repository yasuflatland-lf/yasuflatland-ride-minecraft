// Keep the build namespace local: warp cannot import build (ADR 0046, 0178).
const WARP_NAMESPACE = "yasu_build";
const warpId = (name: string): string => `${WARP_NAMESPACE}:${name}`;

export const WARP_BLOCK_TYPE = warpId("warp_block");
export const WARP_BLOCK_MENU_ENTRY = {
  textKey: `tile.${WARP_BLOCK_TYPE}.name`,
  iconPath: "textures/blocks/yasu_build/warp_block_top",
} as const;
export const WARP_TOOL_TYPE = warpId("warp_tool");
export const WARP_BLOCK_COMPONENT = warpId("warp_block");

export type WarpRegistryBank = 0 | 1;

const registryPrefix = warpId("warp_registry:");
export const WARP_REGISTRY_COUNT = `${registryPrefix}count`;
export const warpRegistryChunkKey = (
  bank: WarpRegistryBank,
  index: number,
): string => `${registryPrefix}${bank}:${index}`;

export function parseWarpRegistryChunkKey(
  id: string,
): { bank: WarpRegistryBank; index: number } | undefined {
  if (!id.startsWith(registryPrefix)) return undefined;
  const match = /^([01]):(0|[1-9]\d*)$/.exec(id.slice(registryPrefix.length));
  if (!match) return undefined;
  return { bank: match[1] === "1" ? 1 : 0, index: Number(match[2]) };
}
