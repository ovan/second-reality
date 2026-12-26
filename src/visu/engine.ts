// The 3D engine of Second Reality ("VISU", by PSI): turns, projects, sorts,
// lights, clips and fills the polygons of a scene.
// Ported from reference/SecondReality/VISU: VISU.C, ACALC.ASM, ADRAW.ASM,
// ADRAWCLP.ASM, AVID.ASM and AVIDFILL.ASM. All arithmetic is integer, with the
// rounding of the original, since it decides which pixels an edge covers.

import type { Matrix, Shape } from './scene';

const [UP, DOWN, LEFT, RIGHT, NEAR, FAR] = [1, 2, 4, 8, 16, 32];
const [SHADES, GOURAUD, TWO_SIDED] = [0x0c00, 0x1000, 0x0200];
/** Direction the light comes from. */
const LIGHT = [12118, 10603, 3030];

const i16 = (n: number) => (n << 16) >> 16;
const div = (a: number, b: number) => Math.trunc(a / b);

/** Where to draw: 320 pixels a line, 4 to a byte, in four planes. */
export interface Target {
  planes: Uint8Array[];
  start: number;
}

/** A polygon that is ready to be filled. */
export interface FlatPolygon {
  x: number[];
  y: number[];
  /** Color number, or for smooth shading one per corner (times 256). */
  color: number;
  colors: number[] | null;
}

/** What became of the sides of the last picture, for the explanation views. */
export interface Report {
  drawn: (FlatPolygon & { light: number; lights: number[] | null; object: number })[];
  /** Outlines of sides that face away. */
  hidden: { x: number[]; y: number[] }[];
}

/** Places something as seen from the camera (calc_applyrmatrix). */
export function seenFrom(camera: Matrix, r: Matrix): Matrix {
  const c = camera.m;
  const m = r.m.map((_, i) => {
    const row = i - (i % 3);
    return (c[row] * r.m[i % 3] + c[row + 1] * r.m[(i % 3) + 3] + c[row + 2] * r.m[(i % 3) + 6]) >> 14;
  });
  const at = (row: number) => Math.floor((c[row] * r.x + c[row + 1] * r.y + c[row + 2] * r.z) / 16384);
  return { m, x: at(0) + camera.x, y: at(3) + camera.y, z: at(6) + camera.z };
}

/** Where one corner is as seen from the camera; z is its distance (calc_singlez). */
export function locate(shape: Shape, vertex: number, { m, x, y, z }: Matrix): { x: number; y: number; z: number } {
  const v = shape.vertices;
  const i = vertex * 3;
  const at = (row: number) => Math.floor((m[row] * v[i] + m[row + 1] * v[i + 1] + m[row + 2] * v[i + 2]) / 16384);
  return { x: at(0) + x, y: at(3) + y, z: at(6) + z };
}

/** How much a direction faces the light, 0 to 255. */
function brightness(n: Int16Array, i: number): number {
  // @code city.light
  const facing = n[i] * LIGHT[0] + n[i + 1] * LIGHT[1] + n[i + 2] * LIGHT[2];
  return Math.min(255, Math.max(0, (facing >> 21) + 128));
  // @end
}

/** The shade to add to a color, for 8, 16 or 32 shades (calclight). */
function shade(flags: number, n: Int16Array, i: number): number {
  const kind = (flags & SHADES) >> 10;
  if (!kind) return 1;
  return Math.min(30, Math.max(1, brightness(n, i) >> (6 - kind)));
}

export class Engine {
  report: Report | null = null;
  private window = { left: 0, right: 319, top: 0, bottom: 199, near: 256, far: 1e9 };
  private center = [160, 100];
  private scale = [250, 220];
  /**
   * Edges that corners made by near clipping were ever outside of. The original
   * never clears this, so later polygons may be clipped where they need not be.
   */
  private everOutside = 0;

  /** vid_window */
  setWindow(left: number, right: number, top: number, bottom: number, near: number, far: number): void {
    this.window = { left, right, top, bottom, near, far };
    this.center = [(left + right) >> 1, (top + bottom) >> 1];
  }

  /** vid_cameraangle: a wider view means a smaller scale. */
  setView(fov: number): void {
    const angle = Math.min(16383, Math.max(8 * 64, fov >> 1)) >> 6;
    const cotangent = angle < 2 ? 32767 : Math.trunc(256 / Math.tan((angle * 2 * Math.PI) / 1024));
    const across = ((this.window.right - this.center[0]) * cotangent) >> 8;
    this.scale = [across, (across * 225) >> 8];
  }

  /** Projects a point and tells which sides of the window it is outside of. */
  private project(x: number, y: number, z: number): [number, number, number] {
    const w = this.window;
    // @code city.project
    const sx = div(x * this.scale[0], z) + this.center[0];
    const sy = div(y * this.scale[1], z) + this.center[1];
    // @end
    const outside =
      (sy > w.bottom ? DOWN : 0) | (sy < w.top ? UP : 0) | (sx > w.right ? RIGHT : 0) | (sx < w.left ? LEFT : 0);
    return [i16(sx), i16(sy), outside];
  }

  /** vis_drawobject: draws an object at a place given as seen by the camera. */
  draw(shape: Shape, r: Matrix, target: Target, object = 0): void {
    const { m } = r;
    const count = shape.vertices.length / 3;
    const v = new Float64Array(count * 3);
    const px = new Int16Array(count);
    const py = new Int16Array(count);
    const outside = new Uint8Array(count);
    let allOutside = 0xff;
    const { near, far } = this.window;
    for (let i = 0; i < count; i++) {
      const o = i * 3;
      const [x0, y0, z0] = [shape.vertices[o], shape.vertices[o + 1], shape.vertices[o + 2]];
      // @code city.project
      const x = Math.floor((m[0] * x0 + m[1] * y0 + m[2] * z0) / 16384) + r.x;
      const y = Math.floor((m[3] * x0 + m[4] * y0 + m[5] * z0) / 16384) + r.y;
      const z = Math.floor((m[6] * x0 + m[7] * y0 + m[8] * z0) / 16384) + r.z;
      // @end
      v[o] = x;
      v[o + 1] = y;
      v[o + 2] = z;
      const [sx, sy, flags] = this.project(x, y, Math.max(z, near));
      px[i] = sx;
      py[i] = sy;
      outside[i] = flags | (z < near ? NEAR : 0) | (z > far ? FAR : 0);
      allOutside &= outside[i];
    }
    if (allOutside) return;
    const n = new Int16Array(shape.normals.length);
    for (let i = 0; i < n.length; i += 3) {
      const [x, y, z] = [shape.normals[i], shape.normals[i + 1], shape.normals[i + 2]];
      for (let k = 0; k < 3; k++) n[i + k] = (m[k * 3] * x + m[k * 3 + 1] * y + m[k * 3 + 2] * z) >> 14;
    }

    // The order for the direction we look from: its corner is the nearest one.
    let order = shape.orders[0];
    let nearest = 0x7fffffff;
    for (const o of shape.orders.slice(1)) {
      const z = v[o.vertex * 3 + 2];
      if (z < nearest) {
        nearest = z;
        order = o;
      }
    }

    const data = shape.polygons;
    for (const at of order.polygons) {
      const sides = data.getUint8(at);
      const flags = data.getUint8(at + 1) << 8;
      const base = data.getUint8(at + 2);
      if (data.getInt16(at + 2, true) === -1) continue;
      const normal = data.getInt16(at + 4, true) * 3;
      const corners = Array.from({ length: sides }, (_, i) => data.getInt16(at + 6 + i * 2, true));
      if (!(flags & TWO_SIDED)) {
        const c = corners[0] * 3;
        // @code city.sides
        const facing = n[normal] * v[c] + n[normal + 1] * v[c + 1] + n[normal + 2] * v[c + 2];
        if (facing >= 0) {
          // The side looks away from the camera.
          // @end
          this.report?.hidden.push({ x: corners.map((i) => px[i]), y: corners.map((i) => py[i]) });
          // @code city.sides
          continue;
        }
        // @end
      }
      let every = 0xff;
      let any = 0;
      for (const i of corners) {
        every &= outside[i];
        any |= outside[i];
      }
      if (every) continue;
      const smooth = (flags & GOURAUD) !== 0;
      const light = smooth ? 0 : shade(flags, n, normal);
      const lights = smooth ? corners.map((i) => shade(flags, n, shape.vertexNormals[i] * 3)) : null;
      let polygon: FlatPolygon = {
        x: corners.map((i) => px[i]),
        y: corners.map((i) => py[i]),
        color: (base + light) & 0xff,
        colors: lights?.map((l) => ((l + base) & 0xff) << 8) ?? null,
      };
      if (any) polygon = this.clip(polygon, any, corners, v);
      if (!polygon.x.length) continue;
      this.report?.drawn.push({ ...polygon, light, lights: polygon.colors?.map((c) => (c >> 8) - base) ?? null, object });
      fill(polygon, target);
    }
  }

  private clip(p: FlatPolygon, any: number, corners: number[], v: Float64Array): FlatPolygon {
    const w = this.window;
    if (any & NEAR) {
      p = this.clipNear(p, corners, v);
      any |= this.everOutside;
    }
    if (any & UP && p.x.length) p = clipEdge(p, 'y', w.top, 1);
    if (any & DOWN && p.x.length) p = clipEdge(p, 'y', w.bottom, -1);
    if (any & LEFT && p.x.length) p = clipEdge(p, 'x', w.left, 1);
    if (any & RIGHT && p.x.length) p = clipEdge(p, 'x', w.right, -1);
    return p;
  }

  /** Cuts off what is too near, before projection makes nonsense of it. */
  private clipNear(p: FlatPolygon, corners: number[], v: Float64Array): FlatPolygon {
    const limit = this.window.near;
    const out = new Output(p);
    const z = (i: number) => v[corners[i] * 3 + 2];
    const cut = (a: number, b: number) => {
      let [far, near] = [corners[a] * 3, corners[b] * 3];
      if (v[far + 2] <= v[near + 2]) [far, near] = [near, far];
      const whole = v[far + 2] - v[near + 2];
      const part = v[far + 2] - limit;
      const at = (k: number) => div((v[near + k] - v[far + k]) * part, whole) + v[far + k];
      const [sx, sy, outside] = this.project(at(0), at(1), limit);
      this.everOutside |= outside;
      out.add(sx, sy, out.lastColor);
    };
    walk(p.x.length, (i) => z(i) >= limit, (i) => z(i) > limit, cut, (i) => out.add(p.x[i], p.y[i], p.colors?.[i] ?? 0));
    return out.polygon;
  }
}

/** Collects the corners of a clipped polygon, leaving out repeated ones. */
class Output {
  readonly polygon: FlatPolygon;

  constructor(from: FlatPolygon) {
    this.polygon = { x: [], y: [], color: from.color, colors: from.colors && [] };
  }

  get lastColor(): number {
    return this.polygon.colors?.at(-1) ?? 0;
  }

  /** Whether a corner is the same as the last one. */
  repeats(x: number, y: number): boolean {
    return this.polygon.x.at(-1) === x && this.polygon.y.at(-1) === y;
  }

  add(x: number, y: number, color: number): void {
    if (this.repeats(x, y)) return;
    this.polygon.x.push(x);
    this.polygon.y.push(y);
    this.polygon.colors?.push(color);
  }
}

/**
 * Goes around the corners of a polygon, keeping the visible ones and cutting
 * the edges between a visible and a hidden one. A corner exactly on the limit
 * counts as visible after a visible one, and as hidden after a hidden one.
 */
function walk(
  count: number,
  stays: (i: number) => boolean,
  enters: (i: number) => boolean,
  cut: (last: number, i: number) => void,
  copy: (i: number) => void,
): void {
  let visible = stays(0);
  if (visible) copy(0);
  for (let last = 0, step = 1; step <= count; step++) {
    const i = step % count;
    if (visible) {
      if (stays(i)) copy(i);
      else cut(last, i);
      visible = stays(i);
    } else if (enters(i)) {
      cut(last, i);
      copy(i);
      visible = true;
    }
    last = i;
  }
}

/** newclipup, down, left and right: cuts a polygon at one side of the window. */
function clipEdge(p: FlatPolygon, axis: 'x' | 'y', limit: number, sign: 1 | -1): FlatPolygon {
  const other = axis === 'x' ? 'y' : 'x';
  const out = new Output(p);
  const cut = (last: number, i: number) => {
    // From the corner with the smaller coordinate, so that both polygons
    // sharing an edge get the same point.
    let [a, b] = [i, last];
    if (p[axis][a] >= p[axis][b]) [a, b] = [b, a];
    const part = div((limit - p[axis][a]) * 16384, p[axis][b] - p[axis][a]);
    const between = (values: number[]) => i16(((i16(values[b] - values[a]) * part) >> 14) + values[a]);
    const at = between(p[other]);
    out.add(axis === 'x' ? limit : at, axis === 'x' ? at : limit, p.colors ? between(p.colors) & 0xffff : 0);
  };
  walk(
    p.x.length,
    (i) => (p[axis][i] - limit) * sign >= 0,
    (i) => (p[axis][i] - limit) * sign > 0,
    cut,
    (i) => out.add(p.x[i], p.y[i], p.colors?.[i] ?? 0),
  );
  return out.polygon;
}

/** An edge while a polygon is filled: x (16.16) and color (8.8) on each line. */
class Edge {
  x = 0;
  color = 0;
  private stepX = 0;
  private stepColor = 0;

  start(p: FlatPolygon, from: number, to: number): number {
    const lines = p.y[to] - p.y[from];
    if (lines <= 0) return lines;
    this.x = p.x[from] * 65536 + 32768;
    this.stepX = div((p.x[to] - p.x[from]) * 65536, lines);
    if (p.colors) {
      this.color = p.colors[from];
      this.stepColor = div(i16(p.colors[to] - p.colors[from]), lines);
    }
    return lines;
  }

  next(): void {
    this.x += this.stepX;
    this.color = (this.color + this.stepColor) & 0xffff;
  }
}

/** poly_nrm and poly_grd with their fillers: draws a polygon line by line. */
export function fill(p: FlatPolygon, target: Target): void {
  const count = p.x.length;
  let top = 0;
  for (let i = 1; i < count; i++) if (p.y[i] < p.y[top]) top = i;
  if (Math.max(...p.y) === p.y[top]) return;
  let [li, ri] = [top, top];
  let y = p.y[top];
  let [leftLines, rightLines] = [0, 0];
  const left = new Edge();
  const right = new Edge();
  for (;;) {
    // Follow the outline down on both sides.
    while (leftLines === 0) {
      const to = (li + count - 1) % count;
      leftLines = left.start(p, li, to);
      if (leftLines < 0) return;
      li = to;
    }
    while (rightLines === 0) {
      const to = (ri + 1) % count;
      rightLines = right.start(p, ri, to);
      if (rightLines < 0) return;
      ri = to;
    }
    const lines = Math.min(leftLines, rightLines);
    leftLines -= lines;
    rightLines -= lines;
    for (const end = y + lines; y < end; y++) {
      left.next();
      right.next();
      const [a, b] = [left.x >> 16, right.x >> 16];
      const row = target.start + y * 80;
      if (a === b) continue;
      if (p.colors) {
        if (a < b) smoothLine(target.planes, row, a, b - 1, left.color, right.color);
        else smoothLine(target.planes, row, b, a - 1, right.color, left.color);
      } else {
        for (let x = Math.min(a, b), stop = Math.max(a, b); x < stop; x++) target.planes[x & 3][row + (x >> 2)] = p.color;
      }
    }
  }
}

/**
 * drawfill_grd: one line of a smoothly shaded polygon. The flatter the shading,
 * the coarser it is calculated: a color for every pixel, 2 pixels or 4 pixels.
 */
function smoothLine(planes: Uint8Array[], row: number, left: number, right: number, c1: number, c2: number): void {
  const put = (x: number, c: number) => {
    planes[x & 3][row + (x >> 2)] = (c >> 8) & 0xff;
  };
  if (!(right & 1)) put(right, c2);
  if (left & 1) put(left, c1);
  const first = (left + 1) >> 1;
  const pairs = ((right - 1) >> 1) - first + 1;
  if (pairs <= 0) return;
  const difference = i16(c1 - c2);
  const step = Math.floor((Math.abs(difference) * Math.min(65535, div(65536, pairs))) / 65536) * (difference < 0 ? -1 : 1);
  const x0 = first * 2;
  if (Math.abs(step) >= 400) {
    const half = step >> 1;
    for (let i = 0; i < pairs * 2; i++) put(x0 + i, c2 + half * (pairs * 2 - 1 - i));
  } else if (Math.abs(step) >= 128 || pairs < 4) {
    for (let i = 0; i < pairs; i++) {
      const c = c2 + step * (pairs - 1 - i);
      put(x0 + i * 2, c);
      put(x0 + i * 2 + 1, c);
    }
  } else {
    const blocks = (pairs >> 1) + 1;
    for (let i = 0; i < pairs * 2; i++) {
      const block = ((x0 + i) >> 2) - (x0 >> 2);
      put(x0 + i, c2 - step * 2 + step * 2 * (blocks - 1 - block));
    }
  }
}
