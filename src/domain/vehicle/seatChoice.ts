// Seats a boarding player in the free seat they aim at, and keeps every rider in the
// seat they chose while others get in and out (ADR 0120).
import type { PlayerId } from "../shared/ids";
import type { Vec2, Vec3 } from "../shared/vec";
import { distanceXZ, length3 } from "../shared/vec";
import type { SeatLayout } from "./profile";
import {
  DRIVER_SEAT,
  type EngineSlot,
  type SeatIndex,
  seatIndex,
  seatOfSlot,
} from "./seats";

/**
 * Who sits in each seat, by seat index; undefined is a free seat. The engine seats riders
 * by their place in its rider list (ADR 0019), so a free seat below a taken one is held by
 * an invisible seat filler.
 * A plain array would also accept an EngineSlot or a bare number as an index.
 */
export type SeatAssignment = Omit<readonly (PlayerId | undefined)[], number> & {
  readonly [seat: SeatIndex]: PlayerId | undefined;
};

/** A player riding the vehicle, with their index in the engine's rider list when known. */
interface AboardRider {
  readonly id: PlayerId;
  readonly slot?: EngineSlot;
}

/**
 * Where a boarding player aims from, in seat coordinates: x = left, y = up from the
 * vehicle's feet, z = forward. `view` is the line of sight; without one (a touch player,
 * whose press does not follow the view direction) the player aims at where they stand.
 */
export interface SeatAim {
  readonly eye: Vec3;
  readonly view?: Vec3;
}

/** The seats an aim is measured against: each is a ball of `radius` at `height` above the feet. */
interface SeatTargets {
  readonly positions: SeatLayout["positions"];
  readonly height: number;
  readonly radius: number;
}

/**
 * How an aim reaches the seat at `seat`. A line of sight that passes within the radius
 * hits it, `along` blocks from the eye to where it enters the ball; `miss` is how far the
 * line of sight passes from the seat, never measured behind the eye. Without a line of
 * sight nothing hits, and `miss` is the distance from the eye on the ground plane.
 */
export function aimReach(
  aim: SeatAim,
  seat: Vec2,
  targets: SeatTargets,
): { readonly hit: boolean; readonly along: number; readonly miss: number } {
  const { eye, view } = aim;
  const length = view ? length3(view) : 0;
  if (!view || length === 0)
    return {
      hit: false,
      along: 0,
      miss: distanceXZ(seat, eye),
    };
  const u = { x: view.x / length, y: view.y / length, z: view.z / length };
  const d = { x: seat.x - eye.x, y: targets.height - eye.y, z: seat.z - eye.z };
  const t = Math.max(0, d.x * u.x + d.y * u.y + d.z * u.z);
  const miss = Math.hypot(d.x - u.x * t, d.y - u.y * t, d.z - u.z * t);
  const hit = miss <= targets.radius;
  const inside = hit ? Math.sqrt(targets.radius ** 2 - miss ** 2) : 0;
  return { hit, along: Math.max(0, t - inside), miss };
}

/**
 * The free seat the aim picks, undefined when none is free. A seat is free when nobody
 * sits in it and it is not `held` for another player. The first seat the line of sight
 * enters wins; when it enters none, the seat it passes nearest; a tie goes to the lower
 * index (ADR 0052).
 */
export function chooseSeat(
  aim: SeatAim,
  targets: SeatTargets,
  seats: SeatAssignment,
  held: SeatAssignment = [],
  requester?: PlayerId,
): SeatIndex | undefined {
  let best: SeatIndex | undefined;
  let bestReach: ReturnType<typeof aimReach> | undefined;
  for (const [i, at] of targets.positions.entries()) {
    const seat = seatIndex(i);
    if (seats[seat] !== undefined) continue;
    if (held[seat] !== undefined && held[seat] !== requester) continue;
    const reach = aimReach(aim, at, targets);
    if (!bestReach || closer(reach, bestReach)) {
      best = seat;
      bestReach = reach;
    }
  }
  return best;
}

function closer(
  a: ReturnType<typeof aimReach>,
  b: ReturnType<typeof aimReach>,
): boolean {
  if (a.hit !== b.hit) return a.hit;
  return a.hit ? a.along < b.along : a.miss < b.miss;
}

/** The seats after a settle, and the players seated by a request who are not aboard yet. */
interface SettledSeats {
  readonly seats: SeatAssignment;
  readonly boarding: ReadonlySet<PlayerId>;
}

export interface AboardSeats {
  readonly seats: SeatAssignment;
  readonly aboard: ReadonlySet<PlayerId>;
  readonly held: SeatAssignment;
}

export function aboardSeatOf(
  aboardSeats: AboardSeats,
): ReadonlyMap<PlayerId, SeatIndex> {
  const byRider = new Map<PlayerId, SeatIndex>();
  for (const [i, id] of aboardSeats.seats.entries())
    if (id !== undefined) byRider.set(id, seatIndex(i));
  return byRider;
}

/**
 * The seats before boarding requests. `previous` comes from the last settle,
 * whose `boarding` players were only about to get in. A seat `held` for a player, such as
 * by a player on its deck seat (ADR 0063), is free only to that player:
 * - A rider who stays keeps their seat. When the driver left, the rider of seat 1 moves
 *   into seat 0, as the engine would move them (ADR 0019), unless seat 0 is held for
 *   another player; a rider behind stays. A player who was about to get in and did not
 *   is not a driver who left.
 * - A rider the engine seated without a request, such as by `/ride`, takes their
 *   rider-list slot when it is free to them, else the lowest seat free to them, in slot
 *   order. One who finds none goes without a seat, which leaves them off the rider list.
 */
export function settleAboard(
  previous: SettledSeats,
  aboard: readonly AboardRider[],
  targets: SeatTargets,
  held: SeatAssignment = [],
): AboardSeats {
  const { positions } = targets;
  const aboardIds = new Set(aboard.map((rider) => rider.id));
  const seats: (PlayerId | undefined)[] = positions.map((_, i) => {
    const id = previous.seats[seatIndex(i)];
    return id !== undefined && aboardIds.has(id) ? id : undefined;
  });
  const freeTo = (seat: SeatIndex, id: PlayerId) =>
    seats[seat] === undefined &&
    (held[seat] === undefined || held[seat] === id);
  const driver = previous.seats[DRIVER_SEAT];
  const driverLeft =
    driver !== undefined &&
    !aboardIds.has(driver) &&
    !previous.boarding.has(driver);
  const frontSeat = seatIndex(DRIVER_SEAT + 1);
  const front = seats[frontSeat];
  if (driverLeft && front !== undefined && freeTo(DRIVER_SEAT, front)) {
    seats[DRIVER_SEAT] = front;
    seats[frontSeat] = undefined;
  }
  const aboardSeats = { seats, aboard: aboardIds, held };
  const seated = aboardSeatOf(aboardSeats);
  const unseated = aboard
    .filter((rider) => !seated.has(rider.id))
    .sort(
      (a, b) =>
        (a.slot ?? Number.POSITIVE_INFINITY) -
        (b.slot ?? Number.POSITIVE_INFINITY),
    );
  for (const rider of unseated) {
    const preferred =
      rider.slot === undefined
        ? undefined
        : seatOfSlot(rider.slot, seats.length);
    if (preferred !== undefined && freeTo(preferred, rider.id)) {
      seats[preferred] = rider.id;
      continue;
    }
    const index = seats.findIndex((_, i) => freeTo(seatIndex(i), rider.id));
    if (index >= 0) seats[seatIndex(index)] = rider.id;
  }
  return aboardSeats;
}

/** Requests compete in order for free seats. Even unseated riders aboard skip this phase. */
export function seatRequests(
  aboardSeats: AboardSeats,
  requests: ReadonlyMap<PlayerId, SeatAim>,
  targets: SeatTargets,
): SettledSeats {
  const { aboard, held } = aboardSeats;
  const seats = aboardSeats.seats.slice();
  const boarding = new Set<PlayerId>();
  for (const [id, aim] of requests) {
    if (aboard.has(id)) continue;
    const seat = chooseSeat(aim, targets, seats, held, id);
    if (seat === undefined) continue;
    seats[seat] = id;
    boarding.add(id);
  }
  return { seats, boarding };
}

/**
 * The engine's rider list that puts everyone in their seat: the player of each seat up to
 * the last taken one, with undefined for a seat filler in each free seat below it.
 */
export function riderOrder(seats: SeatAssignment): SeatAssignment {
  let count = seats.length;
  while (count > 0 && seats[seatIndex(count - 1)] === undefined) count--;
  return seats.slice(0, count);
}

/** The chosen seats of one vehicle (ADR 0120). */
export class ChosenSeats {
  private settled: SettledSeats = { seats: [], boarding: new Set() };
  private readonly requests = new Map<PlayerId, SeatAim>();

  constructor(private readonly targets: SeatTargets) {}

  /** A player on foot asks for the free seat they aim at, seated on the next settle. */
  request(id: PlayerId, aim: SeatAim): void {
    this.requests.set(id, aim);
  }

  /** A failed drive step must leave the last layout and pending requests intact. */
  seatAboard(
    aboard: readonly AboardRider[],
    held: SeatAssignment = [],
  ): AboardSeats {
    return settleAboard(this.settled, aboard, this.targets, held);
  }

  settle(aboardSeats: AboardSeats): SeatAssignment {
    this.settled = seatRequests(aboardSeats, this.requests, this.targets);
    this.requests.clear();
    return riderOrder(this.settled.seats);
  }
}
