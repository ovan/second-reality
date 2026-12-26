// Building blocks for the live pictures, shared by the explanation panel and the
// introduction. Amber always means "this one, now".

import type { Vga } from '../core/vga';

export const AMBER = '#ffb52e';
export const AMBER_PX = 0xff2eb5ff; // the same color as little-endian ABGR
export const BLACK_PX = 0xff000000;

export function element(tag: string, className: string, text = ''): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}

/** A captioned pixel canvas. */
export class Figure {
  readonly el = element('figure', 'fig');
  readonly frame = element('div', 'fig-frame');
  readonly px: Uint32Array;
  readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly caption: HTMLElement;

  constructor(label: string, w: number, h: number, aspect = '4 / 3') {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.style.aspectRatio = aspect;
    this.ctx = canvas.getContext('2d')!;
    this.image = this.ctx.createImageData(w, h);
    this.px = new Uint32Array(this.image.data.buffer);
    if (aspect === '4 / 3') this.el.classList.add('tall');
    this.caption = element('figcaption', '', label);
    this.frame.append(canvas);
    this.el.append(this.caption, this.frame);
  }

  set label(text: string) {
    if (this.caption.textContent !== text) this.caption.textContent = text;
  }

  /** Marks the figure as the one being drawn right now. */
  set active(on: boolean) {
    this.el.classList.toggle('active', on);
  }

  flush(): void {
    this.ctx.putImageData(this.image, 0, 0);
  }
}

export function row(...figures: Figure[]): HTMLElement {
  const e = element('div', 'fig-row');
  e.append(...figures.map((f) => f.el));
  return e;
}

export function dacPixels(vga: Vga): Uint32Array {
  return Uint32Array.from({ length: 256 }, (_, i) => {
    const [r, g, b] = vga.dac.subarray(i * 3, i * 3 + 3);
    return 0xff000000 | ((b * 4) << 16) | ((g * 4) << 8) | (r * 4);
  });
}

/** Video memory from byte `from`, laid out `stride` bytes per line, in color. */
export function drawMemory(vga: Vga, from: number, stride: number, rows: number, out: Uint32Array): void {
  const lut = dacPixels(vga);
  const [p0, p1, p2, p3] = vga.planes;
  let o = 0;
  for (let i = 0; i < stride * rows; i++) {
    const a = from + i;
    if (vga.mode === 'planar16') {
      for (let b = 7; b >= 0; b--) {
        out[o++] = lut[
          ((p0[a] >> b) & 1) | (((p1[a] >> b) & 1) << 1) | (((p2[a] >> b) & 1) << 2) | (((p3[a] >> b) & 1) << 3)
        ];
      }
    } else {
      out[o++] = lut[p0[a]];
      out[o++] = lut[p1[a]];
      out[o++] = lut[p2[a]];
      out[o++] = lut[p3[a]];
    }
  }
}

/** Outlines the visible window on a memory figure that starts at byte `from`. */
export function placeWindow(box: HTMLElement, vga: Vga, from: number, stride: number, rows: number): void {
  const planar = vga.mode === 'planar16';
  const perByte = planar ? 8 : 4;
  const width = stride * perByte;
  const offset = vga.start - from;
  const x = (offset % stride) * perByte + (planar ? vga.pan & 7 : (vga.pan & 7) >> 1);
  const y = Math.floor(offset / stride);
  const h = (vga.height * vga.rowBytes) / vga.rowLines / stride;
  box.style.left = `${(x / width) * 100}%`;
  box.style.top = `${(y / rows) * 100}%`;
  box.style.width = `${(vga.width / width) * 100}%`;
  box.style.height = `${(h / rows) * 100}%`;
}
