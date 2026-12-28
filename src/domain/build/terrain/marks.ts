export class CellMarks {
  private readonly bits: Uint8Array;

  constructor(count: number) {
    this.bits = new Uint8Array(Math.ceil(count / 8));
  }

  mark(index: number): boolean {
    const byte = index >> 3;
    const mask = 1 << (index & 7);
    const value = this.bits[byte] as number;
    if (value & mask) return false;
    this.bits[byte] = value | mask;
    return true;
  }
}
