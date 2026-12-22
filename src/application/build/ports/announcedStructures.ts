export interface AnnouncedStructures {
  /** Returns false when a new name did not fit the memory limit. */
  add(names: readonly string[]): boolean;
  names(): readonly string[];
}
