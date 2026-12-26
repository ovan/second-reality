// Live pictures of the machine state. Every view reads the same Vga and Dis
// objects the demo runs on, so they always show the current frame. Amber
// always means "this one, now": the newest, visible or tracked thing.

import type { Dis } from '../core/dis';
import type { Vga } from '../core/vga';
import { getSpline, type CubeProbe } from '../parts/cube';
import { drawLens } from '../parts/lens';
import { COLUMNS, LINES, plasmaWaves, type PlasmaProbe } from '../parts/plasma';
import { DOTS, type DotsProbe } from '../parts/dots';
import { WIDTH } from '../parts/jelly';
import { TEXT_H, TEXT_W } from '../parts/water';
import { fill, type FlatPolygon } from '../visu/engine';

export type ViewSpec =
  | { kind: 'layers'; layers: { label: string; mask: number }[] }
  | { kind: 'echo' }
  | { kind: 'edges' }
  | { kind: 'palette'; title: string; entries: number[]; labels?: string[] }
  | { kind: 'memory'; title: string; stride: number; rows: number; aspect: string }
  | { kind: 'pages'; stride: number; size: number; count: number }
  | { kind: 'queue' }
  | { kind: 'track' }
  | { kind: 'bend' }
  | { kind: 'thirds' }
  | { kind: 'curtain' }
  | { kind: 'lens' }
  /** The walk through the texture; rows shows every tenth screen row. */
  | { kind: 'walk'; rows: boolean }
  | { kind: 'copies' }
  | { kind: 'waves' }
  | { kind: 'weave' }
  | { kind: 'split' }
  | { kind: 'sets' }
  | { kind: 'wobble' }
  | { kind: 'scan' }
  | { kind: 'light' }
  | { kind: 'flight' }
  | { kind: 'ball' }
  | { kind: 'bounce' }
  | { kind: 'shadows' }
  | { kind: 'touched' }
  | { kind: 'reach' }
  | { kind: 'reflect' }
  | { kind: 'map' }
  | { kind: 'ray' }
  | { kind: 'jelly' }
  | { kind: 'spectrum' }
  | { kind: 'floor' }
  | { kind: 'wire' }
  | { kind: 'glass' }
  | { kind: 'changed' }
  | { kind: 'recording' }
  | { kind: 'painting' }
  | { kind: 'above' }
  | { kind: 'outlines' }
  | { kind: 'shades' }
  | { kind: 'textbits' }
  | { kind: 'textedges' }
  | { kind: 'film' }
  | { kind: 'packed' }
  | { kind: 'halves' }
  | { kind: 'ease' }
  | { kind: 'hiddenlines' }
  | { kind: 'ring' }
  | { kind: 'scanline' }
  | { kind: 'script' }
  | { kind: 'programs' };

export interface View {
  el: HTMLElement;
  update(vga: Vga, dis: Dis): void;
}

const AMBER = '#ffb52e';
const AMBER_PX = 0xff2eb5ff; // the same color as little-endian ABGR
const BLACK_PX = 0xff000000;

function element(tag: string, className: string, text = ''): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}

/** A captioned pixel canvas. */
class Figure {
  readonly el = element('figure', 'fig');
  readonly frame = element('div', 'fig-frame');
  readonly px: Uint32Array;
  readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly caption: HTMLElement;

  constructor(label: string, w: number, h: number, aspect = '4 / 3') {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.style.aspectRatio = aspect;
    this.ctx = canvas.getContext('2d')!;
    this.image = this.ctx.createImageData(w, h);
    this.px = new Uint32Array(this.image.data.buffer);
    if (aspect === '4 / 3') this.el.classList.add('tall');
    this.caption = element('figcaption', '', label);
    this.frame.append(canvas);
    this.el.append(this.caption, this.frame);
  }

  set label(text: string) {
    if (this.caption.textContent !== text) this.caption.textContent = text;
  }

  /** Marks the figure as the one being drawn right now. */
  set active(on: boolean) {
    this.el.classList.toggle('active', on);
  }

  flush(): void {
    this.ctx.putImageData(this.image, 0, 0);
  }
}

function row(...figures: Figure[]): HTMLElement {
  const e = element('div', 'fig-row');
  e.append(...figures.map((f) => f.el));
  return e;
}

/** The visible window using only the planes in mask, as shades of gray. */
function drawLayer(vga: Vga, mask: number, out: Uint32Array): void {
  if (vga.mode !== 'planar16') {
    out.fill(BLACK_PX);
    return;
  }
  const single = (mask & (mask - 1)) === 0;
  for (let y = 0; y < 200; y++) {
    const base = vga.start + y * vga.rowBytes;
    for (let x = 0; x < 320; x++) {
      const p = x + (vga.pan & 7);
      const a = (base + (p >> 3)) & 0xffff;
      const bit = 7 - (p & 7);
      let c = 0;
      for (let k = 0; k < 4; k++) c |= ((vga.planes[k][a] >> bit) & 1) << k;
      c &= mask;
      const v = single ? (c ? 230 : 0) : Math.round((c / mask) * 230);
      out[y * 320 + x] = 0xff000000 | (v << 16) | (v << 8) | v;
    }
  }
}

function dacPixels(vga: Vga): Uint32Array {
  return Uint32Array.from({ length: 256 }, (_, i) => {
    const [r, g, b] = vga.dac.subarray(i * 3, i * 3 + 3);
    return 0xff000000 | ((b * 4) << 16) | ((g * 4) << 8) | (r * 4);
  });
}

/** Video memory from byte `from`, laid out `stride` bytes per line, in color. */
function drawMemory(vga: Vga, from: number, stride: number, rows: number, out: Uint32Array): void {
  const lut = dacPixels(vga);
  const [p0, p1, p2, p3] = vga.planes;
  let o = 0;
  for (let i = 0; i < stride * rows; i++) {
    const a = from + i;
    if (vga.mode === 'planar16') {
      for (let b = 7; b >= 0; b--) {
        out[o++] = lut[
          ((p0[a] >> b) & 1) | (((p1[a] >> b) & 1) << 1) | (((p2[a] >> b) & 1) << 2) | (((p3[a] >> b) & 1) << 3)
        ];
      }
    } else {
      out[o++] = lut[p0[a]];
      out[o++] = lut[p1[a]];
      out[o++] = lut[p2[a]];
      out[o++] = lut[p3[a]];
    }
  }
}

/** Outlines the visible window on a memory figure that starts at byte `from`. */
function placeWindow(box: HTMLElement, vga: Vga, from: number, stride: number, rows: number): void {
  const planar = vga.mode === 'planar16';
  const perByte = planar ? 8 : 4;
  const width = stride * perByte;
  const offset = vga.start - from;
  const x = (offset % stride) * perByte + (planar ? vga.pan & 7 : (vga.pan & 7) >> 1);
  const y = Math.floor(offset / stride);
  const h = (vga.height * vga.rowBytes) / vga.rowLines / stride;
  box.style.left = `${(x / width) * 100}%`;
  box.style.top = `${(y / rows) * 100}%`;
  box.style.width = `${(vga.width / width) * 100}%`;
  box.style.height = `${(h / rows) * 100}%`;
}

function layersView(layers: { label: string; mask: number }[]): View {
  const figs = layers.map((l) => new Figure(l.label, 320, 200));
  return {
    el: row(...figs),
    update(vga) {
      figs.forEach((f, i) => {
        drawLayer(vga, layers[i].mask, f.px);
        f.flush();
      });
    },
  };
}

/** The four planes, labeled with how old the image in each one is. */
function echoView(): View {
  const figs = [0, 1, 2, 3].map(() => new Figure('', 320, 200));
  const el = row(...figs);
  el.classList.add('grid');
  return {
    el,
    update(vga, dis) {
      const { newestPlane, echoFrames } = dis.probe;
      figs.forEach((f, i) => {
        const age = ((newestPlane - i + 4) & 3) * echoFrames;
        f.label = `Plane ${i}: ${age ? `${age} frames ago` : 'new'}`;
        f.active = age === 0;
        drawLayer(vga, 1 << i, f.px);
        f.flush();
      });
    },
  };
}

function edgesView(): View {
  const edges = new Figure('1. Edges only', 320, 200);
  const filled = new Figure('2. After the scan', 320, 200);
  return {
    el: row(edges, filled),
    update(vga, dis) {
      const marks = dis.probe.edges;
      // Drawn two pixels wide so thin lines survive scaling down.
      for (let i = 0; i < edges.px.length; i++) {
        edges.px[i] = marks && (marks[i] || (i % 320 && marks[i - 1])) ? AMBER_PX : BLACK_PX;
      }
      edges.flush();
      drawLayer(vga, 1 << dis.probe.newestPlane, filled.px);
      filled.flush();
    },
  };
}

function paletteView(title: string, entries: number[], labels?: string[]): View {
  const el = element('figure', 'fig');
  const strip = element('div', 'swatches');
  const swatches = entries.map((_, i) => {
    const cell = element('div', 'swatch-cell');
    const color = element('div', 'swatch');
    cell.append(color);
    if (labels) cell.append(element('span', '', labels[i]));
    strip.append(cell);
    return color;
  });
  el.append(element('figcaption', '', title), strip);
  return {
    el,
    update(vga) {
      entries.forEach((e, i) => {
        const [r, g, b] = vga.dac.subarray(e * 3, e * 3 + 3);
        swatches[i].style.background = `rgb(${r * 4} ${g * 4} ${b * 4})`;
      });
    },
  };
}

function memoryView(title: string, stride: number, rows: number, aspect: string): View {
  let fig: Figure | null = null;
  const el = element('div', 'fig-row');
  const box = element('div', 'window');
  let mode = '';
  return {
    el,
    update(vga) {
      if (!fig || mode !== vga.mode) {
        mode = vga.mode;
        fig = new Figure(title, stride * (mode === 'planar16' ? 8 : 4), rows, aspect);
        fig.frame.append(box);
        el.replaceChildren(fig.el);
      }
      drawMemory(vga, 0, stride, rows, fig.px);
      fig.flush();
      placeWindow(box, vga, 0, stride, rows);
    },
  };
}

function pagesView(stride: number, size: number, count: number): View {
  const figs = Array.from({ length: count }, (_, i) => new Figure(`Page ${i + 1}`, stride * 8, 200, '8 / 3'));
  const box = element('div', 'window');
  const el = row(...figs);
  el.classList.add('grid');
  return {
    el,
    update(vga) {
      if (vga.mode !== 'planar16') return;
      const shown = Math.floor(vga.start / size);
      figs.forEach((f, i) => {
        drawMemory(vga, i * size, stride, 200, f.px);
        f.flush();
        f.active = i === shown;
      });
      figs[shown]?.frame.append(box);
      placeWindow(box, vga, shown * size, stride, 200);
    },
  };
}

/** The tunnel from above: circle centers from near (left) to far (right). */
function queueView(): View {
  const W = 640;
  const H = 200;
  const fig = new Figure('The queue from above: near on the left, far on the right', W, H, '16 / 5');
  return {
    el: fig.el,
    update(_vga, dis) {
      const { ctx } = fig;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      const t = dis.probe.tunnel;
      if (!t) return;
      for (let z = 80; z >= 4; z--) {
        if (!t.color[z]) continue;
        const x = 14 + ((z - 4) / 76) * (W - 28);
        const y = H / 2 + ((t.x[z] - t.x[5]) / 400) * H;
        const tracked = z === t.trackZ;
        ctx.fillStyle = tracked ? AMBER : t.color[z] === 64 ? '#d8d5cf' : '#77746e';
        ctx.fillRect(x - (tracked ? 2 : 1), y - 22, tracked ? 4 : 2, 44);
      }
    },
  };
}

/** The screen with one circle picked out as it approaches. */
function trackView(): View {
  const fig = new Figure('The same circle on screen', 320, 200);
  return {
    el: fig.el,
    update(vga, dis) {
      for (let i = 0; i < 64000; i++) fig.px[i] = vga.linear[i] ? 0xff6e7477 : BLACK_PX;
      const t = dis.probe.tunnel;
      if (t) {
        for (const p of t.trackDots) {
          if (p >= 64000) continue;
          fig.px[p] = AMBER_PX;
          if (p % 320 < 319) fig.px[p + 1] = AMBER_PX;
          if (p < 63680) fig.px[p + 320] = AMBER_PX;
        }
      }
      fig.flush();
    },
  };
}

/**
 * The flat picture that scrolls, and where one of its columns ends up on
 * screen. It is shown in the current palette unless a color function is given.
 */
function bendView(part: 'forest' | 'water', what: string, W: number, H: number, color?: (v: number) => number): View {
  const flat = new Figure(`The ${what} in memory, ${W}x${H} pixels`, W, H, `${W} / ${H}`);
  const bent = new Figure('Where the amber column lands on screen', 320, 200);
  const el = element('div', 'fig-stack');
  el.append(flat.el, bent.el);
  return {
    el,
    update(vga, dis) {
      const f = dis.probe[part];
      if (!f) return;
      const lut = dacPixels(vga);
      const followed = (x: number) => Math.abs(x - f.column) <= 1; // 3 wide, to be visible
      for (let i = 0; i < W * H; i++) {
        flat.px[i] = followed(i % W) ? AMBER_PX : color ? color(f.text[i]) : f.text[i] ? lut[f.text[i]] : BLACK_PX;
      }
      flat.flush();
      for (let i = 0; i < 64000; i++) bent.px[i] = dim(lut[vga.linear[i]]);
      for (const table of f.pos) {
        let p = 0;
        for (let i = 0; i < W * H; i++) {
          const count = table[p++];
          if (followed(i % W)) for (let k = 0; k < count; k++) bent.px[table[p + k]] = AMBER_PX;
          p += count;
        }
      }
      bent.flush();
    },
  };
}

/** A magnified piece of the hill for each of the three address tables. */
function thirdsView(): View {
  const [X, Y, ZOOM] = [100, 110, 5];
  const [W, H] = [64, 40];
  const figs = [1, 2, 3].map((n) => new Figure(`Set ${n}`, W * ZOOM, H * ZOOM));
  const whole = new Figure('All three on screen, magnified 5 times', W * ZOOM, H * ZOOM);
  const el = element('div', 'fig-stack');
  el.append(row(...figs), whole.el);
  let masks: Uint8Array[] | null = null;
  let third = -1;
  let since = 0;
  const draw = (fig: Figure, color: (address: number) => number) => {
    for (let y = 0; y < H * ZOOM; y++) {
      for (let x = 0; x < W * ZOOM; x++) {
        const address = (Y + Math.floor(y / ZOOM)) * 320 + X + Math.floor(x / ZOOM);
        fig.px[y * W * ZOOM + x] = color(address);
      }
    }
    fig.flush();
  };
  return {
    el,
    update(vga, dis) {
      const f = dis.probe.forest;
      if (!f) return;
      masks ??= f.pos.map((table) => {
        const mask = new Uint8Array(64000);
        for (let p = 0; p < table.length; p += table[p] + 1) {
          for (let k = 1; k <= table[p]; k++) mask[table[p + k]] = 1;
        }
        return mask;
      });
      // The sets change every frame: outlining the current one would flicker
      // while playing, so it is only done once it stays put.
      if (f.third !== third) {
        third = f.third;
        since = performance.now();
      }
      const still = performance.now() - since > 100;
      const lut = dacPixels(vga);
      figs.forEach((fig, i) => {
        fig.active = still && i === third;
        draw(fig, (a) => (masks![i][a] ? lut[vga.linear[a]] : BLACK_PX));
      });
      draw(whole, (a) => lut[vga.linear[a]]);
    },
  };
}

/** Halves the brightness of a pixel. */
const dim = (c: number) => 0xff000000 | ((c >> 1) & 0x7f7f7f);

/** The whole picture in memory with the two moving points of every line. */
function curtainView(): View {
  const fig = new Figure('The picture in memory, and the two points per line', 320, 200);
  return {
    el: fig.el,
    update(vga, dis) {
      const c = dis.probe.curtain;
      if (!c) return;
      const lut = dacPixels(vga);
      for (let i = 0; i < 64000; i++) fig.px[i] = dim(lut[c.back[i]]);
      for (let y = 0; y < 200; y++) {
        for (const edge of [c.left, c.right]) {
          const x = edge[y] >> 6;
          for (let k = -1; k <= 1; k++) if (x + k >= 0 && x + k < 320) fig.px[y * 320 + x + k] = AMBER_PX;
        }
      }
      fig.flush();
    },
  };
}

/** The lens over a checkerboard, and the picture pixels it reads. */
function lensView(): View {
  const board = new Figure('The same table over a checkerboard', 320, 200);
  const source = new Figure('Picture pixels the glass shows (amber)', 320, 200);
  const el = element('div', 'fig-stack');
  el.append(board.el, source.el);
  const square = (a: number) => (((a % 320) >> 4) + (Math.floor(a / 320) >> 4)) & 1;
  const COLORS = [0xff2b2826, 0xff8c8782, 0xff5a3a26, 0xffd8b08a]; // dark, light, and both through glass
  return {
    el,
    update(vga, dis) {
      const p = dis.probe.lens;
      if (!p) return;
      const lut = dacPixels(vga);
      for (let i = 0; i < 64000; i++) {
        board.px[i] = COLORS[square(i)];
        source.px[i] = dim(lut[p.back[i]]);
      }
      drawLens(p.shape, p.x, p.y, (to, from, tint) => {
        if (!tint) return;
        if (to < 64000) board.px[to] = COLORS[2 + square(from)];
        if (from < 64000) source.px[from] = AMBER_PX;
      });
      board.flush();
      source.flush();
    },
  };
}

type Point = [number, number];

/** Traces screen rows (as lines in a figure) from texture coordinates. */
function strokeRows(ctx: CanvasRenderingContext2D, lines: [Point, Point][], width: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const [a, b] of lines) {
    ctx.moveTo(...a);
    ctx.lineTo(...b);
  }
  ctx.stroke();
}

/** The endlessly repeating texture with the screen's outline lying on it. */
function walkView(rows: boolean): View {
  const [W, H] = [320, 240];
  const fig = new Figure(rows ? 'Every tenth screen row, on the picture' : 'The screen, lying on the picture', W, H);
  return {
    el: fig.el,
    update(vga, dis) {
      const p = dis.probe.roto;
      if (!p) return;
      const at = (sx: number, sy: number): Point => [
        p.x + p.pixel[0] * sx + p.row[0] * sy,
        p.y + p.pixel[1] * sx + p.row[1] * sy,
      ];
      const [cx, cy] = at(80, 50);
      // Zooms out when needed, so that the outline always fits.
      const texels = Math.max(2, Math.hypot(...p.pixel) * 1.05);
      const lut = dacPixels(vga);
      for (let y = 0; y < H; y++) {
        const v = Math.floor(cy + (y - H / 2) * texels) & 255;
        for (let x = 0; x < W; x++) {
          const u = Math.floor(cx + (x - W / 2) * texels) & 255;
          fig.px[y * W + x] = dim(lut[p.rotpic[(v << 8) | u]]);
        }
      }
      fig.flush();
      const view = (sx: number, sy: number): Point => {
        const [u, v] = at(sx, sy);
        return [(u - cx) / texels + W / 2, (v - cy) / texels + H / 2];
      };
      const corners = [view(0, 0), view(160, 0), view(160, 100), view(0, 100)];
      if (rows) {
        const lines = Array.from({ length: 11 }, (_, i): [Point, Point] => [view(0, i * 10), view(160, i * 10)]);
        strokeRows(fig.ctx, lines, 1.5, AMBER);
      } else {
        strokeRows(fig.ctx, corners.map((c, i): [Point, Point] => [c, corners[(i + 1) & 3]]), 1.5, AMBER);
      }
      strokeRows(fig.ctx, [[corners[0], corners[1]]], 4, AMBER); // the top of the screen
    },
  };
}

/** Both copies of the texture; the one in use shows the direction of a row. */
function copiesView(): View {
  const S = 256;
  const upright = new Figure('Upright', S, S, '1 / 1');
  const turned = new Figure('Turned by 90 degrees', S, S, '1 / 1');
  return {
    el: row(upright, turned),
    update(vga, dis) {
      const p = dis.probe.roto;
      if (!p) return;
      const lut = dacPixels(vga);
      const length = Math.hypot(...p.pixel);
      const [u, v] = [(p.pixel[0] / length) * 90, (p.pixel[1] / length) * 90];
      [upright, turned].forEach((fig, i) => {
        const used = p.turned === (i === 1);
        const pic = i ? p.rotpic90 : p.rotpic;
        for (let k = 0; k < S * S; k++) fig.px[k] = used ? lut[pic[k]] : dim(dim(lut[pic[k]]));
        fig.active = used;
        fig.flush();
        if (!used) return;
        const [dx, dy] = i ? [-v, u] : [u, v];
        const tip: Point = [128 + dx, 128 + dy];
        const barb = (side: number): Point => [
          tip[0] - dx * 0.25 + side * dy * 0.18,
          tip[1] - dy * 0.25 - side * dx * 0.18,
        ];
        strokeRows(fig.ctx, [[[128 - dx, 128 - dy], tip], [tip, barb(1)], [tip, barb(-1)]], 6, AMBER);
      });
    },
  };
}

const gray = (v: number) => 0xff000000 | (v * 0x10101);

/** Palette data (6-bit) as pixels. */
function rgbPixels(rgb: Uint8Array): Uint32Array {
  return Uint32Array.from({ length: 256 }, (_, i) =>
    0xff000000 | (rgb[i * 3 + 2] << 18) | (rgb[i * 3 + 1] << 10) | (rgb[i * 3] << 2));
}

/** Fills a COLUMNS x LINES/2 figure with one plasma. */
function drawPlasma(fig: Figure, p: PlasmaProbe, c: number[], color: (first: number, second: number) => number): void {
  for (let y = 0; y < LINES / 2; y++) {
    for (let x = 0; x < COLUMNS; x++) fig.px[y * COLUMNS + x] = color(...plasmaWaves(p.waves, c, x, y * 2));
  }
  fig.flush();
}

/** One plasma taken apart: the two waves as gray, and their sum in color. */
function wavesView(): View {
  const [first, second, sum] = ['Wave 1', 'Wave 2', 'Added up, as colors'].map((t) => new Figure(t, COLUMNS, LINES / 2));
  const el = element('div', 'fig-stack');
  el.append(row(first, second), sum.el);
  return {
    el,
    update(vga, dis) {
      const p = dis.probe.plasma;
      if (!p) return;
      const lut = dacPixels(vga);
      drawPlasma(first, p, p.k, (a) => gray(Math.min(255, a * 2)));
      drawPlasma(second, p, p.k, (_, b) => gray(Math.min(255, b * 2)));
      drawPlasma(sum, p, p.k, (a, b) => lut[(a + b) & 255]);
    },
  };
}

/** The two plasmas, and a magnified piece of the checkerboard they make. */
function weaveView(): View {
  const one = new Figure('Plasma 1', COLUMNS, LINES / 2);
  const two = new Figure('Plasma 2', COLUMNS, LINES / 2);
  const [W, H, ZOOM_X, ZOOM_Y] = [40, 38, 8, 6];
  const woven = new Figure('On screen, magnified 8 times', W * ZOOM_X, H * ZOOM_Y);
  const el = element('div', 'fig-stack');
  el.append(row(one, two), woven.el);
  return {
    el,
    update(vga, dis) {
      const p = dis.probe.plasma;
      if (!p) return;
      const lut = dacPixels(vga);
      drawPlasma(one, p, p.k, (a, b) => lut[(a + b) & 255]);
      drawPlasma(two, p, p.l, (a, b) => lut[(a + b) & 255]);
      for (let y = 0; y < H * ZOOM_Y; y++) {
        for (let x = 0; x < W * ZOOM_X; x++) {
          const sx = 24 + Math.floor(x / ZOOM_X);
          const sy = 170 + Math.floor(y / ZOOM_Y);
          woven.px[y * W * ZOOM_X + x] = lut[vga.planes[sx & 3][sy * vga.rowBytes + (sx >> 2)]];
        }
      }
      woven.flush();
    },
  };
}

/** Video memory with the two pieces the split screen is put together from. */
function splitView(): View {
  const [W, H] = [384, 682];
  const memory = new Figure('Video memory: the plasma stays at the top', W, H, `${W} / ${H * 0.85}`);
  const screen = new Figure('The screen: amber starts over from the top of memory', 320, 400);
  const box = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    if (h > 0) ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
  };
  const GRAY = '#9b968c';
  return {
    el: row(memory, screen),
    update(vga) {
      const lut = dacPixels(vga);
      const shown = Math.min(vga.split + 1, 400); // lines above the split
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) memory.px[y * W + x] = lut[vga.planes[x & 3][y * vga.rowBytes + (x >> 2)]];
      }
      memory.flush();
      box(memory.ctx, 0, Math.floor(vga.start / vga.rowBytes), 320, shown, GRAY);
      box(memory.ctx, 0, 0, 320, 400 - shown, AMBER);
      for (let y = 0; y < 400; y++) {
        const from = (y < shown ? vga.start + y * vga.rowBytes : (y - shown) * vga.rowBytes);
        for (let x = 0; x < 320; x++) screen.px[y * 320 + x] = lut[vga.planes[x & 3][(from + (x >> 2)) & 0xffff]];
      }
      screen.flush();
      box(screen.ctx, 0, 0, 320, shown, GRAY);
      box(screen.ctx, 0, shown, 320, 400 - shown, AMBER);
    },
  };
}

/** One plasma in each of the three color sets, and the palette in use. */
function setsView(): View {
  const figs = [1, 2, 3].map((n) => new Figure(`Set ${n}`, COLUMNS, LINES / 2));
  const strip = new Figure('All 256 colors right now', 256, 20, '256 / 30');
  const el = element('div', 'fig-stack');
  el.append(row(...figs), strip.el);
  return {
    el,
    update(vga, dis) {
      const p = dis.probe.plasma;
      if (!p) return;
      figs.forEach((fig, i) => {
        const lut = rgbPixels(p.sets[i]);
        fig.active = i === p.set;
        drawPlasma(fig, p, p.k, (a, b) => lut[(a + b) & 255]);
      });
      const lut = dacPixels(vga);
      for (let i = 0; i < strip.px.length; i++) strip.px[i] = lut[i & 255];
      strip.flush();
    },
  };
}

/** The cube's texture, as stored or with its lines shifted as they are now. */
function drawTexture(fig: Figure, vga: Vga, p: CubeProbe, set: number, shifted: boolean): void {
  const lut = dacPixels(vga);
  for (let y = 0; y < 64; y++) {
    const shift = shifted ? p.shifts[y + p.slide] : 0;
    for (let x = 0; x < 256; x++) {
      // The addition may carry into the next line, just like the address does.
      fig.px[y * 256 + x] = lut[p.textures[set][y * 256 + x + shift]] || BLACK_PX;
    }
  }
  fig.flush();
}

function wobbleView(): View {
  const stored = new Figure('The picture as stored', 256, 64, '3 / 1');
  const shifted = new Figure('With every line shifted, as used now', 256, 64, '3 / 1');
  const el = element('div', 'fig-stack');
  el.append(stored.el, shifted.el);
  return {
    el,
    update(vga, dis) {
      const p = dis.probe.cube;
      if (!p) return;
      drawTexture(stored, vga, p, 0, false);
      drawTexture(shifted, vga, p, 0, true);
    },
  };
}

/** One filled line, on the screen and in the texture. */
function scanView(): View {
  const H = 134;
  const onScreen = new Figure('One line of the first side on screen', 320, H);
  const inTexture = new Figure('The same line in the picture', 256, 64, '3 / 1');
  const el = element('div', 'fig-stack');
  el.append(onScreen.el, inTexture.el);
  return {
    el,
    update(vga, dis) {
      const p = dis.probe.cube;
      if (!p) return;
      // The page drawn in this frame; it is shown in the next one.
      const lut = dacPixels(vga);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < 320; x++) {
          const a = p.page + y * vga.rowBytes + ((x + 160) >> 2);
          onScreen.px[y * 320 + x] = dim(lut[vga.planes[x & 3][a]]);
        }
      }
      onScreen.flush();
      const l = p.line;
      drawTexture(inTexture, vga, p, l?.color ?? 0, false);
      if (!l) return;
      strokeRows(onScreen.ctx, [[[l.left - 160, l.y], [l.right - 160, l.y]]], 3, AMBER);
      strokeRows(inTexture.ctx, [[l.from, l.to]], 3, AMBER);
    },
  };
}

/** The three color sets as lit now, with the brightness as a bar. */
function lightView(): View {
  const figs = ['blue', 'red', 'violet'].map(() => new Figure('', 256, 24, '256 / 24'));
  const el = element('div', 'fig-stack');
  el.append(...figs.map((f) => f.el));
  return {
    el,
    update(vga, dis) {
      const p = dis.probe.cube;
      if (!p) return;
      const lut = dacPixels(vga);
      figs.forEach((fig, set) => {
        fig.label = `Color set ${set + 1}: light ${p.light[set]} of 64`;
        for (let i = 0; i < fig.px.length; i++) {
          const x = i & 255;
          const bar = i >= 18 * 256;
          fig.px[i] = bar ? (x < p.light[set] * 4 ? AMBER_PX : BLACK_PX) : lut[set * 64 + (x >> 2)];
        }
        fig.flush();
      });
    },
  };
}

/** The flight's curves over time, through their control points. */
function flightView(): View {
  const [W, H] = [480, 110];
  const curves = [
    { label: 'Distance', channel: 2, min: 250, max: 550 },
    { label: 'Rotation, sideways', channel: 4, min: -50, max: 850 },
    { label: 'Rotation, up and down', channel: 3, min: -50, max: 850 },
  ].map((c) => ({ ...c, fig: new Figure(c.label, W, H, `${W} / ${H}`) }));
  const el = element('div', 'fig-stack');
  el.append(...curves.map((c) => c.fig.el));
  const SPAN = 12 * 256; // control points across the figure
  return {
    el,
    update(_vga, dis) {
      const p = dis.probe.cube;
      if (!p) return;
      const from = Math.max(0, p.position - SPAN / 2);
      const xOf = (position: number) => ((position - from) / SPAN) * W;
      for (const { fig, channel, min, max } of curves) {
        const { ctx } = fig;
        const yOf = (v: number) => H - ((v - min) / (max - min)) * H;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, W, H);
        const at = Array.from({ length: W / 4 + 1 }, (_, i): Point => {
          const position = from + Math.floor((i * 4 * SPAN) / W);
          return [i * 4, yOf(getSpline(p.path, p.spline, position)[channel])];
        });
        strokeRows(ctx, at.slice(1).map((b, i): [Point, Point] => [at[i], b]), 2, '#9b968c');
        ctx.fillStyle = '#ece9e3';
        // At a whole position the second of its four points weighs the most.
        for (let k = Math.ceil(from / 256); k * 256 <= from + SPAN; k++) {
          ctx.fillRect(xOf(k * 256) - 3, yOf(p.path[(k + 1) * 8 + channel]) - 3, 6, 6);
        }
        const now = getSpline(p.path, p.spline, p.position)[channel];
        ctx.fillStyle = AMBER;
        ctx.beginPath();
        ctx.arc(xOf(p.position), yOf(now), 7, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  };
}

/** The dimmed mode 13h screen. */
function dimScreen(fig: Figure, vga: Vga): void {
  const lut = dacPixels(vga);
  for (let i = 0; i < 64000; i++) fig.px[i] = dim(lut[vga.linear[i]]);
}

/** A visible ball to look at: the followed one if possible, else the next. */
function pickBall(p: DotsProbe, wanted: number): number {
  for (let k = 0; k < DOTS; k++) {
    const i = (wanted + k) % DOTS;
    if (p.visible[i] && p.ball[i] % 320 > 20 && p.ball[i] % 320 < 296) return i;
  }
  return -1;
}

/** One ball under a magnifier, and where it is on screen. */
function ballView(): View {
  const [W, H, ZOOM] = [24, 18, 12];
  const large = new Figure('Magnified 12 times', W * ZOOM, H * ZOOM);
  const whole = new Figure('Where it is on screen', 320, 200);
  const el = element('div', 'fig-stack');
  el.append(large.el, whole.el);
  let ball = 0;
  return {
    el,
    update(vga, dis) {
      const p = dis.probe.dots;
      if (!p) return;
      // Keeps to one ball while it can be seen.
      ball = pickBall(p, Math.max(ball, 0));
      dimScreen(whole, vga);
      whole.flush();
      if (ball < 0) return;
      const x0 = (p.ball[ball] % 320) - 10;
      const y0 = Math.min(200 - H, Math.max(0, Math.floor(p.ball[ball] / 320) - 8));
      const lut = dacPixels(vga);
      for (let y = 0; y < H * ZOOM; y++) {
        for (let x = 0; x < W * ZOOM; x++) {
          large.px[y * W * ZOOM + x] = lut[vga.linear[(y0 + Math.floor(y / ZOOM)) * 320 + x0 + Math.floor(x / ZOOM)]];
        }
      }
      large.flush();
      whole.ctx.strokeStyle = AMBER;
      whole.ctx.lineWidth = 2;
      whole.ctx.strokeRect(x0, y0, W, H);
    },
  };
}

/** All balls from the side, with the height and speed of one of them. */
function bounceView(): View {
  const [W, H] = [480, 300];
  const fig = new Figure('From the side: the amber line is its speed', W, H, `${W} / ${H}`);
  return {
    el: fig.el,
    update(_vga, dis) {
      const p = dis.probe.dots;
      if (!p) return;
      const { ctx } = fig;
      const xOf = (v: number) => W / 2 + (v / 17000) * (W / 2);
      const yOf = (v: number) => H - 24 - ((8105 - v) / 13000) * (H - 24);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      strokeRows(ctx, [[[0, H - 21], [W, H - 21]]], 2, '#9b968c');
      ctx.fillStyle = '#9b968c';
      for (let i = 0; i < DOTS; i++) ctx.fillRect(xOf(p.x[i]) - 1, yOf(p.y[i]) - 1, 3, 3);
      const f = p.followed;
      const [x, y] = [xOf(p.x[f]), yOf(p.y[f])];
      strokeRows(ctx, [[[x, y], [x, y + p.speed[f] / 5]]], 3, AMBER);
      ctx.fillStyle = AMBER;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    },
  };
}

/** The screen with lines from some balls down to their shadows. */
function shadowsView(): View {
  const fig = new Figure('Some balls joined to their shadows', 320, 200);
  return {
    el: fig.el,
    update(vga, dis) {
      const p = dis.probe.dots;
      if (!p) return;
      dimScreen(fig, vga);
      for (let i = 0; i < DOTS; i += 16) {
        if (!p.visible[i]) continue;
        const [from, to] = [Math.min(p.ball[i], p.shadow[i]), Math.max(p.ball[i], p.shadow[i])];
        for (let a = from + 1; a <= to && a < 64000; a += 320) fig.px[a] = AMBER_PX;
        if (p.shadow[i] < 63999) fig.px[p.shadow[i]] = fig.px[p.shadow[i] + 1] = AMBER_PX;
      }
      fig.flush();
    },
  };
}

/** The pixels that differ from the background. */
function touchedView(): View {
  const fig = new Figure('', 320, 200);
  return {
    el: fig.el,
    update(vga, dis) {
      const p = dis.probe.dots;
      if (!p) return;
      let count = 0;
      for (let i = 0; i < 64000; i++) {
        const changed = vga.linear[i] !== p.background[i];
        if (changed) count++;
        fig.px[i] = changed ? AMBER_PX : BLACK_PX;
      }
      fig.label = `Balls and shadows: ${Math.round(count / 640)}% of the screen`;
      fig.flush();
    },
  };
}

/** The screen with every pixel the scroller can reach. */
function reachView(): View {
  const fig = new Figure('Pixels that can show the scrolling picture', 320, 200);
  return {
    el: fig.el,
    update(vga, dis) {
      const p = dis.probe.water;
      if (!p) return;
      dimScreen(fig, vga);
      for (const table of p.pos) {
        for (let i = 0; i < table.length; i += table[i] + 1) {
          for (let k = 1; k <= table[i]; k++) {
            // Every other pixel, so that the picture stays recognizable.
            const a = table[i + k];
            if (((a % 320) + Math.floor(a / 320)) & 1) fig.px[a] = AMBER_PX;
          }
        }
      }
      fig.flush();
    },
  };
}

/** The ground around the camera from above, with the edges of the view. */
function mapView(): View {
  const [W, H] = [320, 200];
  const fig = new Figure('The ground from above, the camera at the bottom', W, H);
  return {
    el: fig.el,
    update(_vga, dis) {
      const p = dis.probe.coman;
      if (!p) return;
      // The two tables are walked in directions that turn separately, so the
      // map is laid out by them: up is away from the camera, across is a turn.
      const mid = [(p.left[0] + p.right[0]) / 2, (p.left[1] + p.right[1]) / 2];
      const half = [(p.right[0] - p.left[0]) / 2, (p.right[1] - p.left[1]) / 2];
      const steps = 256;
      for (let y = 0; y < H; y++) {
        const far = ((H - 1 - y) / H) * steps;
        for (let x = 0; x < W; x++) {
          const side = ((x - W / 2) / (W / 2)) * steps * 0.8;
          const a = (p.x + mid[0] * far + half[0] * side) & 0xfffe;
          const b = (p.y + mid[1] * far + half[1] * side) & 0xfffe;
          const h = p.wave1[a >> 1] + p.wave2[b >> 1];
          fig.px[y * W + x] = gray(Math.min(255, Math.max(0, Math.round(90 + h * 1.6))));
        }
      }
      fig.flush();
      const reach = 192;
      const at = (side: number, far: number): Point => [W / 2 + (side / (steps * 0.8)) * (W / 2), H - (far / steps) * H];
      strokeRows(fig.ctx, [[at(0, 0), at(-reach, reach)], [at(0, 0), at(reach, reach)]], 2.5, AMBER);
    },
  };
}

/** The ground under the ray of the middle column, from the side. */
function rayView(): View {
  const [W, H] = [480, 260];
  const fig = new Figure('The middle column from the side: gray ground, white ray', W, H, `${W} / ${H}`);
  let ray: { step: number; ground: number; height: number; hit: boolean }[] = [];
  return {
    el: fig.el,
    update(_vga, dis) {
      const p = dis.probe.coman;
      if (!p) return;
      if (p.ray.length) ray = p.ray; // replays may leave out pictures
      const { ctx } = fig;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      // Steps from 64 on are double, so they are twice as far apart.
      const xOf = (step: number) => ((step < 64 ? step : 64 + (step - 64) * 2) / 320) * W;
      const yOf = (v: number) => (-v / 380) * H;
      ray.forEach((r) => {
        ctx.fillStyle = r.hit ? AMBER : '#57534b';
        const w = (r.step < 64 ? 1 : 4) * (W / 320);
        ctx.fillRect(xOf(r.step), yOf(r.ground), Math.ceil(w), H);
      });
      const points = ray.map((r): Point => [xOf(r.step), yOf(r.height)]);
      strokeRows(ctx, points.slice(1).map((b, i): [Point, Point] => [points[i], b]), 2, '#ece9e3');
    },
  };
}

/** The stored picture, and the outline its lines are stretched to. */
function jellyView(): View {
  const stored = new Figure('The picture as stored', WIDTH, 400, `${WIDTH} / 300`);
  const outline = new Figure('Which line is shown where', 320, 400);
  return {
    el: row(stored, outline),
    update(vga, dis) {
      const p = dis.probe.jelly;
      if (!p) return;
      const lut = dacPixels(vga);
      for (let y = 0; y < 400; y++) {
        const mark = y % 50 < 3;
        for (let x = 0; x < WIDTH; x++) stored.px[y * WIDTH + x] = mark ? AMBER_PX : lut[p.rows[y][x]];
        const w = p.width[y];
        const left = 160 - w / 2;
        const marked = p.source[y] % 50 < 3;
        for (let x = 0; x < 320; x++) {
          const inside = w > 0 && x >= left && x <= left + w;
          const edge = inside && (x < left + 3 || x > left + w - 3);
          outline.px[y * 320 + x] = !inside ? BLACK_PX : marked || edge ? AMBER_PX : 0xff37342f;
        }
      }
      stored.flush();
      outline.flush();
    },
  };
}

/** All 256 palette entries, 32 to a line. */
function spectrumView(): View {
  const [COLS, CELL] = [32, 10];
  const fig = new Figure('All 256 colors right now', COLS * CELL, 8 * CELL, '4 / 1');
  return {
    el: fig.el,
    update(vga) {
      const lut = dacPixels(vga);
      for (let y = 0; y < 8 * CELL; y++) {
        for (let x = 0; x < COLS * CELL; x++) {
          fig.px[y * COLS * CELL + x] = lut[Math.floor(y / CELL) * COLS + Math.floor(x / CELL)];
        }
      }
      fig.flush();
    },
  };
}

/** The floor as stored and as shown, with every 20th line of it marked. */
function floorView(): View {
  const stored = new Figure('The floor as stored', 320, 116, '320 / 139');
  const shown = new Figure('The same lines on screen', 320, 200);
  const el = element('div', 'fig-stack');
  el.append(stored.el, shown.el);
  return {
    el,
    update(vga, dis) {
      const p = dis.probe.glenz;
      if (!p) return;
      const lut = dacPixels(vga);
      const marked = (line: number) => line >= 0 && line % 20 < 1;
      for (let y = 0; y < 116; y++) {
        for (let x = 0; x < 320; x++) {
          const c = p.floor[48 + y * 320 + x] * 3;
          stored.px[y * 320 + x] = marked(y)
            ? AMBER_PX
            : 0xff000000 | (p.floor[c + 2] << 18) | (p.floor[c + 1] << 10) | (p.floor[c] << 2);
        }
      }
      for (let y = 0; y < 200; y++) {
        for (let x = 0; x < 320; x++) {
          const a = y * 320 + x;
          shown.px[a] = marked(p.floorLines[y]) ? AMBER_PX : vga.mode === 'chained256' ? lut[vga.linear[a]] : BLACK_PX;
        }
      }
      stored.flush();
      shown.flush();
    },
  };
}

/** The first shape as wires: front sides in amber, back sides in gray. */
function wireView(): View {
  const [W, H] = [480, 360];
  const fig = new Figure('', W, H);
  return {
    el: fig.el,
    update(_vga, dis) {
      const p = dis.probe.glenz;
      if (!p) return;
      const percent = (v: number) => Math.round((v / 120) * 100);
      fig.label = `Width ${percent(p.across)}%, height ${percent(p.height)}%`;
      const { ctx } = fig;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      const at = (i: number): Point => [p.corners[i][0] * 1.5, p.corners[i][1] * 1.8];
      for (const front of [false, true]) {
        const lines = p.faces.filter((f) => f.front === front).flatMap((f) =>
          f.points.map((c, i): [Point, Point] => [at(c), at(f.points[(i + 1) % 3])]));
        strokeRows(ctx, lines, front ? 2 : 1, front ? AMBER : '#77746e');
      }
    },
  };
}

/** The bits of the shapes, taken apart. */
function glassView(): View {
  const front = new Figure('Bits 4 to 7: front sides', 320, 200);
  const low = new Figure('Bits 0 to 3: the rest', 320, 200);
  return {
    el: row(front, low),
    update(_vga, dis) {
      const p = dis.probe.glenz;
      if (!p) return;
      for (let i = 0; i < 64000; i++) {
        front.px[i] = gray(p.colors[i] & 0xf0);
        low.px[i] = gray((p.colors[i] & 7) * 34);
      }
      front.flush();
      low.flush();
    },
  };
}

/** The pixels written in the current frame. */
function changedView(): View {
  const fig = new Figure('', 320, 200);
  return {
    el: fig.el,
    update(vga, dis) {
      const p = dis.probe.glenz;
      if (!p) return;
      let count = 0;
      dimScreen(fig, vga);
      for (let i = 0; i < 64000; i++) {
        if (!p.changed[i]) continue;
        fig.px[i] = AMBER_PX;
        count++;
      }
      fig.label = `Written in this frame: ${Math.round(count / 640)}% of the screen`;
      fig.flush();
    },
  };
}

/** Bytes of the recording used by each picture around now. */
function recordingView(): View {
  const [W, H, SPAN] = [480, 200, 240];
  const fig = new Figure('', W, H, `${W} / ${H}`);
  return {
    el: fig.el,
    update(_vga, dis) {
      const p = dis.probe.scene;
      if (!p) return;
      const { ctx } = fig;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      const from = Math.max(1, p.picture - SPAN + 1);
      for (let i = from; i <= p.picture; i++) {
        const bytes = p.bytes[i] - p.bytes[i - 1];
        ctx.fillStyle = i === p.picture ? AMBER : '#77746e';
        const h = Math.min(H, bytes * 1.5);
        ctx.fillRect((i - from) * (W / SPAN), H - h, W / SPAN - 0.5, h);
      }
      const used = p.picture ? p.bytes[p.picture] - p.bytes[p.picture - 1] : 0;
      fig.label = `Picture ${p.picture} of ${p.pictures - 1}: ${used} bytes`;
    },
  };
}

/** Small screens to draw polygons on that are not the VGA's. */
function scratchScreen(): { planes: Uint8Array[]; clear(color: number): void; show(fig: Figure, lut: Uint32Array): void } {
  const planes = [0, 1, 2, 3].map(() => new Uint8Array(200 * 80));
  return {
    planes,
    clear: (color) => planes.forEach((p) => p.fill(color)),
    show(fig, lut) {
      for (let y = 0; y < 200; y++) for (let x = 0; x < 320; x++) fig.px[y * 320 + x] = lut[planes[x & 3][y * 80 + (x >> 2)]];
      fig.flush();
    },
  };
}

/** The picture after a third and two thirds of its polygons, and done. */
function paintingView(): View {
  const figs = [1, 2, 3].map(() => new Figure('', 320, 200));
  const screen = scratchScreen();
  const el = element('div', 'fig-stack');
  el.append(row(figs[0], figs[1]), figs[2].el);
  return {
    el,
    update(_vga, dis) {
      const p = dis.probe.scene;
      if (!p) return;
      const lut = rgbPixels(p.palette).slice();
      lut[255] = BLACK_PX;
      const all = p.report.drawn;
      screen.clear(255);
      let done = 0;
      figs.forEach((fig, i) => {
        const until = Math.round((all.length * (i + 1)) / 3);
        for (; done < until; done++) fill(all[done], { planes: screen.planes, start: 0 });
        fig.label = `${until} of ${all.length} sides`;
        screen.show(fig, lut);
      });
    },
  };
}

/** The objects from above, as seen from the camera. */
function aboveView(): View {
  const [W, H] = [480, 360];
  const fig = new Figure('', W, H);
  return {
    el: fig.el,
    update(_vga, dis) {
      const p = dis.probe.scene;
      if (!p) return;
      const { ctx } = fig;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      const things = p.objects.filter((o) => o.depth < 1e9);
      const reach = Math.max(8000, ...things.map((o) => o.middle.z), ...things.map((o) => Math.abs(o.middle.x))) * 1.1;
      const at = (x: number, z: number): Point => [W / 2 + (x / reach) * H, H - 12 - (z / reach) * (H - 24)];
      // Half the width of the view is 160 pixels at this many of distance.
      const slope = 160 / 249;
      strokeRows(ctx, [[at(0, 0), at(-reach * slope, reach)], [at(0, 0), at(reach * slope, reach)]], 2.5, AMBER);
      for (const o of things) {
        const [x, y] = at(o.middle.x, o.middle.z);
        const ship = o.name.startsWith('s01');
        ctx.fillStyle = ship ? AMBER : '#b9b4aa';
        ctx.fillRect(x - 4, y - 4, 8, 8);
      }
      fig.label = `From above: ${things.length} objects, the spaceship in amber`;
    },
  };
}

/** Outlines of the sides that are drawn, and of those facing away. */
function outlinesView(): View {
  const fig = new Figure('', 480, 300);
  return {
    el: fig.el,
    update(_vga, dis) {
      const p = dis.probe.scene;
      if (!p) return;
      const { ctx } = fig;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 480, 300);
      const lines = (list: { x: number[]; y: number[] }[]) =>
        list.flatMap(({ x, y }) => x.map((_, i): [Point, Point] => {
          const k = (i + 1) % x.length;
          return [[x[i] * 1.5, y[i] * 1.5], [x[k] * 1.5, y[k] * 1.5]];
        }));
      strokeRows(ctx, lines(p.report.hidden), 1, '#77746e');
      strokeRows(ctx, lines(p.report.drawn), 1.5, AMBER);
      fig.label = `Drawn: ${p.report.drawn.length} sides, skipped: ${p.report.hidden.length}`;
    },
  };
}

/** The picture with nothing but the light. */
function shadesView(): View {
  const fig = new Figure('Only the light, without colors', 320, 200);
  const screen = scratchScreen();
  const lut = Uint32Array.from({ length: 256 }, (_, i) => gray(Math.min(255, i * 8)));
  return {
    el: fig.el,
    update(_vga, dis) {
      const p = dis.probe.scene;
      if (!p) return;
      screen.clear(0);
      for (const side of p.report.drawn) {
        const lit: FlatPolygon = { ...side, color: side.light, colors: side.lights?.map((l) => l * 256) ?? null };
        fill(lit, { planes: screen.planes, start: 0 });
      }
      screen.show(fig, lut);
    },
  };
}

/** The color numbers on screen while the opening titles run. */
function titleScreen(vga: Vga): Uint8Array {
  const out = new Uint8Array(320 * 400);
  if (vga.height === 400) vga.render(out);
  return out;
}

/** The two parts of every pixel of the opening titles. */
function textBitsView(): View {
  const picture = new Figure('Bits 0 to 5: the picture', 320, 400);
  const text = new Figure('Bits 6 and 7: the text', 320, 400);
  return {
    el: row(picture, text),
    update(vga) {
      const lut = dacPixels(vga);
      titleScreen(vga).forEach((c, i) => {
        picture.px[i] = lut[c & 63];
        text.px[i] = gray((c >> 6) * 85);
      });
      picture.flush();
      text.flush();
    },
  };
}

/** The text with the pixels that flip when it moves by 2 pixels. */
function textEdgesView(): View {
  const fig = new Figure('', 320, 200);
  return {
    el: fig.el,
    update(vga) {
      const screen = titleScreen(vga);
      let count = 0;
      // The middle half of the screen, where the credits are.
      for (let y = 0; y < 200; y++) {
        for (let x = 0; x < 320; x++) {
          const i = (y + 130) * 320 + x;
          const flips = x > 1 && ((screen[i] ^ screen[i - 2]) & 0xc0) !== 0;
          if (flips) count++;
          fig.px[y * 320 + x] = flips ? AMBER_PX : gray((screen[i] >> 6) * 40);
        }
      }
      fig.label = `Edges to flip per step: ${count} pixels`;
      fig.flush();
    },
  };
}

/** The pixels a film picture consists of, over the picture itself. */
function filmView(): View {
  const fig = new Figure('', 320, 200);
  return {
    el: fig.el,
    update(vga, dis) {
      const p = dis.probe.film;
      if (!p) return;
      const lut = dacPixels(vga);
      let count = 0;
      for (let i = 0; i < 64000; i++) {
        if (p.written[i]) count++;
        fig.px[i] = p.written[i] ? AMBER_PX : dim(lut[vga.planes[i & 3][p.page + (i >> 2)]]);
      }
      fig.label = `Picture ${p.picture}: ${Math.round(count / 640)}% of the pixels, ${Math.round(p.bytes / 1024)} KB`;
      fig.flush();
    },
  };
}

/** Which pixels of the end logo are stored as runs, and how long each row is. */
function packedView(): View {
  const runs = new Figure('Amber: stored as runs', 320, 400);
  const bars = new Figure('Bytes in each row', 320, 400);
  return {
    el: row(runs, bars),
    update(vga, dis) {
      const p = dis.probe.packed;
      if (!p) return;
      const lut = dacPixels(vga);
      for (let y = 0; y < 400; y++) {
        for (let x = 0; x < 320; x++) {
          const i = y * 320 + x;
          const color = lut[vga.planes[x & 3][i >> 2]];
          runs.px[i] = p.inRun[i] ? AMBER_PX : dim(color);
          bars.px[i] = x < p.sizes[y] ? AMBER_PX : BLACK_PX;
        }
      }
      runs.flush();
      bars.flush();
    },
  };
}

/** The two pieces of video memory that share the screen in the credits. */
function halvesView(): View {
  const [STRIDE, ROWS] = [160, 100];
  const upper = new Figure('Memory for the top of the screen', 640, ROWS, '16 / 5');
  const lower = new Figure('Memory for the bottom, always from address 0', 640, ROWS, '16 / 5');
  const boxes = [upper, lower].map((f) => {
    const box = element('div', 'window');
    f.frame.append(box);
    return box;
  });
  const el = element('div', 'fig-stack');
  el.append(upper.el, lower.el);
  return {
    el,
    update(vga) {
      if (vga.rowLines !== 2) return;
      drawMemory(vga, STRIDE * 200, STRIDE, ROWS, upper.px);
      drawMemory(vga, 0, STRIDE, ROWS, lower.px);
      upper.flush();
      lower.flush();
      const x = (vga.start - STRIDE * 200) * 4 + (vga.pan >> 1);
      const shown = Math.max(0, 399 - vga.split) / 2; // rows below the split
      const place = (box: HTMLElement, left: number, rows: number) => {
        box.style.cssText = `left: ${left / 6.4}%; top: 0; width: 50%; height: ${rows}%`;
        box.hidden = rows === 0;
      };
      place(boxes[0], x, 100 - Math.max(0, shown - 100));
      place(boxes[1], 0, Math.min(100, shown));
    },
  };
}

/** Where the picture and the names are over the time one screen takes. */
function easeView(): View {
  const [W, H] = [640, 260];
  const fig = new Figure('', W, H, '640 / 260');
  return {
    el: fig.el,
    update(_vga, dis) {
      const p = dis.probe.credits;
      if (!p) return;
      const { ctx } = fig;
      const n = p.down.length;
      const px = (i: number) => 10 + (i / (n - 1)) * (W - 20);
      const curve = (values: number[], y: (v: number) => number, color: string) => {
        ctx.beginPath();
        values.forEach((v, i) => ctx.lineTo(px(i), y(v)));
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = AMBER;
        ctx.fillRect(px(p.frame) - 5, y(values[p.frame]) - 5, 10, 10);
      };
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      curve(p.aside, (v) => 70 - (v / 320) * 58, '#d8d5cf');
      curve(p.down, (v) => 160 + (v / 200) * 88, '#77746e');
      fig.label = `Picture (top) is ${Math.abs(p.aside[p.frame])} pixels off center, names (bottom) ${p.down[p.frame]} lines down`;
    },
  };
}

/** Close to a line of the credits, with the font lines that never show. */
function hiddenLinesView(): View {
  const [W, H, LEFT] = [160, 32, 80];
  const drawn = new Figure('Drawn. Amber lines land off screen', W, H, '25 / 3');
  const shown = new Figure('Shown: the other lines, each twice', W, H, '25 / 3');
  const el = element('div', 'fig-stack');
  el.append(drawn.el, shown.el);
  return {
    el,
    update(vga, dis) {
      const p = dis.probe.credits;
      if (!p) return;
      const lut = dacPixels(vga);
      const top = 16 + (p.text[0]?.length ? 0 : 42);
      const pixel = (x: number, y: number) => vga.planes[x & 3][(top + y) * 80 + ((LEFT + x) >> 2)];
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const v = pixel(x, y);
          drawn.px[y * W + x] = y & 1 && v ? AMBER_PX : lut[v];
          shown.px[y * W + x] = lut[pixel(x, y & ~1)];
        }
      }
      drawn.flush();
      shown.flush();
    },
  };
}

/** The two copies of the scrolling text, and the window over both. */
function ringView(): View {
  const ROWS = 401;
  const figs = ['First copy', 'Second copy'].map((l) => new Figure(l, 640, ROWS));
  const boxes = figs.map((f) => {
    const box = element('div', 'window');
    f.frame.append(box);
    return box;
  });
  return {
    el: row(...figs),
    update(vga, dis) {
      const p = dis.probe.greetings;
      if (!p || vga.width !== 640) return;
      const top = vga.start / 80;
      figs.forEach((f, i) => {
        drawMemory(vga, i * ROWS * 80, 80, ROWS, f.px);
        // The line just written, thick enough to survive scaling down.
        const y = Math.min(p.y, ROWS - 4);
        f.px.fill(AMBER_PX, y * 640, (y + 4) * 640);
        f.flush();
        const from = Math.max(0, top - i * ROWS);
        const to = Math.min(ROWS, top + 400 - i * ROWS);
        boxes[i].hidden = to <= from;
        boxes[i].style.cssText = `left: 0; width: 100%; top: ${(from / ROWS) * 100}%; height: ${((to - from) / ROWS) * 100}%`;
      });
    },
  };
}

/** The text line being written, and the two planes that make its shades. */
function scanLineView(): View {
  const [W, H] = [240, 25];
  const labels = ['The text line; amber is being written now', 'Plane 0: worth 1', 'Plane 1: worth 2'];
  const figs = labels.map((l) => new Figure(l, W, H, '8 / 1'));
  const el = element('div', 'fig-stack');
  el.append(...figs.map((f) => f.el));
  let chars: Uint8Array = new Uint8Array();
  return {
    el,
    update(_vga, dis) {
      const p = dis.probe.greetings;
      if (!p) return;
      const resting = !p.chars.length; // a gap: the last text line stays
      if (!resting) chars = p.chars;
      const left = Math.max(0, (W - p.font.measure(chars)) >> 1);
      for (const f of figs) f.px.fill(BLACK_PX);
      for (let y = 0; y < H; y++) {
        const now = !resting && y === p.line;
        if (now) figs[0].px.fill(0xff0c3a50, y * W, (y + 1) * W);
        const waiting = !resting && y > p.line;
        for (const [dx, v] of p.font.line(chars, y)) {
          const x = left + dx;
          if (x >= W || !v) continue;
          figs[0].px[y * W + x] = now ? AMBER_PX : gray(v * (waiting ? 25 : 80));
          if (v & 1) figs[1].px[y * W + x] = gray(waiting ? 70 : 230);
          if (v & 2) figs[2].px[y * W + x] = gray(waiting ? 70 : 230);
        }
      }
      for (const f of figs) f.flush();
    },
  };
}

/** The text file around the line that is coming up the screen. */
function scriptView(): View {
  const [BEFORE, LINES_SHOWN] = [4, 11];
  const el = element('figure', 'fig');
  const list = element('div', 'script');
  const lines = Array.from({ length: LINES_SHOWN }, () => element('div', ''));
  list.append(...lines);
  el.append(element('figcaption', '', 'ENDSCROL.TXT, with the line being drawn in amber'), list);
  let script: string[] = [];
  let source: Uint8Array | null = null;
  let shown = -1;
  return {
    el,
    update(_vga, dis) {
      const p = dis.probe.greetings;
      if (!p) return;
      if (source !== p.text) {
        source = p.text;
        script = new TextDecoder('latin1').decode(source).replaceAll('\x84', 'ä').replaceAll('\x94', 'ö').split('\n');
      }
      let current = 0;
      for (let i = 0; i < p.at; i++) if (p.text[i] === 10) current++;
      if (current === shown) return;
      shown = current;
      lines.forEach((line, i) => {
        const text = script[current - BEFORE + i] ?? '';
        const command = text.startsWith('[') ? 'a gap' : text.startsWith('%') ? 'the end' : '';
        line.textContent = text || '\u00a0';
        if (command) line.append(element('span', '', command));
        line.className = i === BEFORE ? 'now' : '';
      });
    },
  };
}

/** The sizes of the programs that made up the demo. */
function programsView(): View {
  const el = element('figure', 'fig');
  const caption = element('figcaption', '');
  const list = element('div', 'programs');
  el.append(caption, list);
  return {
    el,
    update(_vga, dis) {
      const p = dis.probe.greetings;
      if (!p || list.childElementCount) return;
      const largest = Math.max(...p.programs.map(([, kb]) => kb));
      const total = p.programs.reduce((sum, [, kb]) => sum + kb, 0);
      caption.textContent = `The ${p.programs.length} programs in playing order, in KB (${total} in all)`;
      p.programs.forEach(([file, kb], i) => {
        const item = element('div', i === p.programs.length - 1 ? 'now' : '');
        const bar = element('i', '');
        bar.style.width = `${(kb / largest) * 100}%`;
        const track = element('div', 'track');
        track.append(bar);
        item.append(element('span', '', file.replace('.EXE', '')), track, element('b', '', `${kb}`));
        list.append(item);
      });
    },
  };
}

export function createView(spec: ViewSpec): View {
  switch (spec.kind) {
    case 'layers': return layersView(spec.layers);
    case 'echo': return echoView();
    case 'edges': return edgesView();
    case 'palette': return paletteView(spec.title, spec.entries, spec.labels);
    case 'memory': return memoryView(spec.title, spec.stride, spec.rows, spec.aspect);
    case 'pages': return pagesView(spec.stride, spec.size, spec.count);
    case 'queue': return queueView();
    case 'track': return trackView();
    case 'bend': return bendView('forest', 'text', 237, 31, (v) => gray(v ? 90 + (v - 128) * 20 : 0));
    case 'thirds': return thirdsView();
    case 'curtain': return curtainView();
    case 'lens': return lensView();
    case 'walk': return walkView(spec.rows);
    case 'copies': return copiesView();
    case 'waves': return wavesView();
    case 'weave': return weaveView();
    case 'split': return splitView();
    case 'sets': return setsView();
    case 'wobble': return wobbleView();
    case 'scan': return scanView();
    case 'light': return lightView();
    case 'flight': return flightView();
    case 'ball': return ballView();
    case 'bounce': return bounceView();
    case 'shadows': return shadowsView();
    case 'touched': return touchedView();
    case 'reach': return reachView();
    case 'reflect': return bendView('water', 'picture', TEXT_W, TEXT_H);
    case 'map': return mapView();
    case 'ray': return rayView();
    case 'jelly': return jellyView();
    case 'spectrum': return spectrumView();
    case 'floor': return floorView();
    case 'wire': return wireView();
    case 'glass': return glassView();
    case 'changed': return changedView();
    case 'recording': return recordingView();
    case 'painting': return paintingView();
    case 'above': return aboveView();
    case 'outlines': return outlinesView();
    case 'shades': return shadesView();
    case 'textbits': return textBitsView();
    case 'textedges': return textEdgesView();
    case 'film': return filmView();
    case 'packed': return packedView();
    case 'halves': return halvesView();
    case 'ease': return easeView();
    case 'hiddenlines': return hiddenLinesView();
    case 'ring': return ringView();
    case 'scanline': return scanLineView();
    case 'script': return scriptView();
    case 'programs': return programsView();
  }
}
