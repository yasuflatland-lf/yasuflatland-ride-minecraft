import type { RowView } from "../../../lib/application/packMakerView";
import { Eyebrow } from "../ui/Eyebrow";
import { FieldMessage } from "../ui/FieldMessage";
import { Panel } from "../ui/Panel";
import { TextInput } from "../ui/TextInput";
import { TextLink } from "../ui/TextLink";
import styles from "./layout.module.css";
import { formatBytes, formatSize, messageFor, OVERSIZE_NOTE } from "./messages";

export function StructureTable({
  rows,
  onRename,
  onRemove,
}: {
  rows: readonly RowView[];
  onRename: (key: number, name: string) => void;
  onRemove: (key: number) => void;
}) {
  if (!rows.length) return null;
  return (
    <Panel>
      <table className={styles.table}>
        <thead>
          <tr>
            <Eyebrow as="th">Name</Eyebrow>
            <Eyebrow as="th">Size</Eyebrow>
            <Eyebrow as="th">File</Eyebrow>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const id = `structure-${row.key}`;
            const errors = [...row.nameErrors, ...row.fileErrors];
            return (
              <tr key={row.key}>
                <td>
                  <label className={styles.hidden} htmlFor={id}>
                    Name for {row.fileName}
                  </label>
                  <TextInput
                    id={id}
                    value={row.name}
                    invalid={row.nameErrors.length > 0}
                    onChange={(name) => onRename(row.key, name)}
                    describedBy={`${id}-description`}
                  />
                  <div id={`${id}-description`} className={styles.description}>
                    {row.id !== null && <p className="caption">{row.id}</p>}
                    {errors.map((code) => (
                      <FieldMessage key={code} kind="error">
                        {messageFor(code)}
                      </FieldMessage>
                    ))}
                    {row.oversize && (
                      <FieldMessage kind="note">{OVERSIZE_NOTE}</FieldMessage>
                    )}
                  </div>
                </td>
                <td>{row.size ? formatSize(row.size) : "-"}</td>
                <td>
                  <p className="caption">{formatBytes(row.byteLength)}</p>
                  <TextLink onClick={() => onRemove(row.key)}>Remove</TextLink>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}
