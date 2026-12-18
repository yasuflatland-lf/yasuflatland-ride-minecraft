import { distanceXZ, type Vec3 } from "../../shared/vec";
import { SPEC } from "../spec";
import {
  type CompassPoint,
  compassPoint,
  type RoundedDistance,
  roundedDistance,
} from "./compass";
import type { RadarPlaceType } from "./radarTargets";

export interface RadarHit {
  place: RadarPlaceType;
  location: Vec3;
}

export interface RadarPlace {
  place: RadarPlaceType;
  center: Vec3;
}

export interface RadarCluster extends RadarPlace {
  hits: readonly Vec3[];
}

export interface RadarReport {
  place: RadarPlaceType;
  direction: CompassPoint;
  distance: RoundedDistance;
}

export function clusterHits(hits: readonly RadarHit[]): RadarCluster[] {
  const unassigned = [...hits];
  const places: RadarCluster[] = [];
  for (let seed = unassigned.shift(); seed; seed = unassigned.shift()) {
    const cluster = [seed];
    let x = 0;
    let y = 0;
    let z = 0;
    // Newly found neighbors extend the cluster even if they are far from its seed.
    for (const { location } of cluster) {
      x += location.x;
      y += location.y;
      z += location.z;
      for (let i = unassigned.length - 1; i >= 0; i--) {
        const hit = unassigned[i];
        if (
          hit?.place === seed.place &&
          distanceXZ(hit.location, location) <= SPEC.radarClusterRadius
        ) {
          cluster.push(hit);
          unassigned.splice(i, 1);
        }
      }
    }
    places.push({
      place: seed.place,
      center: {
        x: x / cluster.length,
        y: y / cluster.length,
        z: z / cluster.length,
      },
      hits: cluster.map(({ location }) => location),
    });
  }
  return places;
}

export class RadarMemory {
  private readonly known: RadarPlace[] = [];
  private readonly pending = new Set<RadarPlace>();

  offer(clusters: readonly RadarCluster[]): void {
    for (const cluster of clusters) {
      let nearest: RadarPlace | undefined;
      let nearestDistance = Infinity;
      for (const known of this.known) {
        if (known.place !== cluster.place) continue;
        const distance = distanceXZ(known.center, cluster.center);
        if (
          distance < nearestDistance &&
          (distance <= SPEC.radarClusterRadius ||
            cluster.hits.some(
              (hit) => distanceXZ(known.center, hit) <= SPEC.radarClusterRadius,
            ))
        ) {
          nearest = known;
          nearestDistance = distance;
        }
      }
      const place: RadarPlace = {
        place: cluster.place,
        center: { ...cluster.center },
      };
      if (nearest) {
        this.known[this.known.indexOf(nearest)] = place;
        if (this.pending.delete(nearest)) this.pending.add(place);
      } else {
        this.known.push(place);
        this.pending.add(place);
      }
    }
  }

  next(from: Vec3): RadarReport | undefined {
    let nearest: RadarPlace | undefined;
    let nearestDistance = Infinity;
    for (const place of this.pending) {
      const distance = distanceXZ(from, place.center);
      if (distance <= SPEC.radarRadius && distance < nearestDistance) {
        nearest = place;
        nearestDistance = distance;
      }
    }
    if (!nearest) return undefined;
    this.pending.delete(nearest);
    return {
      place: nearest.place,
      direction: compassPoint(from, nearest.center),
      distance: roundedDistance(from, nearest.center),
    };
  }
}
