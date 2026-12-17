export type PlayMode = "survival" | "adventure" | "creative" | "spectator";

export function owesToolbox(mode: PlayMode, hasToolbox: boolean): boolean {
  return !hasToolbox && (mode === "survival" || mode === "adventure");
}
