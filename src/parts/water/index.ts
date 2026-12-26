// Mirror ball scroller (TRUG), part 14 of Second Reality: a burning sword
// glides past and is reflected in mirror balls over rippling water.
// Ported from reference/SecondReality/WATER/DEMO.PAS and ROUTINES.ASM.
//
// The same trick as the mountain scroller: the scene is one ray-traced
// picture, and tables list on which screen pixels every pixel of the scrolling
// picture shows up. It can be in several places, since the balls are mirrors.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';

export const TEXT_W = 158;
export const TEXT_H = 34;
const PICTURE_W = 400;

interface Data {
  scene: Uint8Array;
  palette: Uint8Array;
  text: Uint8Array;
  pos: Uint16Array[];
}

let data: Data | null = null;

/**
 * Moves the palette one step toward a target, sending each color first. As in
 * the original, the inner loop runs to 3 instead of 2, so the next color's red
 * takes a step too.
 */
function fadeStep(vga: Vga, pal: Uint8Array, target: Uint8Array): void {
  for (let x = 0; x < 256; x++) {
    vga.setPalette(x, pal.subarray(x * 3, x * 3 + 3));
    for (let pf = 0; pf <= 3; pf++) pal[x * 3 + pf] += Math.sign(target[x * 3 + pf] - pal[x * 3 + pf]);
  }
}

function* run({ scene, palette, text, pos }: Data, dis: Dis, vga: Vga): PartRun {
  const screen = vga.linear;
  vga.setMode('chained256');
  vga.dac.fill(0);
  while (!dis.exit() && dis.musplus() < 0) yield;
  const startOrder = dis.musorder();

  screen.set(scene);
  const fbuf = new Uint8Array(TEXT_W * TEXT_H + 2);
  let sss = 0;
  const probe = { text: fbuf, pos, third: 0, column: TEXT_W - 1 };
  dis.probe.water = probe;
  dis.mark('water.scene');

  const scr = () => {
    probe.third = sss;
    const table = pos[sss];
    // @code water.scroll
    let si = 0;
    for (let bx = 0; bx < TEXT_W * TEXT_H; bx++) {
      for (let count = table[si++]; count > 0; count--) {
        const di = table[si++];
        screen[di] = fbuf[bx] || scene[di]; // 0 is see-through
      }
    }
    // @end
  };

  const target = new Uint8Array(769);
  target.set(palette);
  const pal = new Uint8Array(769);
  for (let y = 0; y <= 63 * 2; y++) {
    yield;
    if (y & 1) fadeStep(vga, pal, target);
    scr();
    sss = (sss + 1) % 3;
  }
  while (!dis.exit() && (dis.musorder() === startOrder || dis.musrow() < 16)) yield;

  dis.mark('water.scroll');
  sss = 0;
  let scp = 0;
  let fadeout = false;
  let fp = 0;
  target.fill(0);
  while (!dis.exit()) {
    yield;
    if (dis.musplus() === -11) fadeout = true;
    if (fadeout) fadeStep(vga, pal, target);
    scr();
    if (sss === 2) {
      sss = 0;
      fbuf.copyWithin(0, 1);
      for (let y = 0; y < TEXT_H; y++) fbuf[TEXT_W + y * TEXT_W] = text[y * PICTURE_W + scp];
      if (scp < 390) scp++;
      probe.column = (probe.column + TEXT_W - 1) % TEXT_W;
    } else {
      sss++;
    }
    if (fadeout && fp++ === 64) break;
  }
}

export const water: Part = {
  name: 'Mirror ball scroller',
  async load() {
    if (data) return;
    const [scene, picture, ...pos] = await Promise.all(
      ['scene', 'text', 'pos1', 'pos2', 'pos3'].map((n) => loadAsset(`water/${n}.bin`)),
    );
    data = {
      scene: new Uint8Array(scene),
      palette: new Uint8Array(picture, 0, 768),
      text: new Uint8Array(picture, 768),
      // @code water.scene
      // Not calculated here: the tables made in 1993 are loaded as they are.
      pos: pos.map((p) => new Uint16Array(p)),
      // @end
    };
  },
  run(dis, vga) {
    if (!data) throw new Error('water: load() first');
    return run(data, dis, vga);
  },
};
