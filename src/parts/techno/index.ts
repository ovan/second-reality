// Techno (PSI), part 6 of Second Reality. Ported from
// reference/SecondReality/TECHNO: KOE.C (main flow and the bars),
// KOEB.ASM (pulsing rings), KOEA.ASM (interference rings, polygon fill).
//
// Phases:
//  1. Rings: one ring picture in planes 0-2, a single ring color cycles,
//     the palette fades in and burns out to white (KOEB do_interference).
//  2. Interference: the ring picture scrolls around by hardware panning while
//     a second ring set, written every frame into plane 3 with a per-row sine
//     wobble, moves the other way; colors cycle on the beat (KOEA).
//  3. Flash and four falling columns on the beat (KOE.C main).
//  4. Bars: a fan of 11 rotating boxes, xor-filled into one bitplane per
//     frame. The display shows a page whose other three planes still hold
//     the shapes from 8, 16 and 24 frames earlier, so overlaps count up to
//     brighter grays: the "echo" look (doit1, doit2, doit3).
//  5. The troll picture slides in and shakes (end of doit3).
//
// The original's busy loops on music position become per-frame yields.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadTechnoData, type Picture, type TechnoData } from './data';

/** C integer division (truncates toward zero). */
const idiv = (a: number, b: number) => Math.trunc(a / b);

/** One dis_waitb(): wait for the next frame, get the number of frames passed. */
function* waitb(): Generator<void, number, number> {
  const r = yield;
  return r ?? 1;
}

// Byte with its bits reversed, for mirroring the quarter pictures.
const FLIP8 = Uint8Array.from({ length: 256 }, (_, i) => {
  let r = 0;
  for (let b = 0; b < 8; b++) if (i & (1 << b)) r |= 0x80 >> b;
  return r;
});

// power0[b][c]: signed byte c scaled by b/15 (KOE.C), used for the wobble strength.
const POWER = Int8Array.from({ length: 16 * 256 }, (_, i) => {
  const b = i >> 8;
  const c = i & 255;
  const a = c > 127 ? c - 256 : c;
  return b === 15 ? a : idiv(a * b, 15);
});

// Ring color cycles (KOEB pal0, KOEA pal1/pal2), 16 rgb entries each.
const grays = (g: number) => [0, 10, 20, 30, 40, 50, 60, 30].flatMap((v) => [v, idiv(v * g, 9), v]);
const PAL0 = [0, 30, 40, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const KOEB_PAL0 = [...PAL0, ...PAL0];
const KOEA_PAL2 = [...grays(7), ...grays(7)];
const KOEA_PAL1 = (() => {
  const seq = [30, 60, 50, 40, 30, 20, 10, 0];
  const half = seq.flatMap((v) => [v, idiv(v * 8, 9), v]);
  return [...half, ...half];
})();

class Techno {
  private readonly circles = new Uint8Array(9 * 32768); // 8 shifted copies of ring picture 2, 32 KB apart
  private readonly pal = new Uint8Array(16 * 16 * 3); // bar palettes, 16 brightness levels
  private readonly flashPal = new Int32Array(16 * 3); // flash()'s saved palette
  private readonly vbuf = new Uint8Array(320 * 200); // edge flags for the xor fill
  private curpal = 0;
  private lastRow = 0;

  constructor(
    private readonly d: TechnoData,
    private readonly dis: Dis,
    private readonly vga: Vga,
  ) {
    this.buildBarPalettes();
  }

  *run(): PartRun {
    const { dis, vga } = this;
    while (!dis.exit() && dis.musplus() < -4) yield;
    dis.setmframe(0);
    dis.mark('techno.rings');

    yield* this.rings();
    this.initInterference();
    if (!dis.exit()) {
      dis.mark('techno.interference');
      yield* this.interference();
      yield* this.flashToWhite();

      dis.mark('techno.columns');
      // 16-color 320x200, all pixels color 15; palette is still white.
      vga.mode = 'planar16';
      vga.rowBytes = 40;
      vga.start = 0;
      vga.pan = 0;
      vga.mapMask = 15;
      vga.fill(0, 0, 0x10000);
      vga.fill(0, 255, 8000);
      for (let a = 0; a < 16; a++) {
        this.flashPal[a * 3] = idiv(a * 6, 2);
        this.flashPal[a * 3 + 1] = idiv(a * 7, 2);
        this.flashPal[a * 3 + 2] = idiv(a * 8, 2);
      }

      while (!dis.exit() && dis.musplus() < -3) yield;
      while (!dis.exit() && (dis.musrow() & 7) !== 7) yield;

      // Four columns fall away one by one, each starting on the beat.
      for (let b = 0; b < 4 && !dis.exit(); b++) {
        let zy = 0;
        let zya = 0;
        // @code techno.columns
        for (let a = 256; a > -400; a -= 32) {
          const zly = zy;
          zya++;
          zy += zya;
          for (let y = zly; y < zy; y++) vga.fill(y * 40 + b * 10, 0, 10);
          yield* this.flash(Math.max(a, 0));
        // @end
        }
        while (!dis.exit() && (dis.musrow() & 7) !== 7) yield;
        yield* this.flashToWhite();
      }
    }

    yield* this.bars(1, 70 * 6);
    yield* this.bars(2, 70 * 12);
    yield* this.bars3(70 * 14);
  }

  // ---------------------------------------------------------------- rings

  /** Writes a quarter picture (planeCount planes, starting at plane firstPlane) mirrored to 640x400. */
  private putQuarter(src: Uint8Array, planeCount: number, firstPlane: number): void {
    const { vga } = this;
    const stride = planeCount * 40;
    for (let y = 0; y < 200; y++) {
      for (let k = 0; k < planeCount; k++) {
        vga.mapMask = 1 << (firstPlane + k);
        const s = y * stride + k * 40;
        for (const row of [y, 399 - y]) {
          for (let j = 0; j < 40; j++) {
            vga.write(row * 80 + j, src[s + j]);
            vga.write(row * 80 + 40 + j, FLIP8[src[s + 39 - j]]);
          }
        }
      }
    }
  }

  /** init_interference: ring pictures into video memory, shifted copies of ring set 2. */
  private initInterference(): void {
    const { vga, circles } = this;
    vga.mode = 'planar16';
    vga.rowBytes = 80;
    this.putQuarter(this.d.circle2, 1, 2);
    circles.fill(0);
    circles.set(vga.planes[2].subarray(0, 32000), 0);
    for (let k = 0; k < 7; k++) {
      // Shift the whole 400-row bitstream right by one pixel (rotate1).
      const from = k * 32768;
      const to = from + 32768;
      let carry = 0;
      for (let i = 0; i < 31936; i++) {
        const v = circles[from + i];
        circles[to + i] = (v >> 1) | (carry << 7);
        carry = v & 1;
      }
    }
    this.putQuarter(this.d.circle, 3, 0);
  }

  /** mixpal: fade 0..256 scales the colors in, 256..512 adds toward white. */
  private static mix(src: number[], from: number, fade: number, out: Uint8Array, at: number): void {
    for (let i = 0; i < 24; i++) {
      const c = src[from + i];
      out[at + i] = fade <= 256 ? (c * fade) >> 8 : Math.min(c + fade - 256, 63);
    }
  }

  /** KOEB: static rings, one ring color cycling, fade in, burn out to white. 256 frames. */
  private *rings(): PartRun {
    const { vga, dis } = this;
    vga.setMode('planar16');
    yield;
    yield;
    vga.dac.fill(0);
    this.initInterference();
    const pal = new Uint8Array(48);
    let palanimc = 0;
    let palfader = 0;
    // sizefade is 0 in the released code, so the rings stay centered.
    vga.start = 100 * 80 + (160 >> 3);
    vga.pan = 0;
    for (let frame = 0; frame < 256 && !dis.exit(); frame++) {
      yield* waitb();
      // @code techno.rings
      palanimc -= 3;
      if (palanimc < 0) palanimc = 8 * 3 - 3;
      palfader = Math.min(palfader + 2, 512);
      Techno.mix(KOEB_PAL0, palanimc, palfader, pal, 0);
      Techno.mix(KOEB_PAL0, palanimc, palfader, pal, 24);
      vga.setPalette(0, pal);
      // @end
    }
  }

  /** KOEA: two ring sets interfering, until music tick 925. */
  private *interference(): PartRun {
    const { vga, dis, circles } = this;
    const sin = this.d.sin;
    const plane3 = vga.planes[3];
    let palanimc = 0;
    let patdir = 0;
    let scrnrot = 0;
    let sinurot = 0;
    let overrot = 211;
    let sinuspower = 0;
    let powercnt = 0;
    let scrnpos = 0;
    let scrnposl = 0;
    let overx = 0;
    let overya = 0;
    for (let frame = 0; !dis.exit(); frame++) {
      yield* waitb();
      vga.pan = scrnposl;

      palanimc += patdir;
      if (palanimc < 0) palanimc = 8 * 3 - 3;
      if (palanimc >= 8 * 3) palanimc = 0;
      // @code techno.interference
      vga.setPalette(0, KOEA_PAL1.slice(palanimc, palanimc + 24));
      vga.setPalette(8, KOEA_PAL2.slice(palanimc, palanimc + 24));
      // @end

      // Ring set 2 into plane 3, following the screen, each row wobbled sideways.
      let bp = (sinurot + 7 * 2) & 2047;
      sinurot = bp;
      for (let row = 0, si = 0, di = scrnpos; row < 200; row++, si += 80, di += 80) {
        bp = (bp + 9 * 2) & 2047;
        // @code techno.wobble
        const wobble = POWER[sinuspower * 256 + ((sin[bp >> 1] >> 3) & 0xff)];
        const ax = wobble - scrnposl + overx;
        const seg = (7 - (ax & 7)) * 32768;
        const off = si + (ax >> 3) + overya;
        for (let j = 0; j < 44; j++) plane3[(di + j) & 0xffff] = circles[seg + ((off + j) & 0xffff)];
        // @end
      }

      // Color cycling starts on the beat.
      const r = dis.musrow() & 7;
      if (r === 0 || r === 4) patdir = -3;

      scrnrot = (scrnrot + 5) & 1023;
      const scrnx = (sin[scrnrot] >> 2) + 160;
      const scrny = (sin[(scrnrot + 256) & 1023] >> 2) + 100;
      overrot = (overrot + 7) & 1023;
      overx = (sin[overrot] >> 2) + 160;
      overya = ((sin[(overrot + 256) & 1023] >> 2) + 100) * 80;
      // @code techno.wobble
      scrnposl = scrnx & 7;
      scrnpos = 80 * scrny + (scrnx >> 3);
      vga.start = scrnpos;
      // @end

      if (frame === 70 * 5) dis.mark('techno.wobble');
      if (frame >= 70 * 5 && ++powercnt >= 16) {
        powercnt = 0;
        if (sinuspower < 15) sinuspower++;
      }
      if (dis.getmframe() >= 925) break;
    }
  }

  // ---------------------------------------------------------------- flashes

  /** flash(i), i >= 0: palette 0..15 between the saved one (0) and white (256). */
  private *flash(i: number): PartRun {
    const out = new Uint8Array(48);
    for (let a = 0; a < 48; a++) out[a] = (this.flashPal[a] * (256 - i) + 63 * i) >> 8;
    yield* waitb();
    this.vga.setPalette(0, out);
  }

  /** flash(-1) then flash(32, 64, 192, 256). */
  private *flashToWhite(): PartRun {
    for (let a = 0; a < 48; a++) this.flashPal[a] = this.vga.dac[a];
    for (const i of [32, 64, 192, 256]) yield* this.flash(i);
  }

  // ---------------------------------------------------------------- bars

  private buildBarPalettes(): void {
    const levels = [
      [0, 0, 0],
      [38, 33, 44],
      [52, 45, 58],
      [67, 61, 73],
      [83, 77, 89],
    ].map((rgb) => rgb.map((v) => idiv(v * 64, 111)));
    for (let c = 0; c < 16; c++) {
      for (let a = 0; a < 16; a++) {
        let bits = 0;
        for (let b = 0; b < 4; b++) if (a & (1 << b)) bits++;
        const [r, g, b] = levels[bits];
        const o = (c * 16 + a) * 3;
        this.pal[o] = Math.min(idiv(r * (10 + c), 10), 63);
        this.pal[o + 1] = Math.min(idiv(g * (10 + idiv(c * 7, 9)), 10), 63);
        this.pal[o + 2] = Math.min(idiv(b * (10 + idiv(c * 5, 9)), 10), 63);
      }
    }
  }

  /** waitborder(): flash the bars on every 8th row, wait a frame, set the palette. */
  private *waitborder(): Generator<void, number, number> {
    const a = this.dis.musrow();
    if (a !== this.lastRow) {
      this.lastRow = a;
      if ((a & 7) === 7) this.curpal = 15;
    }
    let r = yield* waitb();
    if (r > 10) r = 10;
    if (r < 0) r = 1;
    this.vga.setPalette(0, this.pal.subarray(this.curpal * 48, this.curpal * 48 + 48));
    if (this.curpal) this.curpal--;
    return r;
  }

  /** XOR-marks one polygon edge: one pixel per scanline, for a parity fill. */
  private edge(xa: number, ya: number, xb: number, yb: number): void {
    if (ya === yb) return;
    if (ya > yb) [xa, ya, xb, yb] = [xb, yb, xa, ya];
    const dx = xb - xa;
    const dy = yb - ya;
    for (let y = Math.max(ya, 0); y < Math.min(yb, 200); y++) {
      let x = xa + Math.round((dx * (y - ya)) / dy);
      if (x >= 320) continue; // the span runs to the right edge anyway
      if (x < 0) x = 0; // clipped on the left: the span starts at 0
      this.vbuf[y * 320 + x] ^= 1;
    }
  }

  /** asmbox: a quad's outline into the edge buffer. */
  private box(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, x4: number, y4: number): void {
    this.edge(x1, y1, x2, y2);
    this.edge(x2, y2, x3, y3);
    this.edge(x3, y3, x4, y4);
    this.edge(x4, y4, x1, y1);
  }

  /** The fan of 11 boxes around (wx, wy). */
  private drawFan(rot: number, vmScale: number, wx: number, wy: number): void {
    const sin = this.d.sin;
    this.vbuf.fill(0);
    const hx = idiv(sin[rot & 1023] * 16 * 6, 5);
    const hy = sin[(rot + 256) & 1023] * 16;
    const vx = idiv(idiv(sin[(rot + 256) & 1023] * 6, 5) * vmScale, 100);
    const vy = idiv(sin[(rot + 512) & 1023] * vmScale, 100);
    for (let c = -10; c < 11; c += 2) {
      const cx = vx * c * 2;
      const cy = vy * c * 2;
      this.box(
        idiv(-hx - vx + cx, 16) + wx, idiv(-hy - vy + cy, 16) + wy,
        idiv(-hx + vx + cx, 16) + wx, idiv(-hy + vy + cy, 16) + wy,
        idiv(+hx + vx + cx, 16) + wx, idiv(+hy + vy + cy, 16) + wy,
        idiv(+hx - vx + cx, 16) + wx, idiv(+hy - vy + cy, 16) + wy,
      );
    }
  }

  /** blit16: parity-fill the edge buffer into one plane (mapMask) at addr, stride bytes per row. */
  private blitFill(addr: number, stride: number): void {
    const { vbuf, vga } = this;
    // @code techno.bars2
    for (let y = 0; y < 200; y++) {
      let on = 0;
      const row = y * 320;
      for (let xb = 0; xb < 40; xb++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          on ^= vbuf[row + xb * 8 + bit];
          byte = (byte << 1) | on;
        }
        vga.write(addr + y * stride + xb, byte);
    // @end
      }
    }
  }

  /** doit1 (variant 1) and doit2 (variant 2): the fan, 8 pages, one new plane per frame. */
  private *bars(variant: 1 | 2, count: number): PartRun {
    const { vga, dis } = this;
    let rot = variant === 1 ? 45 : 50;
    let rota = 10;
    let vm = variant === 1 ? 50 : 100 * 64;
    let vma = 0;
    yield* this.waitborder();
    dis.mark(variant === 1 ? 'techno.bars' : 'techno.bars2');
    dis.probe.edges = this.vbuf;
    dis.probe.echoFrames = 8;
    let plv = 0;
    let pl = 1;
    while (!dis.exit() && count > 0) {
      count -= yield* this.waitborder();
      if (variant === 1) {
        this.drawFan(rot, vm, 160, 100);
        rot += 2;
        vm += vma;
        if (vm < 25) {
          vm -= vma;
          vma = -vma;
        }
        vma--;
      } else {
        this.drawFan(rot, idiv(vm, 64), 160, 100);
        rot += idiv(rota, 10);
        vm += vma;
        if (vm < 0) {
          vm -= vma;
          vma = -vma;
        }
        vma--;
        rota++;
      }
      // @code techno.bars
      vga.mapMask = pl;
      dis.probe.newestPlane = Math.log2(pl);
      this.blitFill(plv * 0x2000, 40);
      vga.start = plv * 0x2000;
      plv = (plv + 1) & 7;
      if (!plv) {
        pl <<= 1;
        if (pl > 15) pl = 1;
      // @end
      }
    }
  }

  /** doit3: the fan circles around on a 640-wide screen, slides out, then the troll. */
  private *bars3(count: number): PartRun {
    const { vga, dis } = this;
    const sin = this.d.sin;
    let rot = 45;
    let rota = 10;
    let rot2 = 0;
    let vm = 100 * 64;
    let vma = 0;
    let xpos = 320;
    let xposa = 0;
    let repeat = 1;

    yield* this.waitborder();
    vga.dac.fill(0, 0, 48);
    vga.mapMask = 15;
    vga.fill(0, 0, 0x10000);
    vga.rowBytes = 80;
    vga.start = 40;
    dis.mark('techno.bars3');
    dis.probe.echoFrames = 4;
    let plv = 0;
    let pl = 1;
    while (!dis.exit() && count > 0) {
      if (dis.getmframe() > 2520) {
        if (xpos !== 0) xpos = 0;
        else break;
      }
      // @code techno.bars3
      if (count < 333) {
        while (repeat--) {
          xpos -= idiv(xposa, 4);
          if (xpos < 0) xpos = 0;
          else xposa++;
        }
        if (xpos === 0) break;
      // @end
      }
      let wx: number;
      let wy: number;
      if (rot2 < 32) {
        wx = idiv(sin[rot2 & 1023] * rot2, 8) + 160;
        wy = idiv(sin[(rot2 + 256) & 1023] * rot2, 8) + 100;
      } else {
        wx = idiv(sin[rot2 & 1023], 4) + 160;
        wy = idiv(sin[(rot2 + 256) & 1023], 4) + 100;
      }
      rot2 += 17;
      // @code techno.bars3
      vga.start = (vga.start & 0xff00) | ((xpos >> 3) & 0xff);
      count -= repeat = yield* this.waitborder();
      vga.pan = xpos & 7;
      // @end

      this.drawFan(rot, idiv(vm, 64), wx, wy);
      rot += idiv(rota, 10);
      vm += vma;
      if (vm < 0) {
        vm -= vma;
        vma = -vma;
      }
      vma--;
      rota++;

      vga.mapMask = pl;
      dis.probe.newestPlane = Math.log2(pl);
      this.blitFill(plv * 0x2000 + 40, 80);
      vga.start = ((plv * 0x20) << 8) | (vga.start & 0xff);
      plv = (plv + 2) & 7;
      if (!plv) {
        pl <<= 1;
        if (pl > 15) pl = 1;
      }
    }

    dis.mark('techno.troll');
    // 320x400 256-color Mode X, 640 pixels wide; the picture goes in the right half.
    vga.setMode('unchained256', 400);
    vga.rowBytes = 160;
    vga.dac.fill(0);
    if (dis.exit()) return;
    yield;
    yield;
    yield;

    const troll = this.d.troll;
    drawTroll(vga, troll);
    const fades: Uint8Array[] = [];
    for (let y = 0; y < 16; y++) {
      fades.push(troll.palette.map((c) => Math.min(c + 45 - y * 3, 63)));
    }
    yield;
    vga.setPalette(0, troll.palette);

    while (!dis.exit()) {
      const order = dis.musorder();
      const row = dis.musrow();
      if (order > 35 || (order === 35 && row > 48)) break;
      yield;
    }

    // Slide in from the right.
    const scrollTo = (x: number) => {
      vga.start = x >> 2;
      vga.pan = (x & 3) * 2;
    };
    count = 300;
    xposa = 0;
    xpos = 0;
    // @code techno.troll
    while (!dis.exit() && count > 0) {
      if (xpos === 320) break;
      xpos += idiv(xposa, 4);
      if (xpos > 320) xpos = 320;
      else xposa++;
      vga.start = xpos >> 2;
      count -= yield* waitb();
      vga.pan = (xpos & 3) * 2;
    // @end
    }

    // Shake as it hits, with a fading flash.
    count = 50;
    let c = 0;
    let ripple = 0;
    let ripplep = 8;
    while (!dis.exit() && count > 0) {
      if (ripplep > 1023) ripplep = 1024;
      else ripplep = idiv(ripplep * 5, 4);
      xpos = 320 + idiv(sin[ripple & 1023], ripplep);
      ripple += ripplep + 100;
      vga.start = xpos >> 2;
      count -= yield* waitb();
      vga.pan = (xpos & 3) * 2;
      if (c < 16) vga.setPalette(0, fades[c++]);
    }
    vga.setPalette(0, troll.palette);

    count = 420;
    xpos = 320;
    while (!dis.exit() && count > 0) {
      const a = dis.musplus();
      if (a > -6 && a < 16) break;
      scrollTo(xpos);
      count -= yield* waitb();
    }
  }
}

/** Puts the picture in the right half of the 640x400 Mode X screen. */
function drawTroll(vga: Vga, troll: Picture): void {
  for (let y = 0; y < 400; y++) {
    for (let x = 0; x < 320; x++) {
      vga.planes[x & 3][80 + y * 160 + (x >> 2)] = troll.pixels[Math.min(y, troll.height - 1) * troll.width + x];
    }
  }
}

let data: TechnoData | null = null;

/** The screen as Techno leaves it, for starting directly at the next part. */
export function showTroll(vga: Vga): void {
  if (!data) throw new Error('techno: load() first');
  vga.setMode('unchained256', 400);
  vga.rowBytes = 160;
  vga.start = 80;
  drawTroll(vga, data.troll);
  vga.setPalette(0, data.troll.palette);
}

export const techno: Part = {
  name: 'Techno',
  async load() {
    data ??= await loadTechnoData();
  },
  run(dis: Dis, vga: Vga): PartRun {
    if (!data) throw new Error('techno: load() first');
    return new Techno(data, dis, vga).run();
  },
};
