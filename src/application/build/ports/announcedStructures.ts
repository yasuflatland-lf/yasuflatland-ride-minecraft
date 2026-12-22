export interface AnnouncedStructures {
  add(names: readonly string[]): boolean;
  names(): readonly string[];
}
