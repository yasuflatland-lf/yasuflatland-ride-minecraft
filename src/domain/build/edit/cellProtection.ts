export interface CellFacts {
  /** A vehicle, a tent or another protected space owns the cell. */
  readonly claimed: boolean;
  /** Undefined when the cell cannot be read. */
  readonly block: { readonly laid: boolean } | undefined;
}

export function mayEditCell(facts: CellFacts): boolean {
  return !facts.claimed && facts.block !== undefined && !facts.block.laid;
}

export function mayRestoreCell(facts: Pick<CellFacts, "claimed">): boolean {
  // Snapshot Undo must be able to remove laid blocks that a paste introduced
  // (ADR 0243 Decisions 6 and 7).
  return !facts.claimed;
}
