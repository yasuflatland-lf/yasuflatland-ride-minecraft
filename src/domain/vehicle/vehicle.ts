// Aggregate for one vehicle: wires its drive to its seating and cooldowns.

import type { Cell } from "../shared/cells";
import { Debounce } from "../shared/debounce";
import type { PlayerId, VehicleId } from "../shared/ids";
import { isDyeable } from "../shared/paint";
import { forward, type Vec2, type Vec3 } from "../shared/vec";
import { BOOST_CONTROL } from "./boost";
import type { CapabilityKey } from "./capability";
import type { ContactHit, NearbyEntity } from "./contact";
import type { InputControls } from "./controls";
import { Crew } from "./crew";
import type { CutColumn } from "./cut";
import type { ClearCell, Departure, Dock } from "./dock/dock";
import type {
  Drive,
  DriveStep,
  EngineCommand,
  RiderState,
  TickContext,
} from "./drive";
import type { RawInput } from "./driveInput";
import {
  type EquipmentSwitch,
  EquipmentSwitchboard,
} from "./equipment/equipment";
import {
  type HeldItem,
  type Hint,
  type HintName,
  hintAt,
  zoneOf,
} from "./hints";
import type { VehicleKind } from "./kind";
import {
  headlightCells as cellsLitFrom,
  type LitCell,
} from "./lighting/headlights";
import { CabMonitor } from "./monitor/monitor";
import { occupantsOf } from "./occupants";
import type { Pave } from "./pave";
import { type ChaseCamera, contactBody, type VehicleProfile } from "./profile";
import { RamSensor } from "./ram";
import { selectRepels } from "./repel";
import { type RiderPoseCommand, RiderPoseState } from "./riderPose";
import type { SeatAssignment } from "./seatChoice";
import type { SeatLeaver } from "./seating";
import {
  DRIVER_SEAT,
  type EngineSlot,
  seatIndex,
  seatWorldPositions,
  toLocal,
} from "./seats";
import { shelterCells } from "./shelter";
import { SPEC } from "./spec";
import { StandInKeeper, type StandInPose } from "./standIn";

/** What a rider holds, read once per tick. The tool is the bare yasu_ride item ID for the monitor (ADR 0139); the block is the namespaced block the item places as itself (ADR 0181). Either may be absent. */
export interface RiderHeld {
  readonly tool?: string;
  readonly block?: string;
}

export interface RiderView {
  readonly id: PlayerId;
  readonly offset: Vec2;
  readonly yaw: number;
  readonly raw: RawInput;
  /** The rider's index in the engine's rider list, which is the seat it puts them in (ADR 0019). */
  readonly slot: EngineSlot;
  /** Read only for kinds with a cab monitor (ADR 0139); its block feeds TickContext.heldBlock (ADR 0181). */
  readonly held?: RiderHeld;
}

export interface VehicleTickInput extends Omit<TickContext, "heldBlock"> {
  headlights: boolean;
  riders: readonly RiderView[];
  /** Input used only when there is no driver (for in-game tests). */
  testInput?: RawInput;
  /** Held item used only when there is no driver (for in-game tests, ADR 0139). */
  testHeld?: RiderHeld;
  reboardDeckRiders?: boolean;
  /** The player on each deck seat, in deck seat order (ADR 0063, 0120). */
  deckSeatRiders?: readonly (PlayerId | undefined)[];
  /** Queried lazily at most once per tick (ADR 0083). */
  nearby(): readonly NearbyEntity[];
}

/** A player who left a seat with an exit this tick, and the world point to put them (ADR 0141). */
export interface SeatExit {
  readonly playerId: PlayerId;
  readonly at: Vec3;
}

/**
 * The outcome of one vehicle tick.
 * @see [DRIVE_STEPS](../../application/vehicle/driveSteps/order.ts) for world-call order after `sendStepCommands`.
 */
export interface TickOutcome {
  headlights: readonly LitCell[];
  dock?: Dock;
  clear: readonly ClearCell[];
  cut: readonly CutColumn[];
  shelter: readonly Cell[];
  pave?: Pave;
  message?: string;
  depart?: Departure;
  /** The rider list to keep, for a kind whose players choose their seat; undefined otherwise (ADR 0120). */
  seatLayout?: SeatAssignment;
  boardDeckRiders: boolean;
  impulse: Vec3;
  yaw: number;
  /** Where the kind's stand-in stands; undefined for a kind without one (ADR 0116). */
  standIn?: StandInPose;
  occupied: ReadonlySet<PlayerId>;
  hits: ContactHit[];
  driverId?: PlayerId;
  stepCommands: readonly EngineCommand[];
  /** Own riders' pose changes and refreshes, applied after stepCommands within the resync boundary (ADR 0250). */
  riderPoses: readonly RiderPoseCommand[];
  finalCommands: readonly EngineCommand[];
  exits: readonly SeatExit[];
  riders: RiderState;
}

export class Vehicle {
  private crew: Crew;
  private readonly riderPoses = new RiderPoseState();
  private readonly equipment: EquipmentSwitchboard;
  private readonly monitor: CabMonitor;
  private readonly ram: RamSensor;
  private readonly standIn: StandInKeeper | undefined;
  private headlights: boolean | undefined;
  private readonly switchCooldown = new Debounce(SPEC.headlightSwitchCooldown);
  private readonly boosterCooldown = new Debounce(SPEC.boosterSwitchCooldown);
  /** As of the last tick: held in place (ADR 0063, 0068), and nobody in the driver's seat or its deck seat. */
  private held = false;
  private driverSeatFree = true;
  /** The held vehicle's wheel deck seat rider when the profile enables headlights there (ADR 0149). */
  private deckDriverId: PlayerId | undefined;

  /** Called only by kinds/index.ts, which picks the drive for the kind. */
  constructor(
    readonly id: VehicleId,
    private readonly profile: VehicleProfile,
    private readonly drive: Drive,
  ) {
    this.crew = new Crew(profile);
    this.equipment = new EquipmentSwitchboard(
      profile.equipment,
      drive.equipment,
    );
    this.monitor = new CabMonitor(profile.equipment, (item) => {
      const equipmentSwitch = profile.equipment?.switches.find(
        (entry) => entry.item === item,
      );
      return equipmentSwitch && this.equipment.equipmentState(equipmentSwitch);
    });
    this.ram = new RamSensor(profile);
    this.standIn = profile.standIn
      ? new StandInKeeper(profile.standIn)
      : undefined;
  }

  /**
   * Rebuilds a vehicle whose aggregate was lost (e.g. after `/reload`) with the
   * riders already aboard seated, so the first tick does not treat the current
   * driver as newly mounted, which would snap the heading to the driver's view.
   * Called only by kinds/index.ts. `yaw` is the entity's heading as read,
   * before the drive normalizes it.
   */
  static withRidersAboard(
    id: VehicleId,
    profile: VehicleProfile,
    drive: Drive,
    riders: readonly RiderView[],
    yaw: number,
  ): Vehicle {
    const vehicle = new Vehicle(id, profile, drive);
    vehicle.crew = Crew.restore(profile, riders, forward(yaw));
    return vehicle;
  }

  get kind(): VehicleKind {
    return this.profile.kind;
  }

  get driverId(): PlayerId | undefined {
    return this.crew.driver;
  }

  get riderIds(): readonly PlayerId[] {
    return [...this.crew.riders()];
  }

  isRider(playerId: PlayerId): boolean {
    return this.crew.riders().has(playerId);
  }

  get speed(): number {
    return this.drive.speed;
  }

  get yaw(): number {
    return this.drive.yaw;
  }

  /** Cells the headlights light with the vehicle at `location`, along its current heading (ADR 0020). */
  private headlightCells(location: Vec3): LitCell[] {
    return cellsLitFrom(location, this.drive.yaw, this.profile.beams);
  }

  /** The camera this kind gives riders while the drive asks for third person: in flight and in submarine form (ADR 0028, 0040, 0071). */
  get chaseCamera(): ChaseCamera {
    return this.profile.chaseCamera;
  }

  /** Whether this kind shows hints to players on foot (ADR 0086). */
  get showsHints(): boolean {
    return this.profile.hints !== undefined;
  }

  /**
   * The hint for a player on foot whose feet are `offset` from the vehicle's location.
   * A hint already shown to them (`current`) keeps showing up to SPEC.hintExitMargin
   * past the edges of its own zone, so standing on the edge does not flicker. A new
   * hint is picked with the zones at their narrow edges (ADR 0086, issue #355).
   */
  hint(
    offset: Vec3,
    held: HeldItem,
    controls: InputControls,
    current?: HintName,
  ): Hint | undefined {
    const view = {
      kind: this.kind,
      offset,
      yaw: this.drive.yaw,
      isHeld: this.held,
      driverSeatFree: this.driverSeatFree,
      hasRiders: this.crew.occupied,
      dyeable: isDyeable(this.profile.paintPolicy),
      held,
      controls,
    };
    const seats = this.profile.seats.positions;
    const zones = this.profile.hints;
    const hint = hintAt(zones, seats, view);
    if (hint || current === undefined || !zones) return hint;
    const kept = hintAt(
      zoneOf(zones, current),
      seats,
      view,
      SPEC.hintExitMargin,
    );
    return kept?.name === current ? kept : undefined;
  }

  /**
   * A player on foot asks to get in, with their eye at `eye` from the vehicle's feet and
   * looking along `view`, or with no `view` to pick the seat nearest where they stand.
   * For a kind whose players choose their seat, the next tick seats them in the free seat
   * they aim at, and this returns true; otherwise it returns false and the engine seats
   * them (ADR 0120).
   */
  requestSeat(playerId: PlayerId, eye: Vec3, view?: Vec3): boolean {
    const f = forward(this.drive.yaw);
    const local = (v: Vec3): Vec3 => ({ ...toLocal(v, f), y: v.y });
    return this.crew.request(playerId, {
      eye: local(eye),
      view: view && local(view),
    });
  }

  capability<T>(key: CapabilityKey<T>): T | undefined {
    return this.drive.capability?.(key);
  }

  cargo(): readonly string[] {
    return this.drive.cargo?.() ?? [];
  }

  /** Called by the application when this tick's step commands may not have reached the entity (ADR 0055, 0127). */
  resync(): void {
    this.drive.resync();
    this.monitor.resync();
    this.riderPoses.resync();
  }

  tick(input: VehicleTickInput): TickOutcome {
    const {
      headlights,
      riders,
      testInput,
      testHeld,
      deckSeatRiders,
      nearby: queryNearby,
      ...sensors
    } = input;
    this.headlights = headlights;
    let entities: readonly NearbyEntity[] | undefined;
    const nearby = () => (entities ??= queryNearby());
    const previousDriver = this.crew.driver;
    const seated = this.crew.update(
      riders,
      forward(this.drive.yaw),
      deckSeatRiders ?? [],
    );
    const vacatedCommands = seated.left.flatMap(({ seat }) =>
      this.drive.onSeatVacated(seat),
    );
    const takenCommands = seated.boarded.flatMap(
      (seat) => this.drive.onSeatTaken?.(seat) ?? [],
    );
    const driver = seated.driver;
    if (previousDriver !== undefined && driver === undefined)
      this.drive.onDriverLeft?.();
    if (seated.mounted && driver) this.drive.onDriverMounted(driver.yaw);

    const held = driver ? driver.held : testHeld;
    const raw = driver?.raw ?? testInput;
    const taken = this.crew.taken();
    const deckSeatInputs = sensors.deckSeatInputs.map((deckInput, i) =>
      taken.has(seatIndex(i)) ? undefined : deckInput,
    );
    const step = this.drive.step(raw, {
      ...sensors,
      heldBlock: held?.block,
      awaitingDriver: seated.awaitingDriver,
      deckSeatInputs,
    });
    const monitor = this.monitor.commands(held?.tool);
    this.held = step.dock !== undefined;
    this.deckDriverId =
      this.held && this.profile.deckSeatDriverHeadlights
        ? deckSeatRiders?.[DRIVER_SEAT]
        : undefined;
    const seatLayout = this.crew.layout(
      seated.chosen,
      step.boardDeckRiders || input.reboardDeckRiders === true,
    );
    // A deck seat's input is defined only while a player sits in it.
    this.driverSeatFree =
      !taken.has(DRIVER_SEAT) && deckSeatInputs[DRIVER_SEAT] === undefined;

    const occupied = occupantsOf(riders, deckSeatRiders ?? []);
    const isOccupied = occupied.size > 0 || testInput !== undefined;
    const hits = this.ram.hits(
      sensors.tick,
      this.drive.speed,
      nearby,
      step.forward,
      step.ramHalfWidth,
    );
    if (
      this.profile.repelsHostiles &&
      sensors.tick % SPEC.repelInterval === 0 &&
      isOccupied
    ) {
      const rammed = new Set(hits.map((hit) => hit.id));
      const targets = nearby().filter((target) => !rammed.has(target.id));
      hits.push(
        ...selectRepels(
          step.forward,
          targets,
          contactBody(this.profile, step.ramHalfWidth),
        ),
      );
    }

    return {
      headlights: this.headlights ? this.headlightCells(input.location) : [],
      dock: step.dock && {
        ...step.dock,
        seats: step.dock.seats.map((at, i) =>
          taken.has(seatIndex(i)) ? undefined : at,
        ),
      },
      clear: step.clear ?? [],
      cut: step.cut ?? [],
      shelter: this.shelter(sensors.location, step, isOccupied),
      pave: step.pave,
      message: step.message,
      depart: step.depart,
      seatLayout,
      boardDeckRiders: step.boardDeckRiders ?? false,
      impulse: step.impulse,
      yaw: this.drive.yaw,
      standIn: this.standIn?.pose(this.drive.yaw, step.dock?.hold, sensors),
      occupied,
      hits,
      driverId: driver?.id,
      stepCommands:
        monitor.length === 0 ? step.commands : [...step.commands, ...monitor],
      riderPoses: this.profile.riderPose
        ? this.riderPoses.next(
            this.profile.riderPose,
            riders.map((r) => ({ id: r.id, slot: r.slot })),
            step.riderLean ?? 0,
            sensors.tick,
          )
        : [],
      finalCommands: [...vacatedCommands, ...takenCommands],
      exits: this.seatExits(seated.left, step.dock?.hold ?? sensors.location),
      riders: step.riders,
    };
  }

  /**
   * The exit of each leaver whose seat has one, around the hold pose while held or the
   * location before this tick's move while driving, at the heading after this step (ADR 0141).
   */
  private seatExits(leavers: readonly SeatLeaver[], origin: Vec3): SeatExit[] {
    const { x, y, z } = origin;
    const pose = { x, y, z, yaw: this.drive.yaw };
    const exits: SeatExit[] = [];
    for (const { id, seat } of leavers) {
      const exit = this.profile.seatExits?.[seat];
      if (exit === undefined) continue;
      const [at] = seatWorldPositions(pose, [exit]);
      if (at) exits.push({ playerId: id, at });
    }
    return exits;
  }

  /** The rain ceiling over a resting vehicle with a player aboard or test input (ADR 0270). */
  private shelter(
    location: Vec3,
    step: DriveStep,
    isOccupied: boolean,
  ): Cell[] {
    const rainShelter = this.profile.rainShelter;
    if (!isOccupied || !step.resting || rainShelter === undefined) return [];
    return shelterCells(
      location,
      this.drive.yaw,
      this.profile.body,
      rainShelter.roofHeight,
    );
  }

  /**
   * The driver holds the wheel, as does the wheel deck seat rider of a held vehicle
   * whose profile enables deckSeatDriverHeadlights (ADR 0149). Their switch operates the headlights only.
   */
  atTheWheel(playerId: PlayerId): boolean {
    return playerId === this.driverId || playerId === this.deckDriverId;
  }

  lightSwitchOf(playerId: PlayerId): "headlights" | "room" {
    return this.atTheWheel(playerId) ? "headlights" : "room";
  }

  /** A burst of uses from one touch at the wheel flips the headlights once (ADR 0024). */
  switchHeadlights(playerId: PlayerId, tick: number): "on" | "off" | undefined {
    if (
      this.headlights === undefined ||
      this.lightSwitchOf(playerId) !== "headlights" ||
      !this.switchCooldown.press(tick)
    )
      return undefined;
    this.headlights = !this.headlights;
    return this.headlights ? "on" : "off";
  }

  switchBoost(
    playerId: PlayerId,
    tick: number,
  ): "on" | "off" | "unavailable" | "denied" {
    if (playerId !== this.driverId) return "denied";
    const boost = this.capability(BOOST_CONTROL);
    if (boost === undefined) return "unavailable";
    if (!this.boosterCooldown.press(tick)) return "denied";
    return boost.toggle() ? "on" : "off";
  }

  switchEquipment(
    playerId: PlayerId,
    equipmentSwitch: EquipmentSwitch,
    tick: number,
  ): boolean {
    return this.equipment.switchEquipment(
      playerId === this.driverId,
      equipmentSwitch,
      tick,
    );
  }

  equipmentState<S extends string>(
    equipmentSwitch: EquipmentSwitch<S>,
  ): S | undefined {
    return this.equipment.equipmentState(equipmentSwitch);
  }

  forceEquipment(equipmentSwitch: EquipmentSwitch, state: string): boolean {
    return this.equipment.forceEquipment(equipmentSwitch, state);
  }

  takeBackRefusal(): "occupied" | undefined {
    return this.crew.occupied ? "occupied" : undefined;
  }
}
