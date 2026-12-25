import type { NotAdded } from "../../../lib/application/fileAdmission";
import type { IssueCode } from "../../../lib/application/packInput";
import { FieldMessage } from "../ui/FieldMessage";
import { PillButton } from "../ui/PillButton";
import styles from "./layout.module.css";
import { messageFor, notAddedMessage } from "./messages";

export type DownloadResult = { kind: "note" | "error"; message: string };

export function DownloadBand({
  disabled,
  busy,
  onDownload,
  result,
  listErrors,
  notAdded,
}: {
  disabled: boolean;
  busy: boolean;
  onDownload: () => void;
  result: DownloadResult | null;
  notAdded: NotAdded | null;
  listErrors: readonly IssueCode[];
}) {
  return (
    <div className={`download-band ${styles.download}`}>
      {notAdded && (
        <FieldMessage kind="note">{notAddedMessage(notAdded)}</FieldMessage>
      )}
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
