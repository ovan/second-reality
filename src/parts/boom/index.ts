// Explosion (TRUG and WILDFIRE), part 3 of Second Reality: where the ships
// vanished, a shock wave runs toward the viewer until all is white.
// Ported from reference/SecondReality/PAM/OUTTAA.C, ASMYT.ASM and ANIM.C.
//
// It is a small film of 41 pictures, stored as changes. Two pages of video
// memory take turns, so every picture is stored as the changes to the one
// before the last, which is what its page still holds.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';

const PAGE = 0x4000;
const FRAMES_PER_PICTURE = 4;
/** How white each picture is, 63 at most. */
const WHITE = [
  63, 32, 16, 8, 4, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  1, 2, 4, 6, 9, 14, 20, 28, 37, 46, 56, 63, 63, 63, 63, 63,
];

/** What the explanation views draw. */
export interface FilmProbe {
  /** Pixels that were written for the current picture. */
  written: Uint8Array;
  /** Start of the page they are on. */
  page: number;
  bytes: number;
  picture: number;
}

let data: { animation: Int8Array; palette: Uint8Array } | null = null;

function* run({ animation, palette }: NonNullable<typeof data>, dis: Dis, vga: Vga): PartRun {
  const probe: FilmProbe = { written: new Uint8Array(64000), page: 0, bytes: 0, picture: 0 };
  while (!dis.exit() && dis.sync() < 10) yield;
  dis.probe.film = probe;
  dis.mark('boom.film');

  const whitened = (a: number) => palette.map((c) => (a ? Math.trunc((63 * a + (64 - a) * c) / 64) : c));
  yield;
  vga.setPalette(0, whitened(63));
  vga.setMode('unchained256', 200);
  let at = 0;
  /** ulosta_frame: applies the changes of one picture to a page. */
  const decode = (page: number) => {
    const from = at;
    probe.written.fill(0);
    // @code boom.film
    for (let pixel = 0; ; ) {
      const count = animation[at++];
      if (count === 0) break;
      if (count < 0) {
        pixel -= count; // leave some pixels as they are
        continue;
      }
      const color = animation[at++];
      for (const end = pixel + count; pixel < end; pixel++) {
        vga.planes[pixel & 3][page + (pixel >> 2)] = color;
        // @end
        probe.written[pixel] = 1;
        // @code boom.film
      }
    }
    // @end
    probe.bytes = at - from;
    at = (at + 15) & ~15; // pictures start at multiples of 16
  };
  let shown = 0;
  for (let f = 1; f <= 45 && !dis.exit(); f++) {
    for (let i = 0; i < FRAMES_PER_PICTURE; i++) yield;
    if (f <= 40) {
      const page = shown * PAGE;
      decode(page);
      vga.start = page;
      probe.page = page;
      probe.picture = f;
      shown ^= 1;
    }
    vga.setPalette(0, whitened(WHITE[f]));
  }
}

export const boom: Part = {
  name: 'Explosion',
  async load() {
    if (data) return;
    const [animation, palette] = await Promise.all(['boom/animation.bin', 'boom/palette.bin'].map(loadAsset));
    data = { animation: new Int8Array(animation), palette: new Uint8Array(palette) };
  },
  run(dis, vga) {
    if (!data) throw new Error('boom: load() first');
    return run(data, dis, vga);
  },
};
