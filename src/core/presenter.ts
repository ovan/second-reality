import { SCREEN_WIDTH, type Vga } from './vga';

// Draws the VGA's visible window to a canvas at native resolution; CSS scales
// it up with nearest-neighbor filtering to a 4:3 box, as a CRT showed it.
export class Presenter {
  private readonly ctx: CanvasRenderingContext2D;
  private image: ImageData;
  private readonly indices = new Uint8Array(640 * 400);
  private readonly lut = new Uint32Array(256);

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas not available');
    this.ctx = ctx;
    this.image = ctx.createImageData(SCREEN_WIDTH, 200);
    new ResizeObserver(() => this.fit()).observe(canvas.parentElement!);
  }

  /** Draws the screen. With mix, alternating pictures are blended (Vga.flicker). */
  present(vga: Vga, mix = false): void {
    const { width: w, height: h } = vga;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.image = this.ctx.createImageData(w, h);
      this.fit();
    }
    const dac = vga.dac;
    for (let i = 0; i < 256; i++) {
      // 6-bit DAC value to 8 bits, little-endian ABGR.
      const r = (dac[i * 3] << 2) | (dac[i * 3] >> 4);
      const g = (dac[i * 3 + 1] << 2) | (dac[i * 3 + 1] >> 4);
      const b = (dac[i * 3 + 2] << 2) | (dac[i * 3 + 2] >> 4);
      this.lut[i] = 0xff000000 | (b << 16) | (g << 8) | r;
    }
    vga.render(this.indices);
    const px = new Uint32Array(this.image.data.buffer);
    const n = w * h;
    for (let i = 0; i < n; i++) px[i] = this.lut[this.indices[i]];
    if (mix && vga.flicker) {
      const { start, pan, split } = vga;
      Object.assign(vga, vga.flicker);
      vga.render(this.indices);
      Object.assign(vga, { start, pan, split });
      for (let i = 0; i < n; i++) {
        const c = this.lut[this.indices[i]];
        px[i] = 0xff000000 | (((px[i] & 0xfefefe) >>> 1) + ((c & 0xfefefe) >>> 1));
      }
    }
    this.ctx.putImageData(this.image, 0, 0);
  }

  /** Sizes the canvas to its parent. Happens by itself, but only after layout. */
  fit(): void {
    const box = this.canvas.parentElement!;
    const scale = Math.min(box.clientWidth / 4, box.clientHeight / 3);
    this.canvas.style.width = `${Math.floor(scale * 4)}px`;
    this.canvas.style.height = `${Math.floor(scale * 3)}px`;
    // Skipping lines to shrink a picture would make patterns that are not there,
    // and thin letters look ragged when only some of their pixels are doubled.
    const shrunk = scale * 3 * devicePixelRatio < this.canvas.height;
    const uneven = this.canvas.width > SCREEN_WIDTH && scale * 4 * devicePixelRatio < this.canvas.width * 2;
    this.canvas.style.imageRendering = shrunk || uneven ? 'auto' : 'pixelated';
  }
}
