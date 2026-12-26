// Credits (part 19 of Second Reality): for each part a picture slides in from
// the right and the names from below. Ported from
// reference/SecondReality/CREDITS/MAIN.C and TWEAK.ASM.
//
// The texts are those of the released program, where some names were added
// after the published source. The drawing between two screens took a moment in
// 1993; here it takes no time.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';
import { Font } from '../font';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/?!:,."()+-';
/** Memory rows are 640 pixels wide, of which 320 show. */
const ROW = 160;
/** Where the upper half of the screen starts: row 200 in memory. */
const UPPER = ROW * 200;

interface Screen {
  palette: Uint8Array;
  pixels: Uint8Array;
  text: Uint8Array[];
}

export interface CreditsProbe {
  screen: number;
  /** Frames since the picture started to move, and how long it takes in all. */
  frame: number;
  /** For each frame, how far the names are down (0 to 200) and the picture is off center. */
  down: number[];
  aside: number[];
  text: Uint8Array[];
  font: Font;
}

let font: Font | null = null;
let screens: Screen[] = [];

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

/** The picture's colors move up by 16, to make room for the font's grays. */
function creditsPalette(original: Uint8Array): Uint8Array {
  const palette = original.slice();
  palette.set(original.subarray(0, 768 - 16 * 3), 16 * 3);
  for (let a = 0; a < 10; a++) palette.fill(7 * a, a * 3, a * 3 + 3);
  return palette;
}

// @code credits.lines
/** tw_putpixel: counts 320 pixels to a row, although rows are 640 wide. */
function putPixel(vga: Vga, x: number, y: number, color: number): void {
  vga.planes[x & 3][y * 80 + (x >> 2)] = color;
}

function printCentered(vga: Vga, f: Font, text: Uint8Array, y: number): void {
  const left = 160 - (f.measure(text) >> 1);
  for (let line = 0; line < f.height; line++) {
    for (const [x, color] of f.line(text, line)) putPixel(vga, left + x, y + line, color);
  }
}
// @end

// @code credits.split
/** Places both halves; y is how far the names are down, times 128. */
function place(vga: Vga, y: number, side: 1 | -1): void {
  vga.split = (y >> 7) + 200;
  const x = 320 + side * Math.trunc(y / 80);
  slide(vga, x);
}
// @end

// @code credits.slide
/** Shows memory from pixel x on: whole bytes by address, the rest by panning. */
function slide(vga: Vga, x: number): void {
  vga.start = UPPER + (x >> 2);
  vga.pan = (x & 3) * 2;
}

/** All positions of a screen: in ever slower, still, out ever faster. */
function path(): [y: number, side: 1 | -1][] {
  const steps: [number, 1 | -1][] = [];
  for (let y = 200 * 128; y > 0; y = Math.trunc((y * 12) / 13)) steps.push([y, -1]);
  for (let a = 0, y = steps.at(-1)![0]; a < 200; a++) steps.push([y, -1]);
  for (let y = 0, v = 0; y < 200 * 128; y += v, v += 15) steps.push([y, 1]);
  return steps;
}
// @end

const PATH = path();
const STILL_FROM = PATH.length - 200 - PATH.filter(([, side]) => side > 0).length;

function* show(dis: Dis, vga: Vga, screen: Screen, draw: boolean, probe: CreditsProbe): PartRun {
  vga.split = 400;
  for (const p of vga.planes) p.fill(0, 0, 0x4000);
  vga.start = UPPER;
  yield;
  vga.setPalette(0, screen.palette);
  if (draw) {
    screen.text.forEach((line, i) => printCentered(vga, font!, line, 16 + i * (font!.height + 10)));
    for (let y = 0; y < 100; y++) {
      for (let x = 0; x < 160; x++) putPixel(vga, 400 + x, 400 + y * 2, screen.pixels[y * 160 + x] + 16);
    }
  }
  for (let i = 0; i < PATH.length; i++) {
    if (dis.exit() && i >= STILL_FROM && i < STILL_FROM + 200) continue;
    yield;
    probe.frame = i;
    place(vga, ...PATH[i]);
  }
}

export const credits: Part = {
  name: 'Credits',
  async load() {
    if (font) return;
    const [pictures, pixels, texts] = await Promise.all(
      ['pictures.bin', 'font.bin', 'texts.json'].map((n) => loadAsset(`credits/${n}`)),
    );
    const lines: string[][] = JSON.parse(new TextDecoder().decode(texts));
    screens = lines.map((text, i) => {
      const from = i * (768 + 16000);
      return {
        palette: creditsPalette(new Uint8Array(pictures, from, 768)),
        pixels: new Uint8Array(pictures, from + 768, 16000),
        text: text.map(ascii),
      };
    });
    font = new Font(new Uint8Array(pixels), 1500, 32, ascii(LETTERS), { x: 1500 - 32, width: 8 });
  },
  prepare(vga) {
    vga.dac.fill(0);
  },
  *run(dis: Dis, vga: Vga): PartRun {
    if (!font) throw new Error('credits: load() first');
    // tw_opengraph: 640 pixels per row, each row shown twice.
    vga.setMode('unchained256', 400);
    vga.rowBytes = ROW;
    vga.rowLines = 2;
    vga.splitStill = true;
    const probe: CreditsProbe = {
      screen: 0, frame: 0, text: [], font,
      down: PATH.map(([y]) => y >> 7),
      aside: PATH.map(([y, side]) => -side * Math.trunc(y / 80)),
    };
    dis.probe.credits = probe;
    for (let i = 0; i < screens.length && !dis.exit(); i++) {
      if (i === 0) dis.mark('credits.split');
      if (i === 7) dis.mark('credits.slide');
      if (i === 14) dis.mark('credits.lines');
      probe.screen = i;
      probe.text = screens[i].text;
      // Replays leave out screens that are drawn over before the wanted frame.
      const draw = i === screens.length - 1 || dis.replaying <= PATH.length + 1;
      yield* show(dis, vga, screens[i], draw, probe);
    }
  },
};
