import type { ReactNode } from "react";

export function FieldMessage({
  id,
  kind,
  children,
}: {
  id?: string;
  kind: "error" | "note";
  children: ReactNode;
}) {
  return (
    <p
      className="caption"
      id={id}
      role={kind === "error" ? "alert" : undefined}
    >
      <span className="eyebrow">{kind === "error" ? "ERROR" : "NOTE"}</span>{" "}
      {children}
    </p>
  );
}
