import { asDutchOvenId } from "../../domain/camp/dutchOven";
import { asGasLanternId } from "../../domain/camp/gasLantern";
import { TABLE_SPOTS } from "../../domain/camp/spec";
import { decodeHost, type Host } from "../../domain/shared/hosted";
import type { LocalPoint } from "../../domain/shared/tableTop";
import type { HostedKindPort } from "../shared/ports/hostedKind";
import type { DutchOvenWorld } from "./ports/dutchOven";
import type { GasLanternWorld } from "./ports/gasLantern";

export const CAMP_TABLE_HOST_TYPE = "camp_table";

export function campTableLegacySpot(spot: number): LocalPoint | undefined {
  return TABLE_SPOTS[spot];
}

const campHosts = {
  spotHostTypes: new Set(["fire_pit"]),
  legacySpot: (type: string, spot: number) =>
    type === CAMP_TABLE_HOST_TYPE ? campTableLegacySpot(spot) : undefined,
};

export function decodeCampHost(marker: string): Host {
  return decodeHost(marker, campHosts);
}

export function campHostedKind<Id extends string>(
  kind: {
    asId(id: string): Id;
    loaded(): readonly Id[];
    remove(id: Id): void;
  },
  world: {
    host(id: Id): string;
    isHostAreaLoaded(id: Id): boolean;
    hostExists(hostId: string): boolean;
  },
): HostedKindPort {
  return {
    loaded: () => kind.loaded(),
    host: (id) => decodeCampHost(world.host(kind.asId(id))),
    isHostAreaLoaded: (id) => world.isHostAreaLoaded(kind.asId(id)),
    hostExists: (id) => world.hostExists(id),
    remove: (id) => kind.remove(kind.asId(id)),
  };
}

export function gasLanternHostedKind(world: GasLanternWorld): HostedKindPort {
  return campHostedKind(
    {
      asId: asGasLanternId,
      loaded: () => world.loadedGasLanterns(),
      remove: (lantern) => {
        world.clearLight(lantern);
        world.removeGasLantern(lantern);
      },
    },
    world,
  );
}

export function dutchOvenHostedKind(world: DutchOvenWorld): HostedKindPort {
  return campHostedKind(
    {
      asId: asDutchOvenId,
      loaded: () => world.loadedOvens(),
      remove: (id) => world.removeDutchOven(id),
    },
    world,
  );
}
