import { blockStateOf } from "../../src/domain/build/blockState";
import { asPlayerId } from "../../src/domain/shared/ids";

export const playerId = asPlayerId("p");
export const otherPlayerId = asPlayerId("q");
export const stone = blockStateOf("minecraft:stone");
export const dirt = blockStateOf("minecraft:dirt");
