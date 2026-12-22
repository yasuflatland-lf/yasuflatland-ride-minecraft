import type { ReactNode } from "react";
import styles from "./Eyebrow.module.css";

export function Eyebrow({
  children,
  as: Tag = "span",
  htmlFor,
}: {
  children: ReactNode;
  as?: "span" | "label" | "th";
  htmlFor?: string;
}) {
  return (
    <Tag className={`eyebrow ${styles.muted}`} htmlFor={htmlFor}>
      {children}
    </Tag>
  );
}
