// Jelly picture (PSI), part 16 of Second Reality: a picture shoots up from
// below, lands and wobbles like jelly.
// Ported from reference/SecondReality/JPLOGO/JP.C, ASM.ASM and DOL.C.
//
//  - It comes in by raising the VGA's start address; nothing is drawn.
//  - The wobble moves its top and bottom like weights on a spring. All lines
//    in between are picked and stretched to fit, and squashing the picture
//    makes it bulge at the sides.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';
import { decodeUp } from '../techno/data';

const LINES = 400;
export const WIDTH = 184;
const [MIN_WIDTH, MAX_WIDTH] = [140, 244];
const BLANK = -1;

interface Data {
  sin: Int16Array;
  palette: Uint8Array;
  /** The picture, 400 lines of WIDTH pixels and a black one. */
  rows: Uint8Array[];
}

/** What the explanation views draw. */
export interface JellyProbe {
  rows: Uint8Array[];
  /** Screen lines of the top and bottom edge. */
  top: number;
  bottom: number;
  /** Picture line and width shown on each screen line, or a width of 0. */
  source: Int16Array;
  width: Int16Array;
}

let data: Data | null = null;

const i16 = (n: number) => (n << 16) >> 16;
const div = (a: number, b: number) => Math.trunc(a / b);

/** The movement of both edges, in 1/16 lines, at 70 / 4 steps a second. */
function springs(): { tops: Int16Array; bottoms: Int16Array } {
  const framey1 = new Int16Array(201);
  const framey2 = new Int16Array(201);
  let halt = false;
  let [y1, y1a, y2, y2a] = [0, 500, (LINES - 1) * 16, 500];
  let mika = 1;
  let a = 200;
  for (let frame = 0; frame < 200; frame++) {
    if (!halt) {
      // @code jelly.lines
      y1 = i16(y1 + y1a);
      y2 = i16(y2 + y2a);
      y2a = i16(y2a + 16);
      if (y2 > LINES * 16) {
        // the bottom edge hits the floor
        y2 = i16(y2 - y2a);
        y2a = div(i16(-y2a * mika), 8);
        if (mika < 4) mika += 3;
      }
      y1a = i16(y1a + 16);
      const la = a;
      a = i16(y2 - y1 - LINES * 16); // how far it is stretched
      if ((a & 0x8000) ^ (la & 0x8000)) y1a = div(i16(y1a * 7), 8);
      y1a = i16(y1a + div(a, 8));
      y2a = i16(y2a - div(a, 8));
      // @end
    }
    if (frame > 90) {
      if (y2 >= (LINES - 1) * 16) {
        y2 = LINES * 16;
        halt = true;
      } else {
        y2a = 8;
      }
      y1 = i16(y2 - LINES * 16);
    }
    framey1[frame] = y1;
    framey2[frame] = y2;
  }
  const between = (f: Int16Array) =>
    Int16Array.from({ length: 800 }, (_, i) => div(i16(f[i >> 2] * (3 - (i & 3)) + f[(i >> 2) + 1] * (i & 3)), 3));
  return { tops: between(framey1), bottoms: between(framey2) };
}

/** linezoom: draws one line of the picture, centered and stretched to a width. */
function lineZoom(vga: Vga, y: number, row: Uint8Array | null, width: number): void {
  const w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width));
  const left = 160 - w / 2;
  const count = w + 1;
  for (let x = 32; x < 288; x++) {
    let c = 0;
    if (row && x >= left && x < left + count) c = row[div((x - left) * (WIDTH + 1) + (count >> 1), count)];
    vga.planes[x & 3][y * 80 + (x >> 2)] = c;
  }
}

function* run({ sin, palette, rows }: Data, dis: Dis, vga: Vga): PartRun {
  const { tops, bottoms } = springs();
  vga.setMode('unchained256', LINES);
  vga.setPalette(0, palette);
  yield;
  vga.start = LINES * 80;
  yield;
  for (let y = 0; y < LINES; y++) lineZoom(vga, y, rows[y], WIDTH);

  const source = Int16Array.from({ length: LINES }, (_, y) => y);
  const widths = new Int16Array(LINES).fill(WIDTH);
  const probe: JellyProbe = { rows, top: 0, bottom: LINES, source, width: widths };
  dis.probe.jelly = probe;
  dis.mark('jelly.scroll');
  let a = 64;
  let y = LINES * 64;
  // @code jelly.scroll
  while (y > 0) {
    y = Math.max(0, y - a);
    a += 6;
    vga.start = (y >> 6) * 80;
    yield;
  }
  // @end
  yield;
  while (!dis.exit() && dis.musplus() < 4) yield;

  dis.mark('jelly.lines');
  // What every line should show, and what is on the screen. The original skips
  // lines that have not changed, but does not notice when one was blanked.
  const last = new Int32Array(LINES).fill(-2);
  const wanted = Int32Array.from({ length: LINES }, (_, n) => n * 1024 + WIDTH);
  const shown = wanted.slice();
  const update = () => {
    for (let n = 0; n < LINES; n++) {
      if (wanted[n] === shown[n]) continue;
      shown[n] = wanted[n];
      if (wanted[n] === BLANK) lineZoom(vga, n, null, 0);
      else lineZoom(vga, n, rows[wanted[n] >> 10], wanted[n] & 1023);
    }
  };
  let y1 = 0;
  let y2 = 0;
  for (let frame = 0; !dis.exit() && frame < 700; ) {
    yield;
    frame++;
    if (frame <= 511) {
      y1 = div(tops[frame], 16);
      y2 = div(bottoms[frame], 16);
    }
    const xsc = div(LINES - (y2 - y1), 8);
    for (let n = 0; n < LINES; n++) {
      if (n < y1 || n >= y2) {
        wanted[n] = BLANK;
      } else {
        // @code jelly.lines
        const b = div((n - y1) * LINES, y2 - y1); // the picture line to show
        const w = (WIDTH + div(sin[div(b * 32, 25)] * xsc + 32, 64)) & ~1; // bulges in the middle
        // @end
        const key = b * 1024 + w;
        if (last[n] !== key) {
          last[n] = key;
          wanted[n] = key;
        }
      }
      source[n] = wanted[n] === BLANK ? 0 : wanted[n] >> 10;
      widths[n] = wanted[n] === BLANK ? 0 : wanted[n] & 1023;
    }
    probe.top = y1;
    probe.bottom = y2;
    if (!dis.replaying) update();
  }
  update();
}

export const jelly: Part = {
  name: 'Jelly picture',
  async load() {
    if (data) return;
    const [sin, up] = await Promise.all(['jelly/sin1024.bin', 'jelly/picture.up'].map(loadAsset));
    const { width, palette, pixels } = decodeUp(new Uint8Array(up));
    palette.fill(0, 64 * 3, 65 * 3);
    const rows = Array.from({ length: LINES }, (_, y) => {
      const row = new Uint8Array(WIDTH + 2);
      row.set(pixels.subarray(y * width + 70, y * width + 70 + WIDTH));
      for (let x = 0; x < WIDTH; x++) row[x] ||= 64;
      row[WIDTH] = 65;
      return row;
    });
    data = { sin: new Int16Array(sin), palette, rows };
  },
  run(dis, vga) {
    if (!data) throw new Error('jelly: load() first');
    return run(data, dis, vga);
  },
};
