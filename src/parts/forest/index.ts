// Mountain scroller (TRUG), part 8 of Second Reality: "Another way to scroll"
// slides over a hill behind some leaves.
// Ported from reference/SecondReality/FOREST/READ2.PAS and ROUTINES.ASM.
//
// Nothing is projected while it runs. The text scrolls in a flat 237x31 buffer,
// and a table made in a ray tracer lists, for every pixel of that buffer, the
// screen addresses it lands on. Pixels behind leaves are simply not listed.
// The table is split in three interlaced parts, one drawn per frame.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';

const TEXT_W = 640;
const FONT_W = 237;
const FONT_H = 31;
/** Text columns already on the hill when it appears. */
const FIRST_COLUMNS = 133;

interface Data {
  /** 768 bytes of palette, then 320x200 pixels. */
  hill: Uint8Array;
  text: Uint8Array;
  pos: Uint16Array[];
}

let data: Data | null = null;

/** Moves every color one step toward its target. */
function fadeStep(pal: Uint8Array, target: Uint8Array): void {
  for (let i = 0; i < 768; i++) pal[i] += Math.sign(target[i] - pal[i]);
}

/** Blacks out the hill (0..31) and the text on it (128..159), leaving the leaves. */
function leavesOnly(pal: Uint8Array): Uint8Array {
  // @code forest.tint
  const leaves = pal.slice();
  leaves.fill(0, 0, 32 * 3);
  leaves.fill(0, 128 * 3, 160 * 3);
  // @end
  return leaves;
}

function* run({ hill, text, pos }: Data, dis: Dis, vga: Vga): PartRun {
  // @code forest.tint
  const fbuf = text.map((c) => (c > 0 ? c + 128 : 0));
  // @end
  const pal = hill.subarray(0, 768);
  const hback = hill.subarray(768);
  const font = new Uint8Array(FONT_W * FONT_H);
  const screen = vga.linear;
  let scp = FIRST_COLUMNS;
  let sss = 0;

  vga.setMode('chained256');
  vga.dac.fill(0);
  screen.set(hback);

  // For the explanation views.
  const probe = { text: font, pos, third: 0, column: FONT_W - 1 };
  dis.probe.forest = probe;
  dis.mark('forest.scroll');

  const putrouts = (table: Uint16Array) => {
    // @code forest.scroll
    let si = 0;
    for (let bx = 0; bx < FONT_W * FONT_H; bx++) {
      for (let count = table[si++]; count > 0; count--) {
        const di = table[si++];
        screen[di] = hback[di] + font[bx];
      }
    }
    // @end
  };

  const scr = () => {
    probe.third = sss;
    // @code forest.thirds
    putrouts(pos[sss]);
    if (sss === 2) {
      font.copyWithin(0, 1);
      for (let y = 0; y < FONT_H; y++) {
        font[y * FONT_W + FONT_W - 1] = fbuf[y * TEXT_W + scp];
      }
      if (scp < TEXT_W - 1) scp++;
      probe.column = (probe.column + FONT_W - 1) % FONT_W;
    }
    sss = sss === 2 ? 0 : sss + 1;
    // @end
  };

  // The leaves fade in alone.
  const leaves = leavesOnly(pal);
  const fpal = new Uint8Array(768);
  for (let y = 0; y < 64; y++) {
    yield;
    vga.setPalette(0, fpal);
    fadeStep(fpal, leaves);
  }
  fpal.set(leaves);
  vga.setPalette(0, fpal);

  for (let y = 0; y < FONT_H; y++) {
    font.set(fbuf.subarray(y * TEXT_W, y * TEXT_W + FIRST_COLUMNS), y * FONT_W + FONT_W - FIRST_COLUMNS);
  }
  while (!dis.exit() && dis.musplus() < 0) yield;

  // The hill and the text fade in at half speed, already scrolling.
  for (let y = 0; y <= 63 * 2; y++) {
    yield;
    if (y & 1) {
      vga.setPalette(0, fpal, 177);
      fadeStep(fpal, pal);
    }
    scr();
  }

  // Scroll until 11 rows before the next marker, then fade to black.
  fpal.set(pal);
  const black = new Uint8Array(768);
  let fadeout = false;
  let fp = 0;
  for (let frame = 0; !dis.exit(); frame++) {
    yield;
    if (frame === 70 * 8) dis.mark('forest.tint');
    if (frame === 70 * 17) dis.mark('forest.thirds');
    if (dis.musplus() === -11) fadeout = true;
    if (fadeout) {
      vga.setPalette(0, fpal);
      fadeStep(fpal, black);
    }
    scr();
    if (fadeout && fp++ === 64) break;
  }
}

export const forest: Part = {
  name: 'Mountain scroller',
  async load() {
    if (data) return;
    const get = async (name: string) => {
      const r = await fetch(`${import.meta.env.BASE_URL}assets/forest/${name}`);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return r.arrayBuffer();
    };
    const [hill, text, ...pos] = await Promise.all(
      ['hill.bin', 'text.bin', 'pos1.bin', 'pos2.bin', 'pos3.bin'].map(get),
    );
    data = {
      hill: new Uint8Array(hill),
      text: new Uint8Array(text),
      pos: pos.map((p) => new Uint16Array(p)),
    };
  },
  run(dis, vga) {
    if (!data) throw new Error('forest: load() first');
    return run(data, dis, vga);
  },
};
