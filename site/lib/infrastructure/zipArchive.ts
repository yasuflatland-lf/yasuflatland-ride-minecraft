import { zipSync } from "fflate";
import type { PackArchive } from "../application/buildPack";

export const zipArchive: PackArchive = (files, modifiedAt) =>
  zipSync(Object.fromEntries(files.map(({ path, bytes }) => [path, bytes])), {
    level: 6,
    mtime: modifiedAt,
  });
