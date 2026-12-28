export type ColumnTop = Readonly<
  { kind: "unreadable" } | { kind: "empty" } | { kind: "top"; y: number }
>;
