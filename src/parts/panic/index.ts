// Panicfake (WILDF), part 7 of Second Reality: the picture collapses like a
// CRT being switched off. Ported from reference/SecondReality/PANIC/SHUTDOWN.C.
//
// This part has no picture of its own. It works on what Techno left in video
// memory (the picture in the right half of a 640x400 Mode X screen) and on the
// palette still in the DAC. The shrinking is mostly done by the VGA:
//  1. Every 4th line is copied to the left half: a quarter-height picture.
//  2. Doubling each scanline shows that at half height; then doubling the line
//     offset skips every other line, which halves it again.
//  3. From there, lines are copied inside video memory, 4 pixels per byte.
//  4. The last line is eaten from both ends, leaving one dot that pulses out.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { techno, showTroll } from '../techno';

const ROW = 160; // bytes per 640-pixel line
const LINE_BYTES = 160; // copyline() moves 80 words

function putPixel(vga: Vga, x: number, y: number, color: number): void {
  vga.planes[x & 3][(y * ROW + (x >> 2)) & 0xffff] = color;
}

function getPixel(vga: Vga, x: number, y: number): number {
  return vga.planes[x & 3][(y * ROW + (x >> 2)) & 0xffff];
}

function* run(dis: Dis, vga: Vga): PartRun {
  dis.mark('panic.collapse');
  // Fade i / 64 of the way to white; color 0 (the border) stays black.
  const base = vga.dac.slice();
  const fade = (i: number) => base.map((c, n) => (n < 3 ? 0 : (i * 63 + c * (64 - i)) >> 6));

  for (let x = 0; x < 320; x++) putPixel(vga, x, 0, 0);
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 320; x++) putPixel(vga, x, y + 150, getPixel(vga, x + 320, y * 4));
  }

  // Half height: 200 double-height lines. The background flashes white.
  yield;
  vga.start = 100 * ROW;
  vga.pan = 0;
  vga.height = 200;
  vga.setPalette(0, fade(3));
  vga.setPalette(0, [63, 63, 63]);

  // Quarter height: skip every other line.
  yield;
  vga.start = 0;
  vga.rowBytes = ROW * 2;
  vga.setPalette(0, fade(20));
  yield;

  // Collapse to one line around the middle (memory line 200), fading to white.
  // @code panic.collapse
  for (let a = 32; a > 2 && !dis.exit(); a = Math.trunc((a * 5) / 6)) {
    yield;
    vga.setPalette(0, fade(63 - a));
    for (let b = a >> 1; b <= a; b++) {
      vga.latchCopy(0, 200 * ROW - b * 320, LINE_BYTES);
      vga.latchCopy(0, 200 * ROW + b * 320, LINE_BYTES);
    }
    for (let b = 0; b < a; b++) {
      const from = 80 + Math.trunc((400 * b) / a) * ROW;
      vga.latchCopy(from, 200 * ROW + (b - (a >> 1)) * 320, LINE_BYTES);
  // @end
    }
  }
  vga.latchCopy(0, 202 * ROW, LINE_BYTES);
  vga.latchCopy(0, 198 * ROW, LINE_BYTES);

  // The line shrinks to a dot.
  for (let x = 20; x <= 160 && !dis.exit(); x += 3) {
    yield;
    for (let i = 0; i < 4; i++) {
      putPixel(vga, x + i, 200, 0);
      putPixel(vga, 320 - x - i, 200, 0);
    }
  }

  // The dot pulses one and a half times and goes dark.
  putPixel(vga, 160, 200, 1);
  for (let a = 0; a < 60 && !dis.exit(); a++) {
    yield;
    const v = Math.trunc(Math.cos((a / 120) * 3 * 2 * Math.PI) * 31 + 32);
    vga.setPalette(1, [v, v, v]);
  }
  for (let i = 0; i < 70 && !dis.exit(); i++) yield; // sleep(1)

  // The loader (MAIN/U2.ASM) then holds until the next music marker.
  while (!dis.exit() && dis.musplus() < 0) yield;
}

export const panic: Part = {
  name: 'Panicfake',
  // Only needed when starting here: puts Techno's last picture on screen.
  load: () => techno.load(),
  prepare: showTroll,
  run,
};
