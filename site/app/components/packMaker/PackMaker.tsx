"use client";

import { useReducer, useRef, useState } from "react";
import { buildPack } from "../../../lib/application/buildPack";
import { admitFiles } from "../../../lib/application/fileAdmission";
import {
  type Action,
  initialState,
  reduce,
} from "../../../lib/application/packMakerState";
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
  const [state, reactDispatch] = useReducer(reduce, initialState);
  const latest = useRef(initialState);
  const readQueue = useRef(Promise.resolve());
  const [pendingReads, setPendingReads] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DownloadResult | null>(null);
  const { rows, contents, packNameErrors, listErrors } = view(state);

  function dispatch(action: Action) {
    // The next queued batch can start before React renders the previous one.
    latest.current = reduce(latest.current, action);
    reactDispatch(action);
  }

  function onFiles(files: File[]) {
    setPendingReads((count) => count + 1);
    readQueue.current = readQueue.current.then(async () => {
      const { read, notAdded } = admitFiles(
        latest.current.rows,
        files.map(({ name, size }) => ({ fileName: name, byteLength: size })),
      );
      dispatch({
        type: "filesAdded",
        files: await readFiles(files, read),
        notAdded,
      });
      setPendingReads((count) => count - 1);
    });
  }

  async function download() {
    if (!contents || busy || pendingReads > 0) return;
    setBusy(true);
    setResult(null);
    try {
      // Let the browser paint Building... before zipSync blocks the main thread.
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve)),
      );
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
      <DropZone onFiles={onFiles} />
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
        disabled={contents === null || pendingReads > 0}
        busy={busy}
        listErrors={listErrors}
        notAdded={state.notAdded}
        result={result}
        onDownload={download}
      />
    </>
  );
}
