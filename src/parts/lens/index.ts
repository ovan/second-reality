// Lens and Rotozoomer (PSI), parts 9 and 10 of Second Reality, one program in
// the original: a picture slides in, a glass ball bounces over it, and then the
// picture itself spins and zooms.
// Ported from reference/SecondReality/LENS/MAIN.C and ASM.ASM.
//
//  - The lens is a table (CALC.C made it): for every pixel inside the ball,
//    which nearby pixel of the picture to show instead.
//  - The rotozoomer walks through a 256x256 copy of the picture in straight
//    lines. The angle of the walk turns the picture, the step length zooms it.
//  - Both movements were recorded to a file beforehand (LENS.EXP).

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';

const ZOOM_W = 160;
const ZOOM_H = 100;
const LENS_FRAMES = 715;
const ROTO_FRAMES = 2000;

export interface LensShape {
  width: number;
  height: number;
  /** The clear glass, two highlights, and the picture pixels around the ball. */
  tables: Int16Array[];
}

interface Data extends LensShape {
  palette: Uint8Array;
  /** 320x200 pixels, then padding up to 64 KB. */
  back: Uint8Array;
  tints: Uint8Array;
  lensPath: Int16Array;
  rotoPath: Int16Array;
}

/** What the explanation views draw. */
export interface LensProbe {
  shape: LensShape;
  back: Uint8Array;
  /** Position of the lens center. */
  x: number;
  y: number;
}

/** One rotozoomer frame, in texture pixels. */
export interface RotoProbe {
  rotpic: Uint8Array;
  rotpic90: Uint8Array;
  turned: boolean;
  x: number;
  y: number;
  /** Step per screen pixel, and per screen row. */
  pixel: [number, number];
  row: [number, number];
}

let data: Data | null = null;

/**
 * Calls plot(to, from, tint) for every pixel of the lens centered on x0, y0.
 * Addresses are 16 bit and are not clipped at the sides, as in the original.
 */
export function drawLens(
  { width, height, tables }: LensShape,
  x0: number,
  y0: number,
  plot: (to: number, from: number, tint: number) => void,
): void {
  const [lens1, lens2, lens3, lens4] = tables;
  for (let y = 0; y < height; y++) {
    const u = x0 - (width >> 1) + (y0 - (height >> 1) + y) * 320;
    if (u < 0 || u > 64000) continue;
    // The clear glass: a run of neighboring pixels.
    const count = lens1[y * 2 + 1];
    if (count >= 4) {
      // @code lens.table
      let si = lens1[y * 2] >> 1;
      const di = u + lens1[si++];
      for (let i = 0; i < count; i++) {
        plot((di + i) & 0xffff, (di + lens1[si++]) & 0xffff, 0x40);
      }
      // @end
    }
    // The highlights: scattered pixels, so each has its own target too.
    dorow2(lens2, u, y, 0x80, plot);
    dorow2(lens3, u, y, 0xc0, plot);
    // Around the ball the picture is put back, which erases the last frame.
    let si = lens4[y * 2] >> 1;
    const di = u + lens4[si++];
    for (let i = lens4[y * 2 + 1]; i > 0; i--) {
      const a = (di + lens4[si++]) & 0xffff;
      plot(a, a, 0);
    }
  }
}

function dorow2(
  table: Int16Array,
  u: number,
  y: number,
  tint: number,
  plot: (to: number, from: number, tint: number) => void,
): void {
  let si = table[y * 2] >> 1;
  const di = u + table[si++];
  for (let i = table[y * 2 + 1]; i > 0; i--, si += 2) {
    plot((di + table[si]) & 0xffff, (di + table[si + 1]) & 0xffff, tint);
  }
}

/** Part 1: two jagged edges run outward from the middle, leaving the picture. */
function* curtain({ back }: Data, dis: Dis, vga: Vga): PartRun {
  const screen = vga.linear;
  const firfade1 = new Int16Array(200);
  const firfade2 = new Int16Array(200);
  const firfade1a = new Int16Array(200);
  const firfade2a = new Int16Array(200);
  for (let b = 0; b < 200; b++) {
    firfade1a[b] = (19 + Math.trunc(b / 5) + 4) & ~7;
    firfade2a[b] = -(19 + Math.trunc((199 - b) / 5) + 4) & ~7;
    firfade1[b] = firfade2[b] = 170 * 64 + (100 - b) * 50;
  }
  dis.probe.curtain = { back, right: firfade1, left: firfade2 };
  dis.mark('lens.curtain');
  yield;
  for (let frame = 0; frame < 300 && !dis.exit(); frame++) {
    if (frame < 80) {
      // @code lens.curtain
      for (let c = 0; c < 6; c++) {
        for (let y = 0; y < 200; y++) {
          let a = (y * 320 + (firfade1[y] >> 6)) & 0xffff;
          screen[a] = back[a];
          a = (y * 320 + (firfade2[y] >> 6)) & 0xffff;
          screen[a] = back[a];
          firfade1[y] += firfade1a[y];
          firfade2[y] += firfade2a[y];
        }
      }
      // @end
    }
    yield;
  }
}

/** Part 2: the glass ball bounces across. */
function* lens(d: Data, palette: Uint8Array, dis: Dis, vga: Vga): PartRun {
  const { back, lensPath } = d;
  const screen = vga.linear;
  // The tints fade from a flat color to see-through over 64 frames.
  const fade2 = (x: number) =>
    palette.slice(192).map((c, i) => c - Math.trunc((palette[i % 192] * (31 - x)) / 31));

  const probe: LensProbe = { shape: d, back, x: 0, y: 0 };
  dis.probe.lens = probe;
  dis.mark('lens.table');
  const plot = (to: number, from: number, tint: number) => {
    screen[to] = back[from] | tint;
  };
  for (let frame = 0; frame < 720 && !dis.exit(); frame++) {
    if (frame === 360) dis.mark('lens.tint');
    if (frame < 96) vga.setPalette(64, fade2(Math.max(0, (frame - 32) >> 1)));
    if (frame < LENS_FRAMES) {
      probe.x = lensPath[frame * 2];
      probe.y = lensPath[frame * 2 + 1];
      drawLens(d, probe.x, probe.y, plot);
    }
    yield;
  }
}

/** _rotate: draws one frame of 160x100 double-width pixels. */
function rotate(vga: Vga, probe: RotoProbe, x: number, y: number, xa: number, ya: number): void {
  const { rotpic, rotpic90 } = probe;
  let pic = rotpic;
  let xpos = x << 16;
  let ypos = y << 16;
  let xadd = xa << 6;
  let yadd = ya << 6;
  probe.x = x;
  probe.y = y;
  probe.pixel = [yadd / 65536, -xadd / 65536];
  probe.row = [((xadd / 65536) * 307) / 256, ((yadd / 65536) * 307) / 256];
  // @code lens.turned
  if (Math.abs(xadd) > Math.abs(yadd)) {
    pic = rotpic90;
    [xadd, yadd] = [-yadd, xadd];
    [xpos, ypos] = [-ypos, xpos];
  }
  // @end
  probe.turned = pic === rotpic90;

  // The steps along a row are worked out once and used for all 100 rows.
  // @code lens.row
  const steps = new Uint16Array(ZOOM_W);
  for (let i = 0, u = 0, v = 0; i < ZOOM_W; i++) {
    u += yadd;
    v -= xadd;
    steps[i] = (((v >> 16) & 0xff) << 8) | ((u >> 16) & 0xff);
  }
  // @end

  // Rows are 1.2 times further apart, since the pixels are not square.
  xadd = Math.imul(307, xadd) >> 8;
  yadd = Math.imul(307, yadd) >> 8;
  const [p0, p1, p2, p3] = vga.planes;
  // @code lens.rotate
  for (let row = 0; row < ZOOM_H; row++) {
    ypos = (ypos + yadd) | 0;
    xpos = (xpos + xadd) | 0;
    const si = (((ypos >> 16) & 0xff) << 8) | ((xpos >> 16) & 0xff);
    // @end
    // @code lens.row
    for (let i = 0, di = row * 80; i < ZOOM_W; i += 2, di++) {
      p0[di] = p1[di] = pic[(si + steps[i]) & 0xffff];
      p2[di] = p3[di] = pic[(si + steps[i + 1]) & 0xffff];
    }
    // @end
    // @code lens.rotate
    // ... draw the 160 pixels of this row, starting at si
  }
  // @end
}

/** Part 3: the rotozoomer. */
function* rotozoomer({ back, rotoPath }: Data, palette: Uint8Array, dis: Dis, vga: Vga): PartRun {
  const pal = palette.subarray(0, 192);
  const white = (x: number) => pal.map((c) => Math.trunc((c * (63 - x) + x * 63) / 63));
  const bright = (x: number) => pal.map((c) => Math.min(63, c + (15 - x) * 5));

  // A square version of the picture, and the same turned by 90 degrees.
  const rotpic = new Uint8Array(65536);
  const rotpic90 = new Uint8Array(65536);
  for (let y = 0; y < 256; y++) {
    let a = Math.trunc((y * 10) / 11) - 18;
    if (a < 0 || a > 199) a = 0;
    for (let x = 0; x < 256; x++) rotpic[x + y * 256] = back[x + 32 + a * 320];
  }
  for (let x = 0; x < 256; x++) {
    for (let y = 0; y < 256; y++) rotpic90[x + y * 256] = rotpic[y + (255 - x) * 256];
  }

  yield;
  vga.setMode('unchained256', ZOOM_H); // 100 lines, each shown 4 times
  vga.dac.fill(0);
  const probe: RotoProbe = { rotpic, rotpic90, turned: false, x: 0, y: 0, pixel: [1, 0], row: [0, 1] };
  dis.probe.roto = probe;
  dis.mark('lens.rotate');
  let frame = 0;
  while (!dis.exit() && frame < ROTO_FRAMES) {
    if (dis.musplus() > -4) break;
    if (frame === 670) dis.mark('lens.row');
    if (frame === 1340) dis.mark('lens.turned');
    const p = frame * 4;
    if (!dis.replaying || frame === ROTO_FRAMES - 1) {
      rotate(vga, probe, rotoPath[p], rotoPath[p + 1], rotoPath[p + 2], rotoPath[p + 3]);
    }
    yield;
    frame++;
    if (frame > ROTO_FRAMES - 128) {
      vga.setPalette(0, white(Math.min(63, (frame - (ROTO_FRAMES - 128)) >> 1)));
    }
    if (frame < 16) vga.setPalette(0, bright(frame));
  }
  vga.dac.fill(63);
}

function* run(d: Data, dis: Dis, vga: Vga): PartRun {
  vga.setMode('chained256');
  vga.dac.fill(0);

  // Three tinted copies of the 64 picture colors: glass and two highlights.
  const palette = d.palette.slice();
  // @code lens.tint
  for (let i = 1; i < 4; i++) {
    for (let a = 0; a < 64 * 3; a++) {
      const tint = d.tints[(i - 1) * 3 + (a % 3)];
      palette[a + i * 64 * 3] = Math.min(63, tint + palette[a]);
    }
  }
  // @end

  yield;
  vga.setPalette(0, palette);
  yield* curtain(d, dis, vga);
  while (!dis.exit() && dis.musplus() < -20) yield;
  yield;
  if (!dis.exit()) yield* lens(d, palette, dis, vga);
  if (!dis.exit()) yield* rotozoomer(d, palette, dis, vga);
}

export const lensPart: Part = {
  name: 'Lens and Rotozoomer',
  async load() {
    if (data) return;
    const get = async (name: string) => {
      const r = await fetch(`${import.meta.env.BASE_URL}assets/lens/${name}`);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return r.arrayBuffer();
    };
    const [picture, lens0, path, ...tables] = await Promise.all(
      ['picture.bin', 'lens0.bin', 'path.bin', 'lens1.bin', 'lens2.bin', 'lens3.bin', 'lens4.bin'].map(get),
    );
    const back = new Uint8Array(65536);
    back.set(new Uint8Array(picture, 768));
    back.copyWithin(64000, 64000 - 1536, 64000);
    const [width, height] = new Int16Array(lens0, 0, 2);
    const words = new Int16Array(path);
    const split = 2 + words[1];
    data = {
      palette: new Uint8Array(picture, 0, 768),
      back,
      width,
      height,
      tints: new Uint8Array(lens0, 4, 9),
      tables: tables.map((t) => new Int16Array(t)),
      lensPath: words.subarray(2, split),
      rotoPath: words.subarray(split),
    };
  },
  run(dis, vga) {
    if (!data) throw new Error('lens: load() first');
    return run(data, dis, vga);
  },
};
