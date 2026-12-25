import { suggestStructureName } from "../domain/structureName";
import type { NotAdded } from "./fileAdmission";
import type { RawPackInput, RawStructure } from "./packInput";

export type Row = RawStructure & { readonly key: number };
export type PackMakerState = Readonly<{
  packName: string;
  rows: readonly Row[];
  nextKey: number;
  notAdded: NotAdded | null;
}>;

export const initialState: PackMakerState = {
  packName: "",
  rows: [],
  nextKey: 1,
  notAdded: null,
};

export type Action =
  | {
      type: "filesAdded";
      files: readonly Omit<RawStructure, "name">[];
      notAdded: NotAdded | null;
    }
  | { type: "rowRenamed"; key: number; name: string }
  | { type: "rowRemoved"; key: number }
  | { type: "packNameChanged"; packName: string };

export function reduce(state: PackMakerState, action: Action): PackMakerState {
  switch (action.type) {
    case "filesAdded": {
      const taken = new Set(state.rows.map((row) => row.name));
      const added = action.files.map((file, index) => {
        const name = suggestStructureName(file.fileName, taken);
        taken.add(name);
        return { ...file, key: state.nextKey + index, name };
      });
      return {
        ...state,
        notAdded: action.notAdded,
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
        notAdded: null,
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
