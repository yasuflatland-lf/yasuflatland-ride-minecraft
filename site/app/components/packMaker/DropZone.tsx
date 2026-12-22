import { useRef, useState } from "react";
import { PillButton } from "../ui/PillButton";

export function DropZone({ onFiles }: { onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  return (
    <fieldset
      aria-label="Structure files"
      className="drop-band"
      style={{
        margin: 0,
        minWidth: 0,
        borderColor: dragging ? "var(--color-text)" : undefined,
      }}
      onDragEnter={(event) => {
        if (event.dataTransfer.types.includes("Files")) {
          depth.current++;
          setDragging(true);
        }
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        depth.current = 0;
        setDragging(false);
        const files = Array.from(event.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
    >
      <p>Drop .mcstructure files here</p>
      <input
        hidden
        ref={input}
        type="file"
        multiple
        accept=".mcstructure"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <PillButton onClick={() => input.current?.click()}>
        Choose files
      </PillButton>
    </fieldset>
  );
}
