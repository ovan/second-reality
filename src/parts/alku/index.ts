// Opening titles (WILDFIRE), part 1 of Second Reality: titles on black, then
// credits over a horizon that slowly scrolls by.
// Ported from reference/SecondReality/ALKU/MAIN.C, ASMYT.ASM and COPPER.ASM.
//
//  - Pixels have two parts: the picture uses the lower six bits, the text the
//    upper two. The palette decides whether the text shows at all, so it can be
//    drawn unseen and faded in.
//  - The picture scrolls by moving the VGA's start address over a wide picture.
//  - To stand still while the picture moves, the text has to move the other way
//    in memory. Only its edges are changed, with XOR. There are two copies of
//    everything, so that this happens on the one that is not on screen.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';

export const ROW = 176; // bytes per line: two copies of 352 pixels
const COPY = 88;
const TOP = 50; // first line of the picture
const FRAMES_PER_STEP = 9; // the picture moves one pixel in 9 frames
const FONT_W = 1500;
const TEXT_W = 352;
const TEXT_H = 186;

/** The letters in the order of the font picture; [ and ] are the Dolby logo. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXabcdefghijklmnopqrstuvwxyz0123456789!?,.:??()+-*=\'[]';

interface Data {
  /** 768 bytes of palette, then 640x200 pixels. */
  horizon: Uint8Array;
  font: Uint8Array;
}

let data: Data | null = null;

/** What the interrupt routines did in every frame. */
class Copper {
  /** Frames since this was last reset. */
  count = 0;
  start = 0;
  scroll = 0;
  palette: Uint8Array | null = null;
  /** Frames left of a fade, and what it adds to each color per frame (8.8). */
  fading = 0;
  fadeStep = new Int16Array(768);
  readonly fade = new Uint16Array(768);

  constructor(private readonly vga: Vga) {}

  frame(): void {
    const { vga } = this;
    vga.start = this.start;
    vga.pan = this.scroll;
    this.count++;
    if (this.palette) vga.setPalette(0, this.palette);
    this.palette = null;
    if (this.fading) {
      this.fading--;
      for (let i = 0; i < 768; i++) this.fade[i] += this.fadeStep[i];
      this.palette = Uint8Array.from(this.fade, (c) => c >> 8);
    }
  }
}

/** The palettes: the picture alone, with text, and the text alone. */
function makePalettes(source: Uint8Array): { palette: Uint8Array; palette2: Uint8Array; text: Uint8Array } {
  const palette = source.slice();
  const palette2 = source.slice();
  const text = new Uint8Array(768);
  for (let y = 192; y < 768; y++) {
    const shade = source[Math.floor(y / 192) * 3 + (y % 3)]; // colors 1 to 3 are those of the text
    // @code alku.titles
    text[y] = shade;
    palette2[y] = (shade * 63 + source[y % 192] * (63 - shade)) >> 6; // over the picture
    palette[y] = source[y % 192]; // the text cannot be seen
    // @end
  }
  return { palette, palette2, text };
}

/** Finds where every letter is, by the empty columns between them. */
function measure(font: Uint8Array): Map<string, { x: number; width: number }> {
  const letters = new Map<string, { x: number; width: number }>();
  const empty = (x: number) => {
    for (let y = 0; y < 30; y++) if (font[y * FONT_W + x]) return false;
    return true;
  };
  let x = 0;
  for (const letter of LETTERS) {
    while (x < FONT_W && empty(x)) x++;
    const start = x;
    while (x < FONT_W && !empty(x)) x++;
    letters.set(letter, { x: start, width: x - start });
  }
  letters.set(' ', { x: FONT_W - 20, width: 16 });
  return letters;
}

function* run({ horizon, font }: Data, dis: Dis, vga: Vga): PartRun {
  const copper = new Copper(vga);
  function* frame(): PartRun {
    yield;
    copper.frame();
  }
  const letters = measure(font);
  const { palette, palette2, text } = makePalettes(horizon.subarray(0, 768));
  const black = new Uint8Array(768);

  vga.setMode('unchained256', 400);
  vga.rowBytes = ROW;
  vga.split = 368; // below the picture the screen starts over, which is black
  vga.dac.fill(0);

  /** outline: 4 columns of the picture, every line twice, to both copies. */
  const outline = (column: number) => {
    for (const to of [column, column + COPY]) {
      for (let plane = 0; plane < 4; plane++) {
        const p = vga.planes[plane];
        const at = TOP * ROW + to;
        p[at - ROW * 2] = p[at - ROW] = 0;
        for (let y = 0; y < 150; y++) {
          p[at + y * 2 * ROW] = p[at + (y * 2 + 1) * ROW] = horizon[768 + y * 640 + column * 4 + plane];
        }
      }
    }
  };
  for (let a = 0; a < COPY; a++) outline(a);

  /** Calls draw for every pixel of a line of text centered on x. */
  const layOut = (x: number, line: string, draw: (x: number, y: number, bits: number) => void) => {
    const chars = [...line].map((c) => letters.get(c)!);
    x -= Math.trunc(chars.reduce((w, c) => w + c.width + 2, 0) / 2);
    for (const c of chars) {
      for (let i = 0; i < c.width; i++) {
        for (let y = 0; y < 30; y++) draw(x + i, y, (font[y * FONT_W + c.x + i] & 3) << 6);
      }
      x += c.width + 2;
    }
  };
  const print = (y0: number, line: string) =>
    layOut(160, line, (x, y, bits) => {
      vga.planes[x & 3][(y0 + y) * ROW + (x >> 2)] |= bits;
    });
  const removeText = (lines: number) => {
    for (const p of vga.planes) for (let a = 64 * 160; a < (64 + lines) * 160; a++) p[a] &= 63;
  };
  function* fade(from: Uint8Array, to: Uint8Array): PartRun {
    for (let a = 0; a < 64 && !dis.exit(); a++) {
      copper.palette = from.map((c, i) => (c * (64 - a) + to[i] * a) >> 6);
      while (copper.count < 1) yield* frame();
      copper.count = 0;
    }
  }
  function* waitFor(sync: number): PartRun {
    while (dis.sync() < sync && !dis.exit()) yield* frame();
  }

  dis.mark('alku.titles');
  const titles: [number, string][][] = [
    [[120, 'A'], [160, 'Future Crew'], [200, 'Production']],
    [[160, 'First Presented'], [200, 'at Assembly 93']],
    [[120, 'in'], [160, '['], [179, ']']],
  ];
  for (const [i, lines] of titles.entries()) {
    yield* waitFor(i + 1);
    for (const [y, line] of lines) print(y, line);
    yield* fade(black, text);
    while (copper.count < 300 && !dis.exit()) yield* frame();
    copper.count = 0;
    yield* fade(text, black);
    removeText(256);
  }
  yield* waitFor(4);

  // The credits, drawn to a buffer of their own.
  const tbuf = new Uint8Array(TEXT_W * TEXT_H);
  /** Where the text changes when it moves by 2 pixels: address and bits. */
  let edges: { plane: number; address: number; bits: number }[] = [];
  let a = 1; // pixels scrolled
  let p = 1; // the copy to show next
  function* scroll(moveText: boolean): PartRun {
    while (copper.count < FRAMES_PER_STEP) yield* frame();
    copper.count -= FRAMES_PER_STEP;
    if (moveText) {
      // @code alku.credits
      const at = a + p * COPY * 4;
      for (const { plane, address, bits } of edges) {
        const x = at + plane;
        vga.planes[x & 3][address + (x >> 2)] ^= bits;
      }
      // @end
    }
    // @code alku.scroll
    copper.start = (a >> 2) + p * COPY; // 4 pixels to a byte
    copper.scroll = (a & 3) * 2; // and the rest by panning
    if ((a & 3) === 0) outline((a >> 2) + 86); // the next columns, out of sight
    a++;
    p ^= 1;
    // @end
  }
  /** Draws the credits where they will be when the picture is at `to`. */
  const makeText = (to: number) => {
    edges = [];
    for (let plane = 0; plane < 4; plane++) {
      for (let x = plane; x < 320; x += 4) {
        for (let y = 1; y < 184; y++) {
          const before = x < 2 ? tbuf[(y - 1) * TEXT_W + x + TEXT_W - 2] : tbuf[y * TEXT_W + x - 2];
          const bits = tbuf[y * TEXT_W + x] ^ before;
          if (bits) edges.push({ plane, address: (x >> 2) + (y + 100) * ROW, bits });
        }
      }
    }
    for (let x = 2; x < 320; x++) {
      const plane = vga.planes[(x + to) & 3];
      for (let y = 1; y < 184; y++) {
        const address = (y + 100) * ROW + ((x + to) >> 2);
        plane[address] ^= tbuf[y * TEXT_W + x - 2];
        plane[address + COPY] ^= tbuf[y * TEXT_W + x - 1];
      }
    }
  };

  dis.mark('alku.scroll');
  copper.fade.fill(0);
  copper.fadeStep = Int16Array.from(palette, (c) => c * 2);
  copper.fading = 128;
  copper.count = 0;
  while (copper.fading && !dis.exit()) yield* scroll(false);

  const credits: [number, string][][] = [
    [[50, 'Graphics'], [90, 'Marvel'], [130, 'Pixel']],
    [[50, 'Music'], [90, 'Purple Motion'], [130, 'Skaven']],
    [[30, 'Code'], [70, 'Psi'], [110, 'Trug'], [148, 'Wildfire']],
    [[50, 'Additional Design'], [90, 'Abyss'], [130, 'Gore']],
  ];
  let shown = 0;
  let f = 60;
  while (a < 320 && !dis.exit()) {
    if (f === 0) {
      copper.fadeStep = Int16Array.from(palette2, (c, i) => (c - palette[i]) * 4);
      copper.fading = 64;
      f += 20;
    } else if (f === 50) {
      copper.fadeStep = Int16Array.from(palette2, (c, i) => (palette[i] - c) * 4);
      copper.fading = 64;
      f++;
    } else if (f > 50 && !copper.fading) {
      copper.palette = palette;
      tbuf.fill(0);
      for (const [y0, line] of credits[shown] ?? []) {
        layOut(160, line, (x, y, bits) => {
          tbuf[(y0 + y) * TEXT_W + x] = bits;
        });
      }
      removeText(266);
      shown++;
      while ((a & 1 || dis.sync() < 4 + shown) && !dis.exit() && a < 319) yield* scroll(false);
      if (a < 320 - 12) {
        const to = a + 16;
        makeText(to);
        while (a <= to && !dis.exit()) yield* scroll(false);
      }
      if (shown === 1) dis.mark('alku.credits');
      f = 0;
    } else {
      f++;
    }
    yield* scroll(true);
  }
  if (f > 7) yield* fade(palette2, palette);
  removeText(256);
}

export const alku: Part = {
  name: 'Opening titles',
  async load() {
    if (data) return;
    const [horizon, font] = await Promise.all(['alku/horizon.bin', 'alku/font.bin'].map(loadAsset));
    data = { horizon: new Uint8Array(horizon), font: new Uint8Array(font) };
  },
  run(dis, vga) {
    if (!data) throw new Error('alku: load() first');
    return run(data, dis, vga);
  },
};

/** The 64 colors the horizon has once it is faded in, 6-bit rgb. */
export const horizonPalette = (): Uint8Array => data!.horizon.subarray(0, 64 * 3);

/** The right half of the horizon, where the scrolling ends. */
export function horizonEnd(): { palette: Uint8Array; pixels: Uint8Array } {
  const { horizon } = data!;
  const pixels = new Uint8Array(320 * 150);
  for (let y = 0; y < 150; y++) pixels.set(horizon.subarray(768 + y * 640 + 320, 768 + (y + 1) * 640), y * 320);
  return { palette: horizonPalette(), pixels };
}
