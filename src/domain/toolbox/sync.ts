export type PlayMode = "survival" | "adventure" | "creative" | "spectator";

export type ToolboxChange = "give" | "remove" | "keep";

export function toolboxChange(
  mode: PlayMode,
  hasToolbox: boolean,
): ToolboxChange {
  switch (mode) {
    case "survival":
    case "adventure":
      return hasToolbox ? "keep" : "give";
    case "creative":
      return hasToolbox ? "remove" : "keep";
    case "spectator":
      return "keep";
  }
}
