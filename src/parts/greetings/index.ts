// Greetings (part 20 of Second Reality): the text that ends the demo rolls up
// the screen in 640x400. Ported from reference/SecondReality/ENDSCRL/MAIN.C,
// with what the released program does differently: another font, 25 lines high,
// and two commands in the text file.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';
import { Font } from '../font';

/** Rows that the text goes around in: one more than the screen shows. */
const RING = 401;
const ROW = 80;
const NEWLINE = 10;
const ZERO = 48;

export interface GreetingsProbe {
  text: Uint8Array;
  /** Start of the current text line in text. */
  at: number;
  chars: Uint8Array;
  /** Which line of the letters is being written, and where. */
  line: number;
  height: number;
  left: number;
  y: number;
  font: Font;
  /** The released programs in playing order, with their size in KB. */
  programs: [string, number][];
}

let font: Font | null = null;
let text = new Uint8Array();
let programs: [string, number][] = [];

function* run(f: Font, dis: Dis, vga: Vga): PartRun {
  yield;
  vga.setMode('planar16', 400, 640);
  vga.setPalette(1, [20, 20, 20, 40, 40, 40]);
  vga.setPalette(3, new Uint8Array(13 * 3).fill(60));

  const probe: GreetingsProbe = {
    text, at: 0, chars: new Uint8Array(), line: 0, height: 0, left: 0, y: 0, font: f, programs,
  };
  dis.probe.greetings = probe;
  dis.mark('greetings.ring');
  const scan = [0, 1, 2, 3].map(() => new Uint8Array(ROW));
  let next = 0;
  let command = 0;
  let chars = text.subarray(0, 0);
  let left = 0;
  let line = 0;
  let height = f.height;
  let yscrl = 0;
  for (let step = 0; !dis.exit(); step++) {
    if (step === 2600) dis.mark('greetings.planes');
    if (step === 5200) dis.mark('greetings.script');
    if (step === 7800) dis.mark('greetings.loader');
    // @code greetings.ring
    yield;
    yield; // 35 lines a second
    // @end
    // @code greetings.script
    if (line === 0) {
      const from = next;
      const end = text.indexOf(NEWLINE, from);
      next = end + 1;
      chars = text.subarray(from, end);
      command = text[from];
      left = (639 - f.measure(chars)) >> 1;
      height = f.height;
      if (command === '['.charCodeAt(0)) {
        // A gap of two digits. Where there is only one, the end of the line
        // is taken for the second, as in 1993, and [8 leaves 42 lines.
        height = (text[from + 1] - ZERO) * 10 + text[from + 2] - ZERO;
        chars = chars.subarray(0, 0);
      }
      probe.at = from;
    }
    // @end
    Object.assign(probe, { chars, line, height, left, y: yscrl });

    // Replays leave out lines that are written over before the wanted frame.
    if (dis.replaying <= RING * 2 + 2) {
      // @code greetings.planes
      for (const s of scan) s.fill(0);
      for (const [dx, color] of f.line(chars, line)) {
        const x = left + dx;
        for (let p = 0; p < 4; p++) {
          if ((color >> p) & 1) scan[p][x >> 3] ^= 0x80 >> (x & 7);
        }
      }
      // @end
      // @code greetings.ring
      for (let p = 0; p < 4; p++) {
        vga.planes[p].set(scan[p], yscrl * ROW);
        vga.planes[p].set(scan[p], (yscrl + RING) * ROW);
      }
      // @end
    }
    // @code greetings.ring
    yscrl = (yscrl + 1) % RING;
    vga.start = yscrl * ROW + ROW;
    // @end
    // @code greetings.script
    line = (line + 1) % height;
    if (command === '%'.charCodeAt(0)) return;
    // @end
  }
}

export const greetings: Part = {
  name: 'Greetings',
  async load() {
    if (font) return;
    const [pixels, order, script, list] = await Promise.all(
      ['font.bin', 'order.bin', 'text.bin', 'programs.json'].map((n) => loadAsset(`greetings/${n}`)),
    );
    text = new Uint8Array(script);
    programs = JSON.parse(new TextDecoder().decode(list));
    font = new Font(new Uint8Array(pixels), 1550, 25, new Uint8Array(order), { x: 1550 - 20, width: 16 });
  },
  prepare(vga) {
    vga.dac.fill(0);
  },
  run(dis, vga) {
    if (!font) throw new Error('greetings: load() first');
    return run(font, dis, vga);
  },
};
