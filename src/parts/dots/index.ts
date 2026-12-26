// Mini vector balls (PSI), part 13 of Second Reality: 512 balls drop, bounce,
// spin and scatter over a floor.
// Ported from reference/SecondReality/DOTS/MAIN.C and ASM.ASM.
//
//  - A ball is 8 pixels copied from a table; its distance picks the shade.
//  - One ball a frame is sent off anew. All others just fall and bounce.
//  - Balls are drawn straight on the visible screen. Each one first repairs
//    the background where it was in the last frame.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { loadAsset } from '../assets';

export const DOTS = 512;
const GRAVITY_D = 13; // a bounce keeps 13/16 of the speed
const BOTTOM = 8105;

/** What the explanation views draw. */
export interface DotsProbe {
  x: Int16Array;
  y: Int16Array;
  z: Int16Array;
  speed: Int16Array;
  /** Screen addresses where each ball and shadow were drawn. */
  ball: Uint16Array;
  shadow: Uint16Array;
  /** Whether each ball was visible in this frame. */
  visible: Uint8Array;
  background: Uint8Array;
  /** Index of a ball to follow. */
  followed: number;
}

let sin1024: Int16Array | null = null;

const i16 = (n: number) => (n << 16) >> 16;
const div = (a: number, b: number) => Math.trunc(a / b);

/** rand() of the Microsoft C library, so that the balls scatter the same way. */
function makeRand(): () => number {
  let seed = 1;
  return () => {
    seed = (Math.imul(seed, 214013) + 2531011) | 0;
    return (seed >> 16) & 0x7fff;
  };
}

function makePalette(): Uint8Array {
  const cols = [[0, 0, 0], [4, 25, 30], [8, 40, 45], [16, 55, 60]];
  const pal = new Uint8Array(768);
  for (let a = 0; a < 16; a++) {
    const c = 100 + a * 9;
    cols.forEach(([r, g, b], i) => pal.set([r, (g * c) >> 8, (b * c) >> 8], (a * 4 + i) * 3));
  }
  pal.set([31, 0, 15], 255 * 3);
  for (let a = 0; a < 100; a++) {
    let c = 64 - div(256, a + 4);
    c = div(c * c, 64);
    pal.fill(c >> 2, (64 + a) * 3, (65 + a) * 3);
  }
  return pal;
}

class Balls {
  readonly x = new Int16Array(DOTS);
  readonly y = new Int16Array(DOTS);
  readonly z = new Int16Array(DOTS);
  readonly speed = new Int16Array(DOTS);
  readonly shadow = new Uint16Array(DOTS);
  readonly ball = new Uint16Array(DOTS);
  readonly visible = new Uint8Array(DOTS);
  /** Colors of the middle and the sides of a ball, for each distance. */
  private readonly light = new Uint8Array(128);

  constructor(
    private readonly screen: Uint8Array,
    private readonly background: Uint8Array,
  ) {
    for (let a = 0; a < 128; a++) {
      this.light[a] = 4 * (15 - Math.min(15, Math.max(0, div((a - 31) * 3, 4) + 8)));
    }
  }

  private repair(from: number, count: number): void {
    for (let i = 0; i < count; i++) this.screen[(from + i) & 0xffff] = this.background[(from + i) & 0xffff];
  }

  private eraseBall(at: number): void {
    for (let line = 0; line < 3; line++) this.repair(at + line * 320, 4);
  }

  /** drawdots. Without paint only the movement is calculated. */
  draw(sin: number, cos: number, gravity: number, paint: boolean): void {
    const { screen, background } = this;
    for (let i = 0; i < DOTS; i++) {
      this.visible[i] = 0;
      const X = this.x[i];
      const Z = this.z[i];
      const depth = i16(((Z * cos) >> 16) - ((X * sin) >> 16) + 9000);
      const side = (X * cos + Z * sin) >> 8;
      const sx = div(side + (side >> 3), depth) + 160;
      // @code dots.shadow
      const ground = div(8 << 16, depth) + 100; // where the floor is at this distance
      // @end
      if (sx < 0 || sx > 319 || ground < 0 || ground > 199) {
        if (paint) this.eraseBall(this.ball[i]);
        const old = this.shadow[i];
        const last = this.ball[i] + 640;
        this.shadow[i] = background[last & 0xffff] | (background[(last + 1) & 0xffff] << 8);
        if (paint) this.repair(old, 2);
        continue;
      }
      const shadow = ground * 320 + sx;
      if (paint) {
        this.repair(this.shadow[i], 2);
        // @code dots.shadow
        screen[shadow] = screen[shadow + 1] = 87;
        // @end
      }
      this.shadow[i] = shadow;

      // @code dots.bounce
      this.speed[i] += gravity;
      let y = i16(this.y[i] + this.speed[i]);
      if (y >= BOTTOM) {
        this.speed[i] = i16(-this.speed[i] * GRAVITY_D) >> 4;
        y += this.speed[i];
      }
      this.y[i] = y;
      // @end
      const sy = div(this.y[i] * 64, depth) + 100;
      // @code dots.erase
      if (paint) this.eraseBall(this.ball[i]);
      // @end
      if (sy < 0 || sy > 199) continue;
      const at = sy * 320 + sx;
      this.visible[i] = 1;
      if (paint) {
        // @code dots.balls
        const shade = this.light[depth >> 8];
        const stamp = [
          [0, 2, 2, 0],
          [2, 3, 3, 2],
          [0, 2, 2, 0],
        ];
        stamp.forEach((row, line) =>
          row.forEach((c, x) => {
            if (c) screen[at + line * 320 + x] = c + shade;
          }));
        // @end
      }
      // @code dots.erase
      this.ball[i] = at; // to be erased in the next frame
      // @end
    }
  }
}

function* run(sine: Int16Array, dis: Dis, vga: Vga): PartRun {
  const isin = (deg: number) => sine[deg & 1023];
  const icos = (deg: number) => sine[(deg + 256) & 1023];
  const rand = makeRand();
  // The order in which balls are sent off is shuffled, so that a slow computer
  // does not show them being redrawn from left to right.
  const order = Int16Array.from({ length: DOTS }, (_, a) => a);
  for (let a = 0; a < 500; a++) {
    const b = rand() % DOTS;
    const c = rand() % DOTS;
    [order[b], order[c]] = [order[c], order[b]];
  }
  for (let a = 0; a < 1000; a++) rand(); // shuffles the balls, which are all alike

  vga.setMode('chained256');
  vga.dac.fill(0);
  const pal = makePalette();
  for (let a = 0; a < 100; a++) vga.linear.fill(a + 64, (100 + a) * 320, (101 + a) * 320);
  const background = vga.linear.slice();
  const balls = new Balls(vga.linear, background);
  let dropper = 22000;
  balls.y.fill(2560 - dropper);

  let pal2 = pal.slice();
  for (let b = 64; b >= 0; b--) {
    pal2 = pal.map((c) => Math.max(0, c - b));
    yield;
    yield;
    vga.setPalette(0, pal2);
  }

  const { x, y, z, speed, ball, shadow, visible } = balls;
  dis.probe.dots = { x, y, z, speed, ball, shadow, visible, background, followed: order[200] };
  dis.mark('dots.balls');
  let gravity = 3;
  let f = 0;
  let j = 0;
  let rot = 0;
  let rots = 0;
  let rota = -64;
  let skipped = false;
  for (let frame = 0; !dis.exit() && frame < 2450; ) {
    yield;
    if (frame > 2300) vga.setPalette(0, pal2);
    const plus = dis.musplus();
    if (plus > -4 && plus < 0) break;
    frame++;
    if (frame === 500) f = 0;
    if (frame === 520) dis.mark('dots.bounce');
    if (frame === 1000) dis.mark('dots.shadow');
    if (frame === 1700) dis.mark('dots.erase');
    const i = order[j];
    j = (j + 1) % DOTS;
    if (frame < 500) {
      x[i] = isin(f * 11) * 40;
      y[i] = icos(f * 13) * 10 - dropper;
      z[i] = isin(f * 17) * 40;
      speed[i] = 0;
    } else if (frame < 900) {
      x[i] = icos(f * 15) * 55;
      y[i] = dropper;
      z[i] = isin(f * 15) * 55;
      speed[i] = -260;
    } else if (frame < 1700) {
      const a = div(sine[frame & 1023], 8);
      x[i] = icos(f * 66) * a;
      y[i] = 8000;
      z[i] = isin(f * 66) * a;
      speed[i] = -300;
    } else if (frame < 2360) {
      x[i] = rand() - 16384;
      y[i] = 8000 - (rand() >> 1);
      z[i] = rand() - 16384;
      speed[i] = 0;
      if (frame > 1900 && !(frame & 31) && gravity > 0) gravity--;
    } else if (frame < 2400) {
      const a = frame - 2360;
      pal2 = pal.map((c, n) => Math.min(63, c + a * (n % 3 === 2 ? 4 : 3)));
    } else if (frame < 2440) {
      pal2.fill(Math.max(0, 63 - (frame - 2400) * 2));
    }
    if (dropper > 4000) dropper -= 100;
    const cos = icos(rot) * 64;
    const sin = isin(rot) * 64;
    rots += 2;
    if (frame > 1900) {
      rot += div(rota, 64);
      rota--;
    } else {
      rot = isin(rots);
    }
    f++;
    // A frame only depends on the one before it, so replays can skip painting.
    const paint = dis.replaying <= 2;
    if (paint && skipped) vga.linear.set(background);
    skipped = !paint;
    balls.draw(sin, cos, gravity, paint);
  }
}

export const dots: Part = {
  name: 'Mini vector balls',
  async load() {
    sin1024 ??= new Int16Array(await loadAsset('dots/sin1024.bin'));
  },
  run(dis, vga) {
    if (!sin1024) throw new Error('dots: load() first');
    return run(sin1024, dis, vga);
  },
};
