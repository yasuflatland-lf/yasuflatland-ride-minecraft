import { ticks } from "../shared/ticks";

// Limits the build feature reads (ADR 0178).
export const BUILD_SPEC = Object.freeze({
  ghostLimit: 1_700,
  ghostSpawnsPerTick: 100,
  placerPackListLimit: 40,
  placerListLimit: 40,
  placerAnnouncedListLimit: 100,
  placerNameMaxLength: 128,
  placerMemoryLimit: 64,
  placerAnnouncedMemoryLimit: 400, // four full packs of 100 structures to bound memory use by broken or hostile packs
  placeGap: 2,
  frontLineOutset: 0.25,
  frontLineHeight: 0.1,
  standFootLift: 0.2, // Count paths and soul sand as full blocks underfoot.
  // Type and state reads share the survey budget. Finishing a cell can
  // cost up to two extra state reads.
  // See "Structure survey" in docs/specs/build-tools.md.
  scanCellsPerTick: 1_024,
  scanStateReadCost: 4, // State reads take longer than type reads on the dev BDS.
  placeLiftLimit: 64,
  reach: 64, // blocks along the view ray before an aim counts as air
  // The spike confirmed taps at 3 blocks. Five is an unmeasured starting value
  // pending iPad measurements. Keep it below reach.
  touchTapReach: 5,
  // Bound per-column work so paste previews cannot scan the full world height.
  groundSearchDepth: 64,
  // Cells one ground snap may read; matches the one-tick read bound of copy.
  groundProbeBudget: 32_768,
  // Ticks a preview reuses a snap for an unchanged target box; presses re-probe.
  groundCacheTicks: ticks(20),
  // ADR 0254 leaves room to walk over each tread and the landing.
  stairHeadroom: 3,
  // A held touch repeats itemUse every 4-6 ticks on mobile (ADR 0024).
  pressDebounceTicks: ticks(10),
  // A held itemUse repeats every 4 ticks (ADR 0203 input spike table and ADR 0198 Decision 3).
  tapConfirmQuietTicks: ticks(8),
  pasteRepeatTicks: ticks(10),
  facingMinHorizontal: 1e-3, // excludes near-vertical gaze from facing selection
  // Exceeds held itemUse repeats (4-6 ticks, ADR 0024) but admits taps below 10 ticks.
  rotateDebounceTicks: ticks(7),
  maxVolume: 100_000, // largest selection an edit accepts
  maxCopyVolume: 32_768, // largest selection copy accepts; copy reads in one tick
  fillCommandLimit: 32_768, // blocks per engine fill command
  structureAxisLimit: { x: 64, y: 384, z: 64 } as const, // engine maximum per axis (ADR 0243)
  maxTerrainSide: 32, // longest x or z side a terrain operation accepts (ADR 0233)
  // Waiting jobs sleep between probes to avoid checking unloaded chunks every tick.
  terrainRetryTicks: ticks(20),
  // End after five minutes without a block change so forgotten jobs cannot erase later builds.
  terrainIdleTicks: ticks(6_000),
  terrainProgressTicks: ticks(20),
  blocksPerTick: 4_096, // changes applied per tick across all edit jobs
  undoDepth: 10, // total history entries per player across all kinds
  modeEnterTicks: ticks(6), // ticks to enter build mode (ADR 0178 Decision 3)
  modeLeaveTicks: ticks(6), // ticks to leave build mode (ADR 0178 Decision 3)
  outlineInterval: ticks(10), // ticks between outline redraws
  liveOutlineInterval: ticks(5), // ticks between redraws while the gaze sets the height
  outlineHorizontalSteps: 4, // points per block on the horizontal edges of a box outline
  outlineMaxPoints: 512, // particles per outline
  markerOutset: 0.0625, // blocks (a binary fraction, so offsets stay exact) the marker cube grows past each face so ground-level cells stay visible
  denseOutlinePerBlock: 4, // particles per block on the horizontal edges of a height-step outline
});
