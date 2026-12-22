"use client";

import { useReducer, useState } from "react";
import { buildPack } from "../../../lib/application/buildPack";
import { initialState, reduce } from "../../../lib/application/packMakerState";
import { view } from "../../../lib/application/packMakerView";
import { webCryptoSha1 } from "../../../lib/infrastructure/webCryptoSha1";
import { zipArchive } from "../../../lib/infrastructure/zipArchive";
import { DownloadBand, type DownloadResult } from "./DownloadBand";
import { DropZone } from "./DropZone";
import { saveFile } from "./download";
import { PackNameField } from "./PackNameField";
import { readFiles } from "./readFiles";
import { StructureTable } from "./StructureTable";

export function PackMaker() {
  const [state, dispatch] = useReducer(reduce, initialState);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DownloadResult | null>(null);
  const { rows, contents, packNameErrors, listErrors } = view(state);

  async function download() {
    if (!contents || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const { fileName, bytes } = await buildPack(contents, {
        now: new Date(),
        sha1: webCryptoSha1,
        archive: zipArchive,
      });
      saveFile(fileName, bytes);
      setResult({
        kind: "note",
        message: `Saved ${fileName}. Open it with Minecraft to import.`,
      });
    } catch {
      setResult({
        kind: "error",
        message: "Could not build the pack. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropZone
        onFiles={async (files) =>
          dispatch({ type: "filesAdded", files: await readFiles(files) })
        }
      />
      <StructureTable
        rows={rows}
        onRename={(key, name) => dispatch({ type: "rowRenamed", key, name })}
        onRemove={(key) => dispatch({ type: "rowRemoved", key })}
      />
      <PackNameField
        value={state.packName}
        errors={packNameErrors}
        onChange={(packName) => dispatch({ type: "packNameChanged", packName })}
      />
      <DownloadBand
        disabled={contents === null}
        busy={busy}
        listErrors={listErrors}
        result={result}
        onDownload={download}
      />
    </>
  );
}
