export const GHOST_SHAPES = [
  "cube",
  "bottomHalf",
  "topHalf",
  "panelEdge",
  "panelMiddle",
] as const;
export type GhostShape = (typeof GHOST_SHAPES)[number];
