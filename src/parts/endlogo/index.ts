// End logo (part 18 of Second Reality): the last picture fades in from white,
// and out again when the music says so. Ported from
// reference/SecondReality/END/END.C, which is nearly the title picture's code.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';
import { decodeUp, packedRows, type PackedRows, type Picture } from '../techno/data';

let picture: Picture | null = null;
let packed: PackedRows | null = null;

const WHITE = new Uint8Array(255 * 3).fill(63);

export const endlogo: Part = {
  name: 'End logo',
  async load() {
    if (picture) return;
    const file = new Uint8Array(await loadAsset('endlogo/picture.up'));
    picture = decodeUp(file);
    packed = packedRows(file);
  },
  // The white screen that the city flight leaves.
  prepare(vga) {
    vga.setMode('unchained256', 200);
    vga.setPalette(0, WHITE);
  },
  *run(dis: Dis, vga: Vga): PartRun {
    if (!picture) throw new Error('endlogo: load() first');
    const { palette, pixels } = picture;
    dis.probe.packed = packed;
    dis.mark('endlogo.rows');
    yield;
    vga.setPalette(0, WHITE);
    vga.start = 0;
    vga.pan = 0;
    vga.height = 400;
    yield;
    for (let a = 0; a < 32; a++) yield;
    for (let i = 0; i < 320 * 400; i++) vga.planes[i & 3][i >> 2] = pixels[i];

    for (let c = 0; c <= 128; c++) {
      yield;
      vga.setPalette(0, palette.map((v) => ((128 - c) * 63 + v * c) >> 7), 255);
    }
    for (let a = 0; a < 5000 && !dis.exit(); a++) {
      yield;
      if (dis.musplus() > -16) break;
    }
    for (let c = 63; c >= 0; c--) {
      yield;
      vga.setPalette(0, palette.map((v) => (v * c) >> 6), 255);
    }
  },
};
