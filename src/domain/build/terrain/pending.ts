type Group<T> = Readonly<{ x: number; z: number; items: T[] }>;

function chunkKey(x: number, z: number): string {
  return `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
}

export class PendingByChunk<T> {
  private readonly groups = new Map<string, Group<T>>();

  add(x: number, z: number, item: T): void {
    const key = chunkKey(x, z);
    const group = this.groups.get(key);
    if (group) group.items.push(item);
    else this.groups.set(key, { x, z, items: [item] });
  }

  restore(group: Group<T>): void {
    this.groups.set(chunkKey(group.x, group.z), group);
  }

  get chunkCount(): number {
    return this.groups.size;
  }

  takeAll(): Group<T>[] {
    const groups = [...this.groups.values()];
    this.groups.clear();
    return groups;
  }
}
