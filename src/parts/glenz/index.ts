// Glenz (PSI), part 5 of Second Reality: a checkered floor bounces in, a glass
// shape drops on it, and later a red one grows around it.
// Ported from reference/SecondReality/GLENZ/MAIN.C, ZOOMER.C, VEC.ASM, MATH.ASM
// and NEW.ASM ("TRANSPARENT NEW COPPER").
//
//  - Every pixel is one byte, and each kind of side owns some of its bits: the
//    front sides of the first shape bits 4 to 7, its back sides bit 2, the red
//    shape bits 0 to 2. Sides are combined with XOR and OR, and the palette
//    has a color for every combination. That is all the transparency there is.
//  - Sides are not filled one by one. All edges of a line are sorted, and
//    walking along them gives the color between each two.
//  - That list is compared with the last frame's, and only what differs is
//    written to the screen.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';
import { showTitle, title } from '../title';

interface Data {
  sin1024: Int16Array;
  sine: Int16Array;
  /** 16 colors, then 116 lines of 320 pixels. */
  floor: Uint8Array;
}

/** What the explanation views draw. */
export interface GlenzProbe {
  floor: Uint8Array;
  /** For each screen line of the bouncing floor, the picture line shown, or -1. */
  floorLines: Int16Array;
  /** Colors of the shapes at every pixel, without the background. */
  colors: Uint8Array;
  /** Pixels written in this frame. */
  changed: Uint8Array;
  /** Corners of the first shape on screen, and which of its sides face us. */
  corners: number[][];
  faces: { points: number[]; front: boolean }[];
  /** Stretch of the first shape: across and in height, 120 when at rest. */
  across: number;
  height: number;
}

let data: Data | null = null;

const i16 = (n: number) => (n << 16) >> 16;
const div = (a: number, b: number) => Math.trunc(a / b);

/** A cube with a point raised on each side: 14 corners, 24 triangles. */
const solid = (cube: number, peak: number): number[][] => {
  const [c, p] = [cube, peak];
  return [
    [-c, -c, -c], [c, -c, -c], [c, c, -c], [-c, c, -c], [-c, -c, c], [c, -c, c], [c, c, c], [-c, c, c],
    [0, 0, -p], [0, 0, p], [p, 0, 0], [-p, 0, 0], [0, p, 0], [0, -p, 0],
  ];
};
const FIRST = solid(100 * 50, 170 * 50);
const SECOND = solid(60 * 99, 105 * 99);
const TRIANGLES = [
  [0, 1, 8], [1, 2, 8], [2, 3, 8], [3, 0, 8], [2, 1, 10], [1, 5, 10], [5, 6, 10], [6, 2, 10],
  [2, 6, 12], [6, 7, 12], [7, 3, 12], [3, 2, 12], [0, 3, 11], [3, 7, 11], [7, 4, 11], [4, 0, 11],
  [5, 1, 13], [1, 0, 13], [0, 4, 13], [4, 5, 13], [5, 4, 9], [4, 7, 9], [7, 6, 9], [6, 5, 9],
];

/** calcmatrix: turns around y, x and z. Angles are tenths of a degree. */
function rotation(sine: Int16Array, angles: number[]): number[][] {
  const [ysin, ycos, xsin, xcos, zsin, zcos] = angles.flatMap((a) => {
    const deg = ((a % 3600) + 3600) % 3600;
    return [sine[deg], sine[deg + 900]];
  });
  const mul = (a: number, b: number) => (a * b) >> 15;
  const xy = mul(xsin, ysin);
  return [
    [i16(mul(ycos, zcos) - mul(zsin, xy)), i16(mul(zcos, xy) + mul(ycos, zsin)), -mul(xcos, ysin)],
    [-mul(xcos, zsin), mul(xcos, zcos), xsin],
    [i16(mul(xsin, mul(ycos, zsin)) + mul(ysin, zcos)), i16(mul(ysin, zsin) - mul(mul(ycos, zcos), xsin)), mul(xcos, ycos)],
  ];
}

/** rotlist: note that the second and third result trade places. */
function transform(points: number[][], m: number[][], add: number[]): number[][] {
  return points.map((p) => {
    const [x, z, y] = m.map((r) => Math.floor((r[0] * p[0] + r[1] * p[1] + r[2] * p[2]) / 32768));
    return [x + add[0], y + add[1], z + add[2]];
  });
}

const project = (points: number[][]) =>
  points.map(([x, y, z]) => {
    const depth = Math.max(z, 128);
    return [i16(div(x * 256, depth) + 160), i16(div(y * 213, depth) + 130)];
  });

/** Twice the area of a triangle on screen; negative when seen from behind. */
const area = ([a, b, c]: number[][]) => i16(a[0] - b[0]) * i16(a[1] - c[1]) - i16(a[1] - b[1]) * i16(a[0] - c[0]);

/** Collects sides and works out the color of every pixel. */
class Edges {
  /** Color changes: what is XORed in from a pixel on. */
  private readonly changes = new Uint8Array(64000 + 320);

  add(points: number[][], color: number): void {
    points.forEach((from, i) => {
      let a = from;
      let b = points[(i + 1) % points.length];
      if (a[1] > b[1]) [a, b] = [b, a];
      const lines = b[1] - a[1];
      if (!lines) return;
      const step = div((b[0] - a[0]) * 65536, lines);
      let y = a[1];
      let x = a[0] * 65536;
      if (y < 0) {
        x += step * -y;
        y = 0;
      }
      // @code glenz.edges
      for (const end = Math.min(b[1], 200); y < end; y++, x += step) {
        const at = y * 320 + Math.min(319, Math.max(1, Math.floor(x / 65536)));
        this.changes[at] ^= color; // from here on, this side begins or ends
      }
      // @end
    });
  }

  /** Reads the collected edges and starts over. */
  resolve(colors: Uint8Array): void {
    let color = 0;
    // @code glenz.edges
    for (let i = 0; i < 64000; i++) {
      color ^= this.changes[i];
      colors[i] = color;
    }
    // @end
    this.clear();
  }

  clear(): void {
    this.changes.fill(0);
  }
}

/** Hands out 16 palette entries to every front side of the first shape. */
class Faces {
  private readonly slotOf = new Uint8Array(256);
  private readonly used = new Uint8Array(64);

  constructor(
    private readonly vga: Vga,
    private readonly background: Uint8Array,
  ) {}

  /** demo_glz: the color bits of one side, by its number (2, 4, 6...). */
  color(side: number, cross: number, lightshift: number): number {
    const { slotOf, used } = this;
    if (cross < 0) {
      used[slotOf[side]] = 0;
      slotOf[side] = 0;
      // @code glenz.faces
      return ((side >> 1) & 1) << 2; // a back side: bit 2, on every other one
      // @end
    }
    // The larger a side looks, the more it faces us, and the brighter it is.
    let light: number;
    if (lightshift === 9) {
      light = i16(cross >> 7);
    } else {
      const part = (cross >> 8) & 0xffff;
      light = i16(((part >> 1) | (((cross >> 16) & 1) << 15)) + part);
    }
    light = Math.min(63, Math.max(0, light));

    // Red is whatever the search below leaves in a register; it is only seen
    // for the first frame of a side.
    let red = lightshift === 9 ? 7 : lightshift;
    if (!slotOf[side]) {
      let slot = 2;
      red = 15;
      while (red > 0 && used[slot]) {
        slot += 2;
        red--;
      }
      slotOf[side] = slot;
      used[slot] = 1;
    }
    // @code glenz.faces
    const first = slotOf[side] * 8; // a front side: 16 colors of its own
    // @end
    const rgb = side & 2 ? [red, light >> 1, light] : [light, light, light];
    // @code glenz.faces
    for (let i = 0; i < 16; i++) {
      const below = this.background.subarray(i * 3, i * 3 + 3);
      this.vga.setPalette(first + i, rgb.map((c, k) => Math.min(63, c + (below[k] >> 2))));
    }
    return first;
    // @end
  }
}

/** zoomer2: black closes in on the title from above and below. */
function* wipe(dis: Dis, vga: Vga): PartRun {
  const pal1 = vga.dac.slice(0, 128 * 3);
  const black = (y: number) => {
    vga.mapMask = 15;
    vga.fill(y * 80, 255, 80);
  };
  let zy = 0;
  let zy2 = 0;
  let zya = 0;
  for (let frame = 0; zy !== 260 && !dis.exit(); frame++) {
    const zly = zy;
    zya++;
    zy = Math.min(260, zy + (zya >> 2));
    for (let y = zly; y <= zy; y++) black(y);
    const zly2 = zy2;
    zy2 = div(125 * zy, 260);
    // From the bottom, the original starts at the new line and goes down.
    for (let y = zly2, v = 399 - zy2; y <= zy2; y++, v++) black(v);
    const c = Math.min(frame, 32);
    yield;
    vga.setPalette(0, pal1.map((p) => (p * (32 - c) + 30 * c) >> 5));
  }
}

/** The floor drops in: one flat picture, squeezed to a different height. */
function* bounce(floor: Uint8Array, probe: GlenzProbe, dis: Dis, vga: Vga): PartRun {
  const screen = vga.linear;
  const line = (n: number) => floor.subarray(48 + n * 320, 48 + (n + 1) * 320);
  const put = (y: number, source: number) => {
    if (y > 199) return;
    if (source < 0) screen.fill(0, y * 320, (y + 1) * 320);
    else screen.set(line(source), y * 320);
    probe.floorLines[y] = source;
  };
  let yy = 0;
  let ya = 0;
  while (!dis.exit()) {
    ya++;
    yy += ya;
    if (yy > 48 * 16) {
      yy -= ya;
      ya = div(-ya * 2, 3);
      if (ya > -4 && ya < 4) break;
    }
    // @code glenz.floor
    const y = yy >> 4;
    const y1 = 130 + (y >> 1); // back edge
    const y2 = 130 + ((y * 3) >> 1); // front edge
    const b = y2 > y1 ? div(25600, y2 - y1) : 0;
    for (let ry = y1 - 4; ry < y1; ry++) put(ry, -1);
    let ry = y1;
    for (let c = 0; ry < y2; ry++, c += b) put(ry, c >> 8);
    for (let c = 0; c < 16; c++, ry++) put(ry, c > 7 ? -1 : 100 + c);
    // @end
    yield;
  }
}

function* run({ sin1024, sine, floor }: Data, dis: Dis, vga: Vga): PartRun {
  while (!dis.exit() && dis.musplus() < -19) yield;
  dis.setmframe(0);
  const colors = new Uint8Array(64000);
  const changed = new Uint8Array(64000);
  const probe: GlenzProbe = {
    floor, floorLines: new Int16Array(200).fill(-1), colors, changed, corners: [], faces: [], across: 120, height: 120,
  };
  dis.probe.glenz = probe;
  dis.mark('glenz.floor');
  yield* wipe(dis, vga);

  vga.setMode('chained256');
  vga.dac.fill(0);
  vga.setPalette(0, floor.subarray(0, 48));
  yield* bounce(floor, probe, dis, vga);
  while (!dis.exit() && dis.getmframe() < 300) yield;
  yield;

  const backpal = floor.slice(0, 48);
  for (let a = 0; a < 256; a++) {
    const b = a < 16 ? a : a & 7;
    const more = a & 8 && a > 15 ? 16 : 0;
    vga.setPalette(a, backpal.slice(b * 3, b * 3 + 3).map((c) => Math.min(63, c + more)));
  }
  yield;
  const screen = vga.linear;
  const bgpic = screen.slice();
  while (!dis.exit() && dis.getmframe() < 333) yield;
  yield;

  const pal = backpal.slice();
  const edges = new Edges();
  const faces = new Faces(vga, backpal);
  const next = new Uint8Array(64000);
  let lightshift = 9;
  let [rx, ry] = [0, 0];
  let [ypos, yposa] = [-9000, 0];
  let [boingm, boingd] = [6, 7];
  let [jello, jelloa] = [0, 0];
  let [across, height, redSize] = [120, 120, 0];
  let [firstAt, secondAt] = [[0, 0, 0], [0, 0, 0]];
  let stale = false;
  dis.mark('glenz.bounce');
  for (let frame = 0; frame < 7000 && !dis.exit(); ) {
    const plus = dis.musplus();
    if (plus < 0 && plus > -16) break;
    yield;
    vga.setPalette(0, pal);
    frame++;
    if (frame === 400) dis.mark('glenz.faces');
    if (frame === 860) dis.mark('glenz.two');
    if (frame === 1450) dis.mark('glenz.edges');
    rx = (rx + 32) % 10800;
    ry = (ry + 7) % 10800;
    const isin = (a: number) => sin1024[a & 1023];

    if (frame > 900) {
      // Both shapes float around; the first one leaves upward at the end.
      const a = frame - 900;
      const b = Math.min(50, a);
      firstAt = [
        div(isin(a * 3) * b, 10),
        div(isin(a * 5) * b, 10),
        div((div(isin(a * 4), 2) + 128) * b, 16),
      ];
      secondAt = [-isin(a * 6), -isin(a * 7), isin(a * 8) + 128];
      if (frame > 1800) {
        const c = Math.min(1024, frame - 1800 + 64);
        secondAt = [div(-isin(c * 6) * c, 40), div(-isin(c * 7) * c, 40), div((isin(c * 8) + 128) * c, 40)];
        const up = Math.min(99, frame - 1800);
        firstAt[1] = i16(firstAt[1] - div(up * up, 2));
      }
    }

    if (frame > 800) {
      if (frame > 1220 + 789) {
        if (across > 0) across--;
        if (height > 0) height--;
        if (redSize > 0) redSize--;
      } else {
        redSize = redSize < 180 ? redSize + 2 : 180;
      }
      if (redSize > across) lightshift = 10;
    } else {
      if (frame < 640 + 70) {
        // @code glenz.bounce
        yposa += 31;
        ypos += div(yposa, 40);
        if (ypos > -300) {
          ypos -= div(yposa, 40);
          yposa = div(i16(-yposa * boingm), boingd);
          boingm += 2;
          boingd++;
        }
        if (ypos > -900 && yposa > 0) {
          jello = div(i16((ypos + 900) * 5), 3); // the floor squeezes it
          jelloa = 0;
        }
        // @end
      } else if (ypos > -2800) {
        ypos -= 16;
      } else if (ypos < -2800) {
        ypos += 16;
      }
      // @code glenz.bounce
      across = 120 + div(jello, 30);
      height = 120 - div(jello, 30);
      const a = jello;
      jello += jelloa;
      if ((a < 0 && jello > 0) || (a > 0 && jello < 0)) jelloa = div(jelloa * 5, 6);
      jelloa -= div(jello, 20); // a spring pulls it back into shape
      // @end
    }

    if (frame > 1280 + 789) {
      const b = Math.max(0, 1280 + 789 + 64 - frame);
      for (let a = 0; a < 48; a++) pal[a] = div(backpal[a] * b, 64);
    } else if (frame > 700) {
      if (frame < 765) {
        const b = Math.max(0, 764 - frame);
        for (let a = 0; a < 48; a++) pal[a] = div(backpal[a] * b, 64);
      } else if (frame < 790) {
        // The floor is gone now; make room for the red shape's colors.
        const y = 150 + (frame - 765) * 2;
        bgpic.fill(0, y * 320, (y + 2) * 320);
        screen.fill(0, y * 320, (y + 2) * 320);
        if (frame > 785) {
          for (let a = 0; a < 16; a++) {
            const more = a & 8 ? 16 : 0;
            const r = (a & 1 ? 10 : 0) + (a & 2 ? 30 : 0) + (a & 4 ? 20 : 0) + more;
            backpal.set([Math.min(63, r), more, more], a * 3);
          }
        }
      } else if (frame < 795) {
        pal.set(backpal);
      }
    }

    const scaled = (points: number[][], m: number[][], scale: number[], add: number[]) => {
      const s = scale.map((v, i) => scale.map((_, k) => (i === k ? v * 64 : 0)));
      return transform(transform(points, m, [0, 0, 0]), s, add);
    };
    if (across > 4) {
      let points = scaled(FIRST, rotation(sine, [rx, ry, 0]), [across, across, height], [firstAt[0], i16(ypos + 1500 + firstAt[1]), 7500 + firstAt[2]]);
      if (frame < 800) points = points.map(([x, y, z]) => [x, Math.min(1500, y), z]); // flat on the floor
      const corners = project(points);
      probe.corners = corners;
      probe.faces = [];
      TRIANGLES.forEach((t, i) => {
        const triangle = t.map((p) => corners[p]);
        const cross = area(triangle) | 0;
        probe.faces.push({ points: t, front: cross >= 0 });
        edges.add(triangle, faces.color((i + 1) * 2, cross, lightshift));
      });
    } else {
      probe.faces = [];
    }
    if (frame > 800 && redSize > 4) {
      const angles = [rx, ry, 0].map((a) => 3600 - div(a, 3));
      const corners = project(scaled(SECOND, rotation(sine, angles), [redSize, redSize, redSize], [secondAt[0], i16(ypos + 1500 + secondAt[1]), 7500 + secondAt[2]]));
      TRIANGLES.forEach((t, i) => {
        const triangle = t.map((p) => corners[p]);
        // @code glenz.two
        let color = i & 1 ? 2 : 4; // a back side: bit 1 or bit 2
        if (area(triangle) >= 0) color = i & 1; // a front side: bit 0 or nothing
        // @end
        edges.add(triangle, color);
      });
    }
    probe.across = across;
    probe.height = height;

    // Only the difference to the last picture is drawn, so replays can leave
    // out pictures, except while the floor is being removed.
    if (dis.replaying > 2 && (frame < 760 || frame > 1000)) {
      stale = true;
      edges.clear();
      continue;
    }
    edges.resolve(next);
    for (let i = 0; i < 64000; i++) {
      // @code glenz.edges
      const write = next[i] !== colors[i];
      if (write) screen[i] = next[i] | bgpic[i];
      // @end
      changed[i] = write ? 1 : 0;
      if (stale) screen[i] = next[i] | bgpic[i];
    }
    stale = false;
    colors.set(next);
  }
}

export const glenz: Part = {
  name: 'Glenz',
  music: { song: 'music1', order: 0 },
  async load() {
    if (data) return;
    const [sin1024, sine, floor] = await Promise.all(
      ['dots/sin1024.bin', 'glenz/sine.bin', 'glenz/floor.bin'].map(loadAsset),
    );
    await title.load(); // only needed when starting here
    data = { sin1024: new Int16Array(sin1024), sine: new Int16Array(sine), floor: new Uint8Array(floor) };
  },
  prepare: showTitle,
  run(dis, vga) {
    if (!data) throw new Error('glenz: load() first');
    return run(data, dis, vga);
  },
};
