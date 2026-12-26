// The "copper" of the plasma and cube program (reference/SecondReality/PLZPART/
// COPPER.ASM): routines a timer interrupt ran once per frame, named after the
// Amiga chip that changes display settings while the screen is being drawn.
// They move the plasma, fade the palette and drive the VGA's split screen, no
// matter how long the main program takes to draw.

import type { Vga } from '../../core/vga';

/** Line of the split while the plasma stands still. */
const REST = 60;

export class Copper {
  /** 0 when idle, else a step counter: 1..64 drop, 65..96 or 128..255 fade in. */
  drop = 0;
  /** Added to the palette every frame of a fade, as 8.8 fixed point. */
  fadeStep: Int16Array = new Int16Array(768);
  start = 0;
  plasma = true;
  /** Positions of the eight waves, four for each of the two plasmas. */
  k = [3500, 2300, 3900, 3670];
  l = [1000, 2000, 3000, 4000];
  /** What l and k jump to after a drop. */
  next: number[] = [...this.l, ...this.k];

  /** Pel panning for the next frame. */
  scroll = 0;
  /** Colors to send on the next frame (cop_pal). */
  palette: Uint8Array | null = null;

  private odd = false;
  private readonly fade = new Uint16Array(768);

  constructor(private readonly vga: Vga) {}

  /** One frame: what copper1 and copper2 did around the vertical retrace. */
  frame(): void {
    const { vga } = this;
    const shown = { start: this.start, pan: vga.pan, split: vga.split };
    vga.start = this.start;
    vga.pan = this.scroll;
    if (this.palette) vga.setPalette(0, this.palette);
    this.palette = null;
    if (this.plasma) {
      this.pompota();
      this.moveplz();
    }
    if (this.drop) this.doDrop();
    // While it drops, the split does not alternate but moves on every frame.
    if (this.drop) shown.split = vga.split;
    vga.flicker = this.plasma ? shown : null;
  }

  /** Clears the color shown by the fade, but not its fraction, as the original did. */
  clearFade(): void {
    for (let i = 0; i < 768; i++) this.fade[i] &= 0xff;
  }

  /** "Bounce": every other frame is one line lower and two pixels to the left. */
  private pompota(): void {
    // @code plasma.weave
    this.odd = !this.odd;
    this.scroll = this.odd ? 0 : 4;
    this.vga.split = this.odd ? REST + 1 : REST;
    // @end
  }

  private moveplz(): void {
    const move = (p: number[], by: number[]) => by.forEach((d, i) => (p[i] = (p[i] + d) & 4095));
    move(this.k, [-3, -2, 1, 2]);
    move(this.l, [-1, -2, 2, 3]);
  }

  private doDrop(): void {
    this.drop++;
    // @code plasma.drop
    if (this.drop <= 64) {
      const fall = Math.trunc((Math.trunc((this.drop * this.drop) / 4) * 43) / 128);
      this.vga.split = REST + fall; // line 400 is the bottom of the screen
      return;
    }
    // @end
    if (this.drop >= 256 || (this.drop > 96 && this.drop < 128)) {
      this.drop = 0;
      return;
    }
    if (this.drop === 65) {
      this.sendFade();
      this.vga.split = 400;
      this.l = this.next.slice(0, 4);
      this.k = this.next.slice(4);
      return;
    }
    this.vga.split = REST;
    // @code plasma.palette
    for (let i = 0; i < 768; i++) this.fade[i] += this.fadeStep[i];
    // @end
    this.sendFade();
  }

  private sendFade(): void {
    this.palette = Uint8Array.from(this.fade, (c) => c >> 8);
  }
}
