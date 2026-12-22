import type { Size } from "../box";
import type { StructureHandle } from "./handle";

export type StructureInfo = Readonly<{ name: StructureHandle; size: Size }>;
