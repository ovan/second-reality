// A small model of the VGA as Second Reality used it: four 64 KB bitplanes,
// the CRTC start address / line offset, attribute pel panning and the 6-bit
// DAC palette. Parts write to it much like the original code wrote to the
// hardware, and render() turns the visible window into indexed pixels.

export type VgaMode =
  | 'planar16' // 16 colors, 8 pixels per byte in each of the 4 planes (EGA style)
  | 'unchained256' // Mode X: 256 colors, pixel x lives in plane x & 3
  | 'chained256'; // mode 13h: linear 320x200, one byte per pixel

/** All modes but the greetings' are 320 pixels wide. */
export const SCREEN_WIDTH = 320;
/** Refresh rate of the 320x200/400 modes, which the demo was timed to. */
export const FRAME_RATE = 70;

/** A line compare that is never reached. */
export const NO_SPLIT = 1023;

export class Vga {
  readonly planes: Uint8Array[] = [0, 1, 2, 3].map(() => new Uint8Array(0x10000));
  /** Linear memory for chained256 (mode 13h). */
  readonly linear = new Uint8Array(0x10000);
  /** DAC palette, 256 entries of r, g, b in the VGA's 0..63 range. */
  readonly dac = new Uint8Array(768);

  mode: VgaMode = 'chained256';
  width = SCREEN_WIDTH;
  height = 200;
  /** Lines shown for each row in memory (CRTC maximum scan line + 1). */
  rowLines = 1;
  /** Bytes per scanline in video memory (CRTC offset register, in bytes). */
  rowBytes = 40;
  /** CRTC start address in bytes. */
  start = 0;
  /** Attribute controller pel panning value. */
  pan = 0;
  /**
   * Line compare: after this line the display starts over from address 0,
   * which splits the screen in two. Off the screen by default.
   */
  split = NO_SPLIT;
  /** Below the split, ignore pan (bit 5 of the attribute mode register). */
  splitStill = false;
  /**
   * Not a VGA register. When a part changes these every other frame to
   * make the eye mix two pictures, this holds the other setting, so that the
   * presenter can do the mixing on screens that do not run at 70 Hz.
   */
  flicker: { start: number; pan: number; split: number } | null = null;
  /** Sequencer map mask: which planes writes go to. */
  mapMask = 15;

  setMode(mode: VgaMode, height = 200, width = SCREEN_WIDTH): void {
    this.mode = mode;
    this.width = width;
    this.height = height;
    this.rowLines = 1;
    this.splitStill = false;
    this.start = 0;
    this.pan = 0;
    this.split = NO_SPLIT;
    this.flicker = null;
    this.mapMask = 15;
    this.rowBytes = mode === 'planar16' ? width / 8 : 80;
    for (const p of this.planes) p.fill(0);
    this.linear.fill(0);
  }

  /** Copies the whole state and returns a function that puts it back. */
  save(): () => void {
    const memory = [...this.planes, this.linear, this.dac];
    const copies = memory.map((m) => m.slice());
    const { mode, width, height, rowLines, rowBytes, start, pan, split, splitStill, flicker, mapMask } = this;
    return () => {
      memory.forEach((m, i) => m.set(copies[i]));
      Object.assign(this, { mode, width, height, rowLines, rowBytes, start, pan, split, splitStill, flicker, mapMask });
    };
  }

  /** Writes a byte at a plane address to every plane enabled in mapMask. */
  write(addr: number, value: number): void {
    const a = addr & 0xffff;
    const m = this.mapMask;
    if (m & 1) this.planes[0][a] = value;
    if (m & 2) this.planes[1][a] = value;
    if (m & 4) this.planes[2][a] = value;
    if (m & 8) this.planes[3][a] = value;
  }

  /** memset() on the planes enabled in mapMask. */
  fill(addr: number, value: number, count: number): void {
    for (let i = 0; i < count; i++) this.write(addr + i, value);
  }

  /**
   * Copies bytes within video memory through the VGA latches (write mode 1):
   * all four planes move at once, so one byte copied is 4 or 8 pixels.
   */
  latchCopy(from: number, to: number, count: number): void {
    for (const p of this.planes) {
      for (let i = 0; i < count; i++) p[(to + i) & 0xffff] = p[(from + i) & 0xffff];
    }
  }

  /** Sets count DAC entries from 6-bit rgb data, starting at entry first. */
  setPalette(first: number, rgb: ArrayLike<number>, count = rgb.length / 3): void {
    for (let i = 0; i < count * 3; i++) this.dac[first * 3 + i] = rgb[i] & 63;
  }

  /** Address of the first byte shown on a line. */
  private lineStart(y: number): number {
    const row = (line: number) => Math.floor(line / this.rowLines) * this.rowBytes;
    return y > this.split ? row(y - this.split - 1) : this.start + row(y);
  }

  /** The pan setting that a line is shown with. */
  private linePan(y: number): number {
    return this.splitStill && y > this.split ? 0 : this.pan & 7;
  }

  /** Renders the visible width x height window as palette indices into out. */
  render(out: Uint8Array): void {
    const { width: w, height: h } = this;
    const [p0, p1, p2, p3] = this.planes;
    if (this.mode === 'planar16') {
      for (let y = 0; y < h; y++) {
        const base = this.lineStart(y);
        const o = y * w;
        const pan = this.linePan(y);
        for (let sx = 0; sx < w; sx++) {
          const px = sx + pan;
          const a = (base + (px >> 3)) & 0xffff;
          const m = 0x80 >> (px & 7);
          out[o + sx] =
            (p0[a] & m ? 1 : 0) | (p1[a] & m ? 2 : 0) | (p2[a] & m ? 4 : 0) | (p3[a] & m ? 8 : 0);
        }
      }
    } else if (this.mode === 'unchained256') {
      // In 256-color modes the pel panning value counts half pixels.
      for (let y = 0; y < h; y++) {
        const base = this.lineStart(y);
        const shift = this.linePan(y) >> 1;
        const o = y * w;
        for (let sx = 0; sx < w; sx++) {
          const px = sx + shift;
          out[o + sx] = this.planes[px & 3][(base + (px >> 2)) & 0xffff];
        }
      }
    } else {
      out.set(this.linear.subarray(0, SCREEN_WIDTH * 200));
    }
  }
}
