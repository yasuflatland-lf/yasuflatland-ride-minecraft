import type { PackContents } from "../domain/packContents";
import { structureId } from "../domain/packLayout";
import { parsePackName } from "../domain/packName";
import { readStructureSize } from "../domain/structureFile";
import { parseStructureName } from "../domain/structureName";
import {
  exceedsEngineLimit,
  type StructureSize,
} from "../domain/structureSize";
import { type IssueCode, packInputSchema } from "./packInput";
import { type PackMakerState, toRawInput } from "./packMakerState";

export type RowView = Readonly<{
  key: number;
  fileName: string;
  byteLength: number;
  name: string;
  id: string | null;
  size: StructureSize | null;
  oversize: boolean;
  nameErrors: readonly IssueCode[];
  fileErrors: readonly IssueCode[];
}>;

export type PackMakerView = Readonly<{
  rows: readonly RowView[];
  packNameErrors: readonly IssueCode[];
  listErrors: readonly IssueCode[];
  contents: PackContents | null;
}>;

export function view(state: PackMakerState): PackMakerView {
  const parsed = packInputSchema.safeParse(toRawInput(state));
  const contents = parsed.data ?? null;
  const packNameErrors: IssueCode[] = [];
  const listErrors: IssueCode[] = [];
  const indexedRows = state.rows.map((row) => ({
    row,
    nameErrors: [] as IssueCode[],
    fileErrors: [] as IssueCode[],
  }));
  for (const { message, path } of parsed.error?.issues ?? []) {
    const code = message as IssueCode;
    const [field, index, target] = path;
    if (field === "packName") packNameErrors.push(code);
    else if (typeof index !== "number") listErrors.push(code);
    else if (target === "name") indexedRows[index]?.nameErrors.push(code);
    else indexedRows[index]?.fileErrors.push(code);
  }

  const pack = parsePackName(state.packName);
  const rows = indexedRows.map(
    ({ row: { bytes, ...row }, nameErrors, fileErrors }) => {
      const name = parseStructureName(row.name);
      const id =
        pack.ok && name.ok ? structureId(pack.value, name.value) : null;
      const result = fileErrors.length ? null : readStructureSize(bytes);
      const size = result?.ok ? result.value : null;
      return {
        ...row,
        id,
        size,
        oversize: size !== null && exceedsEngineLimit(size),
        nameErrors,
        fileErrors,
      };
    },
  );
  return { rows, packNameErrors, listErrors, contents };
}
