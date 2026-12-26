// The two scrolling fonts at the end are pictures of all letters in a row, with
// at least one empty column between them. The widths are found by looking for
// those columns, as init() in CREDITS/MAIN.C and ENDSCRL/MAIN.C does.

export class Font {
  /** For each character code, its first column and its width. */
  readonly x = new Uint16Array(256);
  readonly width = new Uint8Array(256);

  constructor(
    readonly pixels: Uint8Array,
    readonly rowLength: number,
    readonly height: number,
    order: ArrayLike<number>,
    space: { x: number; width: number },
  ) {
    const empty = (x: number) => {
      for (let y = 0; y < height; y++) if (pixels[y * rowLength + x]) return false;
      return true;
    };
    let x = 0;
    for (let i = 0; i < order.length && x < rowLength; i++) {
      while (x < rowLength && empty(x)) x++;
      const from = x;
      while (x < rowLength && !empty(x)) x++;
      this.x[order[i]] = from;
      this.width[order[i]] = x - from;
    }
    this.x[32] = space.x;
    this.width[32] = space.width;
  }

  /** Width of a text with the two columns that follow every letter. */
  measure(text: ArrayLike<number>): number {
    let w = 0;
    for (let i = 0; i < text.length; i++) w += this.width[text[i]] + 2;
    return w;
  }

  /** The pixels of one line of a text, from left to right. */
  *line(text: ArrayLike<number>, line: number): Generator<[x: number, color: number]> {
    let x = 0;
    for (let i = 0; i < text.length; i++) {
      const from = line * this.rowLength + this.x[text[i]];
      for (let b = 0; b < this.width[text[i]]; b++) yield [x++, this.pixels[from + b]];
      x += 2;
    }
  }
}
