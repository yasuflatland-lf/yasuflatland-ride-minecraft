import type { IssueCode } from "../../../lib/application/packInput";
import { FieldMessage } from "../ui/FieldMessage";
import { PillButton } from "../ui/PillButton";
import styles from "./layout.module.css";
import { messageFor } from "./messages";

export type DownloadResult = { kind: "note" | "error"; message: string };

export function DownloadBand({
  disabled,
  busy,
  onDownload,
  result,
  listErrors,
}: {
  disabled: boolean;
  busy: boolean;
  onDownload: () => void;
  result: DownloadResult | null;
  listErrors: readonly IssueCode[];
}) {
  return (
    <div className={`download-band ${styles.download}`}>
      {listErrors.map((code) => {
        const message = messageFor(code);
        return (
          message && (
            <FieldMessage key={code} kind="error">
              {message}
            </FieldMessage>
          )
        );
      })}
      <PillButton disabled={disabled || busy} onClick={onDownload}>
        {busy ? "Building..." : "Download pack"}
      </PillButton>
      {result && (
        <FieldMessage kind={result.kind}>{result.message}</FieldMessage>
      )}
      <p className="caption">
        Updating a pack? Remove the older one in Minecraft before importing the
        new file.
      </p>
    </div>
  );
}
