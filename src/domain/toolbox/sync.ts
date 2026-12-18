export type PlayMode = "survival" | "adventure" | "creative" | "spectator";

export type ToolboxChange = "give" | "remove" | "keep";

export function toolboxChange(
  mode: PlayMode,
  toolbox: { carried: boolean; atFeet: boolean },
): ToolboxChange {
  switch (mode) {
    case "survival":
    case "adventure":
      return toolbox.carried || toolbox.atFeet ? "keep" : "give";
    case "creative":
      return toolbox.carried ? "remove" : "keep";
    case "spectator":
      return "keep";
  }
}
