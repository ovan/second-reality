// 3D sine field (PSI), part 15 of Second Reality: a flight over rolling hills,
// drawn like the ground in the game Comanche.
// Ported from reference/SecondReality/COMAN/MAIN.C, ASM.ASM and DOLOOP.C, which
// writes out the inner loop once for each of its 192 steps.
//
// For every screen column a ray walks away from the camera, over two height
// tables that are added up. Whenever the ground is higher than the ray, pixels
// are stacked on the column until the ray clears it. Nearer hills are drawn
// first, so hidden ground is never drawn at all.
//
// The original moves a step per picture, so its speed depended on the
// computer. It usually managed about 35 pictures a second, one per two frames.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';

const STEPS = 192;
const HALF = 64; // from here on the ray takes double steps
const PAGE = 0x8000;
const FRAMES_PER_PICTURE = 2;

interface Data {
  sin: Int16Array;
  wave1: Int16Array;
  wave2: Int16Array;
}

/** What the explanation views draw. */
export interface ComanProbe {
  wave1: Int16Array;
  wave2: Int16Array;
  /** Camera position, and the step of the leftmost and rightmost column. */
  x: number;
  y: number;
  left: [number, number];
  right: [number, number];
  /** The ray of the middle column: ground and ray height at each step taken. */
  ray: { step: number; ground: number; height: number; hit: boolean; color: number }[];
}

let data: Data | null = null;

const i16 = (n: number) => (n << 16) >> 16;
const div = (a: number, b: number) => Math.trunc(a / b);

/** Added to the ground at each step: a slight swell, and the camera height. */
const zwave = Array.from({ length: STEPS }, (_, i) => Math.trunc(16 * Math.sin((i * Math.PI * 2 * 3) / STEPS)) - 240);

/**
 * theloop: draws one column upward from address bp. The original keeps ray
 * heights as 16.16 fixed point with the halves swapped, so that the whole part
 * can be compared directly; a and c are such values here, held as integer and
 * fraction. Its shortcuts in carrying are kept, as they shape the picture.
 */
function column(
  { wave1, wave2 }: Data, vbuf: Uint8Array, bp: number,
  xw: number, yw: number, xa: number, ya: number, ray?: ComanProbe['ray'],
): void {
  let si = xw & 0xfffe;
  let di = yw & 0xfffe;
  let xs = xa & 0xfffe;
  let ys = ya & 0xfffe;
  // eax and ecx: fraction in the high half, integer in the low half.
  let eax = 0;
  let ecx = 0xec00fffa; // -130 * 2560, swapped
  let carry = 0;
  const add = (a: number, b: number, c: number) => {
    const sum = a + b + c;
    carry = sum > 0xffffffff ? 1 : 0;
    return sum >>> 0;
  };
  const addLow = (a: number, b: number) => {
    const sum = (a & 0xffff) + b + carry;
    carry = sum > 0xffff ? 1 : 0;
    return ((a & 0xffff0000) | (sum & 0xffff)) >>> 0;
  };
  for (let j = 0; j < STEPS; j++) {
    if (j === HALF) {
      xs = (xs * 2) & 0xffff;
      ys = (ys * 2) & 0xffff;
    }
    // @code coman.column
    si = (si + xs) & 0xffff;
    di = (di + ys) & 0xffff;
    const ground = wave1[si >> 1] + wave2[di >> 1] + zwave[j];
    // @end
    let height = i16(eax);
    const entry = ray && { step: j, ground, height, hit: height < ground, color: 0 };
    if (height < ground) {
      const color = ((ground + 140 - (j >> 3)) & 0xff) >> 1;
      if (entry) entry.color = color;
      const slope = j * 2560;
      const l = (((slope & 0xffff) << 16) | (slope >>> 16)) >>> 0;
      for (;;) {
        // Up to three pixels, then one correction of the ray's direction.
        let n = 0;
        do {
          eax = addLow(add(eax, l, 0), 0);
          vbuf[(bp - n * 160) & 0xffff] = color;
          n++;
          height = i16(eax);
        } while (n < 3 && height < ground);
        bp -= n * 160;
        if (n === 3) {
          ecx = addLow(add(ecx, 0x1e000000, 0), 0);
          if (height < ground) continue;
          break;
        }
        // The jump leaves the carry of the comparison behind.
        carry = (eax & 0xffff) < (ground & 0xffff) ? 1 : 0;
        if (n === 2) ecx = add(ecx, 0x0a000000, 0);
        ecx = addLow(add(ecx, 0x0a000000, carry), 0);
        break;
      }
    }
    if (entry) ray.push(entry);
    eax = add(eax, ecx, 0);
    if (j >= HALF) {
      eax = add(eax, ecx, carry);
      j++;
    }
    eax = addLow(eax, 0xffff);
  }
}

function makePalette(sin: Int16Array): Uint8Array {
  const palette = new Uint8Array(768);
  // @code coman.color
  for (let a = 0; a < 256; a++) {
    const c = (223 - div(a * 22, 26)) * 3;
    const green = div(230 - a, 4) + div(sin[(a * 4) & 1023], 32);
    palette[c + 1] = Math.min(63, Math.max(0, green));
    palette[c + 2] = Math.min(63, div(255 - a, 3));
    palette[c] = div(40 - Math.min(40, Math.abs(a - 220)), 3);
  }
  // @end
  for (let a = 0; a < 768 - 48; a++) palette[a] = Math.min(63, div(palette[a] * 9, 6));
  palette.fill(0, 0, 3);
  palette.fill(0, 232 * 3); // the original sets some of these, but none is used
  return palette;
}

/** docopy: brings the picture to a page, 160 columns as double pixels. */
function copyPicture(vga: Vga, vbuf: Uint8Array, to: number): void {
  const [p0, p1, p2, p3] = vga.planes;
  vga.mapMask = 15;
  vga.fill(to + 52 * 80, 0, 18 * 80);
  for (let y = 0; y < 140; y++) {
    const from = (60 + y) * 160;
    const di = to + (70 + y) * 80;
    for (let x = 0; x < 80; x++) {
      p0[di + x] = p1[di + x] = vbuf[from + x];
      p2[di + x] = p3[di + x] = vbuf[from + x + 80];
    }
  }
  vbuf.fill(0, 68 * 160, 98 * 160);
}

function* run(d: Data, dis: Dis, vga: Vga): PartRun {
  const { sin } = d;
  const vbuf = new Uint8Array(0x10000);
  const palette = makePalette(sin);
  yield;
  vga.setMode('unchained256', 200);
  vga.dac.fill(0);
  yield;
  vga.setPalette(0, palette);

  yield;
  while (!dis.exit() && dis.musplus() < 0) yield;
  const probe: ComanProbe = { wave1: d.wave1, wave2: d.wave2, x: 0, y: 0, left: [0, 0], right: [0, 0], ray: [] };
  dis.probe.coman = probe;
  dis.mark('coman.rays');

  let startrise = 160; // lines the picture is lowered by
  let frepeat = 1;
  let frame = 0;
  let marks = 0;
  let rot = 0;
  let rot2 = 0;
  let xwav = 0;
  let ywav = 0;
  let flip = 0;
  while (!dis.exit() && frame < 4444) {
    const plus = dis.musplus();
    if (plus > -8 && plus < 0) break;
    if (marks === 0 && frame >= 650) dis.mark(['coman.column', 'coman.color'][marks++]);
    if (marks === 1 && frame >= 1300) dis.mark(['coman.column', 'coman.color'][marks++]);
    for (; frepeat > 0; frepeat--) {
      if (plus > -30 && plus < 0 && startrise < 160) startrise++;
      if (frame < 400 && startrise > 0) {
        if (frame === 4) {
          yield;
          vga.setPalette(0, palette);
        }
        startrise--;
      }
    }
    rot2 += 4;
    rot = i16(rot + div(sin[rot2 & 1023], 15));
    const r = rot >> 3;
    const [rsin, rcos] = [sin[r & 1023], sin[(r + 256) & 1023]];
    const [rsin2, rcos2] = [sin[(r + 177) & 1023], sin[(r + 177 + 256) & 1023]];

    // While the picture stands still on screen, a new one replaces all of the
    // old one, so replays need not draw it.
    const paint = dis.replaying <= 12 || startrise > 0;
    const [xw, yw] = [xwav, ywav];
    probe.x = xw;
    probe.y = yw;
    probe.ray = [];
    // @code coman.rays
    for (let a = 0; a < 160; a++) {
      const x = a - 80;
      const y = 160;
      const xa = div(x * rcos + y * rsin, 256);
      const ya = div(y * rcos2 - x * rsin2, 256);
      const b = (a & 1) * 80 + (a >> 1) + 199 * 160;
      // @end
      if (a === 0) probe.left = [xa, ya];
      if (a === 159) probe.right = [xa, ya];
      // @code coman.rays
      if (paint) column(d, vbuf, b, xw, yw, xa, ya, a === 80 ? probe.ray : undefined);
      if (a === 80) {
        xwav = i16(xwav + xa * 4); // the camera moves along the middle ray
        ywav = i16(ywav + ya * 4);
      }
    }
    // @end

    flip ^= 1;
    vga.start = flip ? 0 : PAGE;
    for (let i = 0; i < FRAMES_PER_PICTURE; i++) yield;
    frepeat = FRAMES_PER_PICTURE;
    frame += frepeat;
    if (paint) copyPicture(vga, vbuf, (flip ? PAGE : 0) + startrise * 80);
  }
}

export const coman: Part = {
  name: '3D sine field',
  async load() {
    if (data) return;
    const [sin, wave1, wave2] = await Promise.all(
      ['dots/sin1024.bin', 'coman/wave1.bin', 'coman/wave2.bin'].map(loadAsset),
    );
    data = { sin: new Int16Array(sin), wave1: new Int16Array(wave1), wave2: new Int16Array(wave2) };
  },
  run(dis, vga) {
    if (!data) throw new Error('coman: load() first');
    return run(data, dis, vga);
  },
};
