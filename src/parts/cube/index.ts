// Plasma cube (WILDFIRE), part 12 of Second Reality: a cube wrapped in moving
// plasma flies in, turns in changing light and leaves.
// Ported from reference/SecondReality/PLZPART/VECT.C, PLZFILL.C, PLZA.ASM and
// SPLINE.ASM.
//
//  - The plasma is a still texture. A table shifts each of its lines sideways,
//    and sliding along that table makes it wobble.
//  - Faces are filled line by line, one texture lookup per 4 pixels. Every
//    other frame is drawn 2 pixels over, so the eye sees finer steps.
//  - The three pairs of sides have 64 colors each. Light only changes those.
//  - Three pages of video memory take turns: one shown, one next, one drawn.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { Copper } from '../plasma/copper';

const HEIGHT = 134; // of 400 lines, each shown 3 times
const ROW = 160; // bytes per line, 640 pixels, of which 320 are shown
const PAGE = 0x5500;
const EMPTY = 640; // left edge of a line with nothing on it

const POINTS = [
  [125, 125, 125], [125, -125, 125], [-125, -125, 125], [-125, 125, 125],
  [125, 125, -125], [125, -125, -125], [-125, -125, -125], [-125, 125, -125],
];
/** Four corners and a color set for each side. */
const FACES = [
  [1, 2, 3, 0, 0], [7, 6, 5, 4, 0], [0, 4, 5, 1, 1], [1, 5, 6, 2, 2], [2, 6, 7, 3, 1], [3, 7, 4, 0, 2],
];
/** The piece of texture shown on every side. */
const TEXTURE = [[64, 4], [190, 4], [190, 60], [64, 60]];

interface Data {
  sinit: Int16Array;
  spline: Int16Array;
  path: Int16Array;
}

/** What the explanation views draw. */
export interface CubeProbe {
  /** Three 256x64 textures of color numbers, and the line shifts. */
  textures: Uint8Array[];
  shifts: Uint8Array;
  /** Start of the video memory page being drawn. */
  page: number;
  /** Position in the shift table, 0..63. */
  slide: number;
  /** One filled line: screen x of its ends, screen y, and the texture there. */
  line: { left: number; right: number; y: number; from: [number, number]; to: [number, number]; color: number } | null;
  /** Brightness of the color sets, 0..64, 32 in side light. */
  light: number[];
  path: Int16Array;
  spline: Int16Array;
  /** Position on the path; 256 per control point. */
  position: number;
}

let data: Data | null = null;

const div = (a: number, b: number) => Math.trunc(a / b);
const fixed = (n: number) => ((n << 16) + 0x8000) | 0;

/** Blends four neighboring control points, for each of their 8 values. */
export function getSpline(path: Int16Array, spline: Int16Array, position: number): Int16Array {
  const point = (position >> 8) * 8;
  const di = position & 255;
  const out = new Int16Array(8);
  for (let i = 0; i < 8; i++) {
    // @code cube.path
    const sum =
      path[point + 24 + i] * spline[di] +
      path[point + 16 + i] * spline[di + 256] +
      path[point + 8 + i] * spline[di + 512] +
      path[point + i] * spline[di + 768];
    out[i] = sum >> 15;
    // @end
  }
  return out;
}

/** The sine wave textures, the shift table and the palette (initvect). */
function makeTextures(): { textures: Uint8Array[]; shifts: Uint8Array; palette: Uint8Array } {
  const sini = Int16Array.from({ length: 1524 }, (_, a) => Math.sin((a / 1024) * Math.PI * 4) * 127);
  const textures = [0, 64, 128].map((base) => {
    const t = new Uint8Array(0x10000);
    // @code cube.texture
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 256; x++) {
        t[y * 256 + x] = div(sini[(y * 4 + sini[x * 2]) & 511], 4) + 32 + base;
      }
    }
    // @end
    return t;
  });
  const shifts = new Uint8Array(128);
  // @code cube.texture
  for (let y = 0; y < 128; y++) shifts[y] = div(sini[y * 8], 3);
  // @end

  const palette = new Uint8Array(768);
  const ramp = (set: number, first: (a: number) => number[], second: (a: number) => number[]) => {
    for (let a = 0; a < 32; a++) {
      palette.set(first(a), set * 192 + a * 3);
      palette.set(second(a), set * 192 + 96 + a * 3);
    }
  };
  ramp(0, (a) => [0, 0, a * 2], (a) => [a * 2, a * 2, 63]); // black, blue, white
  ramp(1, (a) => [a * 2, 0, 0], (a) => [63, a * 2, 0]); // black, red, yellow
  ramp(2, (a) => [a, 0, div(a * 2, 3)], (a) => [31 - a, a * 2, 21]); // black, violet, green
  return { textures, shifts, palette };
}

/** One edge of a side: where it is on a line, in the picture and in the texture. */
class Edge {
  x = 0;
  tx = 0;
  ty = 0;
  private ax = 0;
  private atx = 0;
  private aty = 0;

  constructor(from: number[], to: number[], textureFrom: number[], textureTo: number[]) {
    const dy = to[1] - from[1] || 1;
    this.x = fixed(from[0]);
    this.tx = fixed(textureFrom[0]);
    this.ty = fixed(textureFrom[1]);
    this.ax = div(65536 * (to[0] - from[0]), dy);
    this.atx = div(65536 * (textureTo[0] - textureFrom[0]), dy);
    this.aty = div(65536 * (textureTo[1] - textureFrom[1]), dy);
  }

  next(): void {
    this.x = (this.x + this.ax) | 0;
    this.tx = (this.tx + this.atx) | 0;
    this.ty = (this.ty + this.aty) | 0;
  }
}

class Screen {
  /** Left and right end of what was drawn on every line, for the last 8 frames. */
  private readonly extents = Array.from({ length: 8 }, () => new Uint16Array(512).map((_, i) => (i & 1 ? 0 : EMPTY)));
  private current = 0;
  page = 0;

  constructor(
    private readonly vga: Vga,
    private readonly shifts: Uint8Array,
  ) {}

  /** Blanks all pages, for when frames have been skipped. */
  reset(): void {
    for (const p of this.vga.planes) p.fill(0);
    for (const e of this.extents) e.forEach((_, i) => (e[i] = i & 1 ? 0 : EMPTY));
  }

  /** do_poly: fills one side of the cube, from its topmost corner down. */
  fill(corners: number[][], texture: Uint8Array, slide: number, report?: CubeProbe, color = 0): void {
    let top = 0;
    for (let a = 1; a < 4; a++) if (corners[a][1] < corners[top][1]) top = a;
    let s1 = top;
    let s2 = top;
    let d1 = (s1 + 1) & 3;
    let d2 = (s2 - 1) & 3;
    const edge = (s: number, d: number) => new Edge(corners[s], corners[d], TEXTURE[s], TEXTURE[d]);
    let right = edge(s1, d1);
    let left = edge(s2, d2);
    const middle = (corners[top][1] + Math.max(...corners.map((c) => c[1]))) >> 1;

    let yy = corners[top][1];
    for (let n = 0; n < 4; ) {
      const until = Math.min(corners[d1][1], corners[d2][1]);
      for (; yy < until; yy++) {
        if (yy >= HEIGHT) return;
        if (yy >= 0) {
          if (report && yy === middle) {
            report.line = {
              left: left.x >> 16, right: right.x >> 16, y: yy, color,
              from: [left.tx >> 16, left.ty >> 16], to: [right.tx >> 16, right.ty >> 16],
            };
          }
          this.line(yy, left, right, texture, slide);
        }
        left.next();
        right.next();
      }
      const both = corners[d1][1] === corners[d2][1];
      const first = corners[d1][1] < corners[d2][1];
      if (both || first) {
        s1 = d1;
        d1 = (s1 + 1) & 3;
        right = edge(s1, d1);
        n++;
      }
      if (both || !first) {
        s2 = d2;
        d2 = (s2 - 1) & 3;
        left = edge(s2, d2);
        n++;
      }
    }
  }

  /** do_block: one line, 4 pixels at a time from right to left. */
  private line(y: number, left: Edge, right: Edge, texture: Uint8Array, slide: number): void {
    const { vga, shifts } = this;
    const x2 = (left.x >> 16) & 0xffff;
    const x1 = (right.x >> 16) & 0xffff;
    const extent = this.extents[this.current];
    if (x2 <= extent[y * 2]) extent[y * 2] = x2;
    if (x1 >= extent[y * 2 + 1]) extent[y * 2 + 1] = x1;

    const di = this.page + y * ROW + (x2 >> 2);
    const count = (x1 >> 2) - (x2 >> 2);
    if (count < 0) return;
    const pixel = (tx: number, ty: number) => {
      const v = (ty >> 16) & 0xff;
      return texture[((v << 8) + ((tx >> 16) & 0xff) + shifts[v + slide]) & 0xffff];
    };
    if (count > 1) {
      const steps = count - 1;
      const addx = div(left.tx - right.tx, steps);
      const addy = div(left.ty - right.ty, steps);
      // The fraction of x starts with what the last division left behind.
      let u = (right.tx & 0xff0000) | ((addy >> 16) & 0xffff);
      let v = right.ty;
      const planes = vga.planes;
      // @code cube.scan
      for (let i = count - 1; i > 0; i--) {
        const c = pixel(u, v);
        u += addx;
        v += addy;
        for (const plane of planes) plane[(di + i) & 0xffff] = c; // 4 pixels at once
      }
      // @end
    }
    // The ends of the line, where not all 4 pixels are inside.
    const startMask = (0b1111 << (x2 & 3)) & 0b1111;
    const endMask = 0b1111 >> (3 - (x1 & 3));
    if (count === 0) {
      vga.mapMask = startMask & endMask;
      vga.write(di, pixel(left.tx, left.ty));
    } else {
      vga.mapMask = startMask;
      vga.write(di, pixel(left.tx, left.ty));
      vga.mapMask = endMask;
      vga.write(di + count, pixel(right.tx, right.ty));
    }
  }

  /** do_clear: blanks what this page still shows of 3 frames ago. */
  clear(): void {
    const { vga, page } = this;
    const old = this.extents[(this.current - 3) & 7];
    const now = this.extents[this.current];
    this.current = (this.current + 1) & 7;
    vga.mapMask = 15;
    for (let y = 0; y <= HEIGHT; y++) {
      if (old[y * 2] === EMPTY) continue;
      const row = page + y * ROW;
      const from = old[y * 2] >> 2;
      vga.fill(row + from, 0, (now[y * 2] >> 2) - from);
      const after = now[y * 2 + 1] >> 2;
      vga.fill(row + after + 1, 0, (old[y * 2 + 1] >> 2) - after);
      old[y * 2] = EMPTY;
      old[y * 2 + 1] = 0;
    }
    // Pixels just outside the new edges, in the same bytes.
    for (let y = 0; y < HEIGHT; y++) {
      const row = page + y * ROW;
      const before = now[y * 2] - 1;
      vga.mapMask = 0b1111 >> (3 - (before & 3));
      vga.write(row + (before >> 2), 0);
      const after = now[y * 2 + 1] + 1;
      vga.mapMask = (0b1111 << (after & 3)) & 0b1111;
      vga.write(row + (after >> 2), 0);
    }
    vga.mapMask = 15;
  }
}

/** Turns, moves and projects the corners (count_const and rotate). */
function transform(sinit: Int16Array, [tx, ty, dis, kx, ky, kz]: number[]): { at: number[][]; screen: number[][] } {
  const sin = (k: number) => sinit[k & 1023];
  const cos = (k: number) => sinit[(k & 1023) + 256];
  const [SX, SY, SZ, CX, CY, CZ] = [sin(kx), sin(ky), sin(kz), cos(kx), cos(ky), cos(kz)];
  const mul = (a: number, b: number) => (a * b + 16384) >> 15;
  const m = [
    [(CY * CZ) >> 22, (CY * SZ) >> 22, -SY >> 7],
    [(mul(SX, CZ) * SY - CX * SZ) >> 22, (mul(SX, SY) * SZ + CX * CZ) >> 22, (CY * SX) >> 22],
    [(mul(CX, CZ) * SY + SX * SZ) >> 22, (mul(CX, SY) * SZ - SX * CZ) >> 22, (CY * CX) >> 22],
  ];
  const move = [tx, ty, dis];
  const at = POINTS.map(([x, y, z]) =>
    m.map((r, i) => (((x * r[0]) >> 1) + ((y * r[1]) >> 1) + ((z * r[2]) >> 1) >> 7) + move[i]));
  const screen = at.map(([x, y, z]) => [div(x * 256, z) + 320, div(y * 142, z) + 66]);
  return { at, screen };
}

function* run({ sinit, spline, path }: Data, dis: Dis, vga: Vga): PartRun {
  const { textures, shifts, palette } = makeTextures();
  const copper = new Copper(vga);
  copper.plasma = false;
  vga.setMode('unchained256', HEIGHT);
  vga.rowBytes = ROW;
  vga.dac.fill(0);
  while (!dis.exit() && dis.musplus() < 13) {
    yield;
    copper.frame();
  }

  const probe: CubeProbe = {
    textures, shifts, page: 0, slide: 0, line: null, light: [32, 32, 32], path, spline, position: 0,
  };
  dis.probe.cube = probe;
  dis.mark('cube.texture');

  const screen = new Screen(vga, shifts);
  const shaded = new Uint8Array(768); // fpal
  const lights = [0, 0, 0]; // lls: the last light used by the 1st, 2nd, 3rd visible side
  let skipped = false;
  for (let frames = 1; !dis.exit(); frames++) {
    const plus = dis.musplus();
    if (plus >= -4 && plus < 0) break;
    if (frames === 500) dis.mark('cube.scan');
    if (frames === 1000) dis.mark('cube.light');
    if (frames === 1500) dis.mark('cube.path');

    // swappage: show the page drawn last, moved back by the 2 pixels that every
    // other page is drawn over.
    const shown = { start: vga.start, pan: vga.pan, split: vga.split };
    const shift = (frames & 1) * 2;
    copper.start = ((frames - 1) % 3) * PAGE + 40;
    copper.scroll = shift ? 0 : 4;
    screen.page = (frames % 3) * PAGE;
    yield;
    copper.frame();
    vga.flicker = frames > 2 ? shown : null;
    copper.palette = shaded;

    const position = 4 * 256 + frames * 4;
    const values = getSpline(path, spline, position);
    const { at, screen: corners } = transform(sinit, [...values]);
    const [lkx, lky] = [values[6] & 1023, values[7] & 1023];
    const ls = [
      ((sinit[lkx] >> 8) * (sinit[lky] >> 8)) >> 7,
      sinit[lkx + 256] >> 8,
      ((sinit[lkx] >> 8) * (sinit[lky + 256] >> 8)) >> 7,
    ];
    probe.page = screen.page;
    probe.position = position;
    probe.slide = ((frames & 63) + 1) & 63;
    probe.line = null;

    let slot = 0;
    const visible: number[][] = [];
    for (const face of FACES) {
      // The normal of the side; it is hidden if that points away from us.
      const [p, q, r] = face.map((i) => at[i]);
      const a = q.map((v, i) => v - p[i]);
      const b = r.map((v, i) => v - p[i]);
      const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      if (-p[0] * n[0] - p[1] * n[1] - p[2] * n[2] > 0) continue;
      const c = face[4];
      // @code cube.light
      const light = div(ls[0] * n[0] + ls[1] * n[1] + ls[2] * n[2], 250000) + 32;
      if (lights[slot] !== light) {
        for (let i = c * 192; i < (c + 1) * 192; i++) shaded[i] = (palette[i] * (light & 0xff)) >> 6;
        lights[slot] = light;
      }
      // @end
      probe.light[c] = light;
      slot++;
      visible.push(face);
    }
    // Each page only ever holds its last frame, so older ones need no drawing.
    if (dis.replaying > 6) {
      if (!skipped) screen.reset();
      skipped = true;
      continue;
    }
    skipped = false;
    for (const face of visible) {
      const points = face.slice(0, 4).map((i) => [corners[i][0] + shift, corners[i][1]]);
      screen.fill(points, textures[face[4]], probe.slide, face === visible[0] ? probe : undefined, face[4]);
    }
    screen.clear();
  }
  vga.flicker = null;
}

export const cube: Part = {
  name: 'Plasma cube',
  async load() {
    if (data) return;
    const get = async (name: string) => {
      const r = await fetch(`${import.meta.env.BASE_URL}assets/cube/${name}`);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return new Int16Array(await r.arrayBuffer());
    };
    const [sinit, spline, path] = await Promise.all(['sinit.bin', 'spline.bin', 'path.bin'].map(get));
    data = { sinit, spline, path };
  },
  run(dis, vga) {
    if (!data) throw new Error('cube: load() first');
    return run(data, dis, vga);
  },
};
