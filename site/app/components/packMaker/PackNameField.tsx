import type { IssueCode } from "../../../lib/application/packInput";
import { Eyebrow } from "../ui/Eyebrow";
import { FieldMessage } from "../ui/FieldMessage";
import { Panel } from "../ui/Panel";
import { TextInput } from "../ui/TextInput";
import { messageFor } from "./messages";

export function PackNameField({
  value,
  errors,
  onChange,
}: {
  value: string;
  errors: readonly IssueCode[];
  onChange: (value: string) => void;
}) {
  const messages = errors.map(messageFor).filter((message) => message !== null);
  return (
    <Panel>
      <div className="pack-name">
        <Eyebrow as="label" htmlFor="pack-name">
          Pack name
        </Eyebrow>
        <TextInput
          id="pack-name"
          value={value}
          onChange={onChange}
          invalid={messages.length > 0}
          describedBy="pack-name-description"
        />
        <div id="pack-name-description" className="pack-name">
          <p className="caption">
            Lowercase letters, digits and underscores. Shown in Minecraft and
            used as the prefix of every structure name.
          </p>
          {messages.map((message) => (
            <FieldMessage key={message} kind="error">
              {message}
            </FieldMessage>
          ))}
        </div>
      </div>
    </Panel>
  );
}
