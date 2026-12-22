import { suggestStructureName } from "../domain/structureName";
import type { RawPackInput, RawStructure } from "./packInput";

export type Row = RawStructure & { readonly key: number };
export type PackMakerState = Readonly<{
  packName: string;
  rows: readonly Row[];
  nextKey: number;
}>;

export const initialState: PackMakerState = {
  packName: "",
  rows: [],
  nextKey: 1,
};

export type Action =
  | { type: "filesAdded"; files: readonly Omit<RawStructure, "name">[] }
  | { type: "rowRenamed"; key: number; name: string }
  | { type: "rowRemoved"; key: number }
  | { type: "packNameChanged"; packName: string };

export function reduce(state: PackMakerState, action: Action): PackMakerState {
  switch (action.type) {
    case "filesAdded": {
      const added = action.files.map((file, index) => ({
        ...file,
        key: state.nextKey + index,
        name: suggestStructureName(file.fileName),
      }));
      return {
        ...state,
        rows: [...state.rows, ...added],
        nextKey: state.nextKey + added.length,
      };
    }
    case "rowRenamed":
      return {
        ...state,
        rows: state.rows.map((row) =>
          row.key === action.key ? { ...row, name: action.name } : row,
        ),
      };
    case "rowRemoved":
      return {
        ...state,
        rows: state.rows.filter((row) => row.key !== action.key),
      };
    case "packNameChanged":
      return { ...state, packName: action.packName };
  }
}

export function toRawInput(state: PackMakerState): RawPackInput {
  return {
    packName: state.packName,
    structures: state.rows.map(({ key: _key, ...row }) => row),
  };
}
