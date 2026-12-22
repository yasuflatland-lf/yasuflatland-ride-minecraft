import type { ReactNode } from "react";

export function TextLink({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="body"
      style={{
        background: "none",
        border: 0,
        padding: 0,
        color: "var(--color-text)",
        textDecoration: "underline",
        cursor: "pointer",
      }}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
