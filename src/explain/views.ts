// Live pictures of the machine state. Every view reads the same Vga and Dis
// objects the demo runs on, so they always show the current frame. Amber
// always means "this one, now": the newest, visible or tracked thing.

import type { Dis } from '../core/dis';
import type { Vga } from '../core/vga';
import { getSpline, type CubeProbe } from '../parts/cube';
import { drawLens } from '../parts/lens';
import { COLUMNS, LINES, plasmaWaves, type PlasmaProbe } from '../parts/plasma';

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
  | { kind: 'flight' };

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
  const h = (vga.height * vga.rowBytes) / stride;
  box.style.left = `${(x / width) * 100}%`;
  box.style.top = `${(y / rows) * 100}%`;
  box.style.width = `${(320 / width) * 100}%`;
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

/** The flat scroll text, and where one of its columns ends up on screen. */
function bendView(): View {
  const W = 237;
  const H = 31;
  const flat = new Figure('The text in memory, 237x31 pixels', W, H, `${W} / ${H}`);
  const bent = new Figure('Where the amber column lands on screen', 320, 200);
  const el = element('div', 'fig-stack');
  el.append(flat.el, bent.el);
  return {
    el,
    update(vga, dis) {
      const f = dis.probe.forest;
      if (!f) return;
      const followed = (x: number) => Math.abs(x - f.column) <= 1; // 3 wide, to be visible
      for (let i = 0; i < W * H; i++) {
        const v = f.text[i] ? 90 + (f.text[i] - 128) * 20 : 0;
        flat.px[i] = followed(i % W) ? AMBER_PX : 0xff000000 | (v * 0x10101);
      }
      flat.flush();
      const lut = dacPixels(vga);
      for (let i = 0; i < 64000; i++) bent.px[i] = 0xff000000 | ((lut[vga.linear[i]] >> 1) & 0x7f7f7f);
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
    case 'bend': return bendView();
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
  }
}
