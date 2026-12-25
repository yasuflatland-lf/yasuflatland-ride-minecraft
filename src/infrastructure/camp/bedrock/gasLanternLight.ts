import type {
  GasLanternId,
  GasLanternLight,
} from "../../../domain/camp/gasLantern";
import { GAS_LANTERN_SPEC } from "../../../domain/camp/spec";
import { CellLayer } from "../../shared/laid/laidCells";
import { lightCellCodec } from "../../shared/laid/lightCells";
import type { LightClaims } from "../../shared/laid/lightClaims";
import { GAS_LANTERN_CELLS_PROPERTY } from "../identifiers";

export function createGasLanternLight(
  lightClaims: LightClaims,
): CellLayer<GasLanternId, GasLanternLight> {
  return new CellLayer<GasLanternId, GasLanternLight>(
    lightCellCodec(GAS_LANTERN_CELLS_PROPERTY),
    GAS_LANTERN_SPEC.cellRecheckTicks,
    lightClaims,
  );
}
