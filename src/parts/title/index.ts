// Title picture (part 4 of Second Reality): the logo fades in from white.
// Ported from reference/SecondReality/BEG/BEG.C.
//
// It ends the intro: the explosion before it leaves a white screen. MUSIC1
// starts right after it, and the picture stays until Glenz wipes it away.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';
import { decodeUp, type Picture } from '../techno/data';

let picture: Picture | null = null;

const WHITE = new Uint8Array(255 * 3).fill(63);

function drawPicture(vga: Vga): void {
  for (let i = 0; i < 320 * 400; i++) vga.planes[i & 3][i >> 2] = picture!.pixels[i];
}

/** Puts the finished title on screen, for starting at Glenz. */
export function showTitle(vga: Vga): void {
  vga.setMode('unchained256', 400);
  drawPicture(vga);
  vga.setPalette(0, picture!.palette);
  vga.setPalette(255, [0, 0, 0]);
}

export const title: Part = {
  name: 'Title picture',
  async load() {
    picture ??= decodeUp(new Uint8Array(await loadAsset('title/picture.up')));
  },
  // The white screen that the explosion leaves.
  prepare(vga) {
    vga.setMode('unchained256', 400);
    vga.setPalette(0, WHITE);
  },
  *run(dis: Dis, vga: Vga): PartRun {
    if (!picture) throw new Error('title: load() first');
    const { palette } = picture;
    for (const p of vga.planes) p.fill(15);
    dis.mark('title.fade');
    for (let a = 0; a < 32 && !dis.exit(); a++) yield;
    vga.setPalette(0, WHITE);
    vga.setPalette(255, [0, 0, 0]);
    vga.start = 0;
    vga.height = 400;
    drawPicture(vga);
    // @code title.fade
    for (let c = 0; c <= 128 && !dis.exit(); c++) {
      const pal2 = palette.map((v) => ((128 - c) * 63 + v * c) >> 7);
      yield;
      vga.setPalette(0, pal2, 254);
    }
    // @end
    vga.setPalette(0, palette, 254);
  },
};
