import type { Cell } from "../../../domain/shared/cells";
import type {
  DimensionId,
  PlayerId,
  VehicleId,
} from "../../../domain/shared/ids";
import type { Ticks } from "../../../domain/shared/ticks";
// Ports the per-tick drive requires from the game; implemented in the infrastructure layer (ADR 0012).
import type { Vec3 } from "../../../domain/shared/vec";
import type { ContactHit, NearbyEntity } from "../../../domain/vehicle/contact";
import type { InputControls } from "../../../domain/vehicle/controls";
import type { CutColumn } from "../../../domain/vehicle/cut";
import type {
  ClearCell,
  DeckSeatSpot,
  Departure,
} from "../../../domain/vehicle/dock/dock";
import type { DockCell, HoldPose } from "../../../domain/vehicle/dock/floor";
import type {
  EngineCommand,
  RestoredValues,
} from "../../../domain/vehicle/drive";
import type { RawInput } from "../../../domain/vehicle/driveInput";
import type { HeldItem, Hint } from "../../../domain/vehicle/hints";
import type { VehicleKind } from "../../../domain/vehicle/kind";
import type { LitCell } from "../../../domain/vehicle/lighting/headlights";
import type { NavDestination } from "../../../domain/vehicle/navigation/destinations";
import type { RadarReport } from "../../../domain/vehicle/navigation/radar";
import type { Pave } from "../../../domain/vehicle/pave";
import type { ChaseCamera } from "../../../domain/vehicle/profile";
import type { RiderProtection } from "../../../domain/vehicle/riderProtection";
import type { SeatAssignment } from "../../../domain/vehicle/seatChoice";
import type { StandInPose } from "../../../domain/vehicle/standIn";
import type { RiderHeld, RiderView } from "../../../domain/vehicle/vehicle";

export interface VehicleSnapshot {
  kind: VehicleKind;
  id: VehicleId;
  location: Vec3;
  yaw: number;
  velocity: Vec3;
  onGround: boolean;
  riders: RiderView[];
  deckSeatInputs: (RawInput | undefined)[];
  /** The player on each deck seat, in deck seat order. */
  deckSeatRiders: (PlayerId | undefined)[];
  restored(): RestoredValues;
  headlights: boolean;
  testInput?: RawInput;
  testHeld?: RiderHeld;
}

export interface UnreadableVehicle {
  readonly id: VehicleId;
  readonly error: unknown;
}

export interface LoadedVehicleReads {
  readonly snapshots: readonly VehicleSnapshot[];
  /** A loaded vehicle whose state threw while being read still counts as present. */
  readonly unreadable: readonly UnreadableVehicle[];
}

export interface LoadedVehicleWorld {
  /** Report individual snapshot failures without aborting the query. */
  loadedVehicles(): LoadedVehicleReads;

  /** Releases world state for vehicles absent from live, once per tick after the vehicles ticked. */
  sweepGone(live: ReadonlySet<VehicleId>): void;

  /**
   * Releases everything the world keeps for a vehicle that is no longer loaded:
   * its light blocks, dock cells, deck seats, seat fillers, stand-in and hold. Every part is attempted
   * even when one fails; the first failure is then thrown.
   */
  releaseVehicle(vehicleId: VehicleId): void;
}

export interface SurroundingsWorld {
  waterAt(vehicleId: VehicleId, offset: Vec3): boolean;
  flowStepAt(vehicleId: VehicleId, offset: Vec3): number | undefined;

  lavaAt(vehicleId: VehicleId, offset: Vec3): boolean;

  solidAt(vehicleId: VehicleId, offset: Vec3): boolean;

  /** See TickContext.blockTypes; world cells, in the vehicle's dimension. */
  blockTypes(
    vehicleId: VehicleId,
    cells: readonly Vec3[],
  ): (string | undefined)[];

  ownsLaidBlock(vehicleId: VehicleId, cell: Cell, typeId: string): boolean;

  nearbyEntities(vehicleId: VehicleId): NearbyEntity[];
}

export interface ImpulseWorld {
  applyMotion(vehicleId: VehicleId, impulse: Vec3, yaw: number): void;

  /** While a pose is set, teleports the vehicle there and clears its velocity every tick instead of applying the impulse. */
  holdAt(vehicleId: VehicleId, pose: HoldPose | undefined): void;

  run(vehicleId: VehicleId, commands: readonly EngineCommand[]): void;

  damage(hit: ContactHit, attackerId: PlayerId | undefined): void;
}

export interface VehicleBlockWorld {
  /** Sets each cell to air if it still holds the type it had at the check. */
  clearBlocks(vehicleId: VehicleId, cells: readonly ClearCell[]): void;

  /** Clears each column in the vehicle's dimension, keeping `KEPT_BLOCKS` and laid blocks; skips columns in unloaded chunks (ADR 0137). */
  cutColumns(vehicleId: VehicleId, columns: readonly CutColumn[]): void;

  /** Called every tick. Clears the shelter for an empty set, lays changed sets immediately and rechecks unchanged sets every 20 ticks (ADR 0270). */
  keepShelter(vehicleId: VehicleId, cells: readonly Cell[]): void;

  /** Lays road blocks; a cell that fails is skipped, and the drive retries on a later tick (ADR 0181). */
  pave(vehicleId: VehicleId, pave: Pave): void;

  /**
   * Keeps exactly these dock cells for the vehicle and clears the ones it laid before.
   */
  layDock(vehicleId: VehicleId, cells: readonly DockCell[]): void;

  /**
   * Keeps light blocks in exactly these cells for the vehicle and clears the
   * ones it lit before.
   */
  shineHeadlights(vehicleId: VehicleId, cells: readonly LitCell[]): void;
}

export interface RiderWorld {
  /**
   * Moves a player who rides nothing to `at`, keeping their view. Leaves them where the
   * engine put them when they or the vehicle are gone, they are dead, in another
   * dimension, more than 6 blocks from the vehicle, or the feet or head cell at `at`
   * is not open (ADR 0109, 0141).
   */
  standRiderAt(vehicleId: VehicleId, playerId: PlayerId, at: Vec3): void;

  keepDeckSeats(
    vehicleId: VehicleId,
    positions: readonly (DeckSeatSpot | undefined)[],
    yaw: number,
  ): void;

  boardDeckRiders(vehicleId: VehicleId): void;

  /**
   * Makes the vehicle's rider list this one: each player at their index, taken off any
   * other mount first, and an invisible seat filler at each undefined index. A player who
   * cannot get in is replaced by a filler, and fillers past the list are removed (ADR 0120).
   */
  keepSeatLayout(vehicleId: VehicleId, layout: SeatAssignment): void;

  /**
   * Keeps exactly one stand-in entity for the vehicle at `pose`, of the type its name and
   * axis give, or removes it when undefined (ADR 0116).
   */
  keepStandIn(vehicleId: VehicleId, pose: StandInPose | undefined): void;

  /**
   * Takes any deck-seat rider the vehicle refused off their deck seat, then seats them
   * and the players standing in the departure's boxes (nearest to the vehicle first),
   * and moves those left without a seat to the exit (ADR 0068, 0095).
   */
  seatStandingPlayers(vehicleId: VehicleId, departure: Departure): void;

  /** Shows the lang key yasu_ride.message.<name> on a player's action bar; does nothing for a missing player. */
  showMessage(playerId: PlayerId, name: string): void;
}

export interface RiderEffectWorld {
  /** Switches a player's view to a third-person camera, or back to their own when undefined (ADR 0028, 0071). */
  setChaseCamera(playerId: PlayerId, camera: ChaseCamera | undefined): void;

  /** Refreshes water breathing; does nothing for a missing player (ADR 0040). */
  giveWaterBreathing(playerId: PlayerId, duration: Ticks): void;

  protect(playerId: PlayerId, protection: RiderProtection): void;
}

export interface RiderPose {
  /** Pose names are entries in the kind profile's table (ADR 0250). */
  play(playerId: PlayerId, pose: string): void;
  /** Ends the pose for a rider who left. */
  clear(playerId: PlayerId): void;
}

export type DriveWorld = LoadedVehicleWorld &
  SurroundingsWorld &
  ImpulseWorld &
  VehicleBlockWorld &
  RiderWorld &
  RiderEffectWorld &
  RiderPose;

export interface HintPlayerView {
  id: PlayerId;
  dimensionId: DimensionId;
  /** Feet. */
  location: Vec3;
  /** Riding any entity, a vehicle, a deck seat or a vanilla mount. */
  riding: boolean;
  held: HeldItem;
  controls: InputControls;
}

export interface HintVehicleView {
  id: VehicleId;
  dimensionId: DimensionId;
  location: Vec3;
}

export interface HintWorld {
  /** Players who can get hints; spectators are left out. */
  hintPlayers(): HintPlayerView[];
  /** The vehicles driven this tick. */
  hintVehicles(): HintVehicleView[];
  /** Shows the lang key yasu_ride.hint.<name> on the action bar; does nothing for a missing player. */
  showHint(playerId: PlayerId, hint: Hint): void;
  /** Empties the action bar; does nothing for a missing player. */
  clearHint(playerId: PlayerId): void;
}

export interface NavWorld {
  dimensionOf(playerId: PlayerId): DimensionId | undefined;
  choose(
    playerId: PlayerId,
    options: readonly NavDestination[],
  ): Promise<NavDestination | undefined>;
  showCreating(playerId: PlayerId, destination: NavDestination): void;
  waitTicks(ticks: Ticks): Promise<void>;
  giveMap(
    playerId: PlayerId,
    destination: NavDestination,
  ): "given" | "nothing" | "unknown";
  showMessage(playerId: PlayerId, name: string): void;
}

export interface RadarWorld {
  position(
    vehicleId: VehicleId,
  ): { dimensionId: DimensionId; location: Vec3 } | undefined;
  mobsNear(
    dimensionId: DimensionId,
    center: Vec3,
    radius: number,
    types: readonly string[],
  ): readonly { typeId: string; location: Vec3 }[];
  isQuiet(playerId: PlayerId): boolean;
  showReport(playerId: PlayerId, report: RadarReport): void;
}
