// Plasma (WILDFIRE), part 11 of Second Reality: two plasmas shown through each
// other, dropping off the screen between color sets.
// Ported from reference/SecondReality/PLZPART/PLZ.C, ASMYT.ASM and COPPER.ASM.
//
//  - A plasma color is the sum of two waves read from a table, where another
//    wave decides how far along to read.
//  - Two plasmas are drawn as a checkerboard. Moving the picture by one line
//    every other frame lets the eye mix them.
//  - The drop is the VGA's split screen: a register says on which line the
//    display starts over from the beginning of memory.
//
// PLZ.C goes on through five color sets, but then the cube after it would miss
// its cue in the music. The demo as shown stops after three, and so does this.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { Copper } from './copper';

export const COLUMNS = 84;
export const LINES = 280;
const ROW = 96; // bytes per line, 384 pixels
const SETS = 3;
/** Music ticks at which the plasma drops. */
const TIMETABLE = [64 * 6 * 2 - 45, 64 * 6 * 4 - 45, 64 * 6 * 5 - 45];
/** Wave positions for each color set: l1..l4, k1..k4. */
const INITTABLE = [
  [1000, 2000, 3000, 4000, 3500, 2300, 3900, 3670],
  [1000, 2000, 4000, 4000, 1500, 2300, 3900, 1670],
  [3500, 1000, 3000, 1000, 3500, 3300, 2900, 2670],
  [1000, 2000, 3000, 4000, 3500, 2300, 3900, 3670],
];

export interface Waves {
  psini: Uint8Array;
  lsini4: Int16Array;
  lsini16: Int16Array;
}

interface Data extends Waves {
  ptau: Uint8Array;
}

/** What the explanation views draw. */
export interface PlasmaProbe {
  waves: Waves;
  k: number[];
  l: number[];
  /** The color sets, 6-bit, and which one is showing. */
  sets: Uint8Array[];
  set: number;
}

let data: Data | null = null;

/** The two waves that are added up for one plasma column on one line. */
export function plasmaWaves({ psini, lsini4, lsini16 }: Waves, c: number[], x: number, y: number): [number, number] {
  // @code plasma.waves
  let bend = lsini16[c[1] + y - x * 4 + 320];
  const first = psini[c[0] + x * 8 + bend];
  bend = lsini4[c[3] + y + x * 16];
  const second = psini[c[2] + y * 2 - x * 4 + 320 + bend];
  // color = first + second
  // @end
  return [first, second];
}

/** Fills one line of a plasma into the planes enabled in mapMask. */
function plzline(vga: Vga, waves: Waves, c: number[], y: number): void {
  const planes = vga.planes.filter((_, i) => vga.mapMask & (1 << i));
  for (let x = 0; x < COLUMNS; x++) {
    const [first, second] = plasmaWaves(waves, c, x, y);
    for (const p of planes) p[y * ROW + x] = first + second;
  }
}

/** The color sets: 256 colors each, blended with one smooth hump (ptau). */
function colorSets(ptau: Uint8Array): Uint8Array[] {
  const zero = () => 0;
  const up = (a: number) => ptau[a];
  const down = (a: number) => ptau[63 - a];
  const full = () => ptau[63];
  const half = (f: (a: number) => number) => (a: number) => f(a) >> 1;
  const set = (quarters: ((a: number) => number)[][]) =>
    Uint8Array.from({ length: 768 }, (_, i) => (i < 3 ? 0 : quarters[Math.floor(i / 192)][i % 3](Math.floor(i / 3) & 63)));
  return [
    set([[up, zero, zero], [down, zero, zero], [zero, zero, up], [up, zero, down]]),
    set([[up, zero, zero], [down, zero, up], [zero, up, down], [up, full, up]]),
    set([[zero, zero, zero], [half(up), half(up), half(up)], [half(down), half(down), half(down)], [zero, zero, zero]]),
  ];
}

function* run(d: Data, dis: Dis, vga: Vga): PartRun {
  const copper = new Copper(vga);
  while (!dis.exit() && dis.musplus() < 0) {
    yield;
    copper.frame();
  }
  dis.setmframe(0);

  const sets = colorSets(d.ptau);
  // The first set fades in from white, so its steps count down; the others
  // fade in from black, over 32 frames.
  const steps = sets.map((s, i) => Int16Array.from(s, (c) => (i ? c * 8 : (c - 63) * 2)));
  steps.push(new Int16Array(768));

  vga.setMode('unchained256', 400);
  vga.rowBytes = ROW;
  vga.dac.fill(63);
  copper.start = ROW * (682 - 400);
  vga.start = copper.start;
  vga.split = 60;
  copper.drop = 128;
  copper.fadeStep = steps[0];

  const probe: PlasmaProbe = { waves: d, k: copper.k, l: copper.l, sets, set: 0 };
  dis.probe.plasma = probe;
  dis.mark('plasma.waves');

  let drops = 0;
  for (let frame = 0; !dis.exit(); frame++) {
    if (frame === 500) dis.mark('plasma.weave');
    if (drops < SETS && dis.getmframe() > TIMETABLE[drops]) {
      drops++;
      copper.clearFade();
      copper.drop = 1;
      copper.fadeStep = steps[drops];
      copper.next = INITTABLE[drops];
      if (drops === 1) dis.mark('plasma.drop');
      if (drops === 2) dis.mark('plasma.palette');
    }
    if (drops === SETS && copper.drop > 64) break;
    if (copper.drop > 64 && drops < SETS) probe.set = drops;

    probe.k = copper.k;
    probe.l = copper.l;
    if (!dis.replaying) {
      const { k, l } = copper;
      // @code plasma.weave
      for (let y = 0; y < LINES; y++) {
        vga.mapMask = 0b1010; // every other pixel...
        plzline(vga, d, y & 1 ? l : k, y);
        vga.mapMask = 0b0101; // ...and the ones between
        plzline(vga, d, y & 1 ? k : l, y);
      }
      // @end
    }
    yield;
    copper.frame();
  }

  copper.drop = 0;
  yield;
  copper.frame();
  vga.split = 500; // off the screen
  vga.flicker = null;
}

export const plasma: Part = {
  name: 'Plasma',
  async load() {
    if (data) return;
    const get = async (name: string) => {
      const r = await fetch(`${import.meta.env.BASE_URL}assets/plasma/${name}`);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return r.arrayBuffer();
    };
    const [psini, lsini4, lsini16, ptau] = await Promise.all(
      ['psini.bin', 'lsini4.bin', 'lsini16.bin', 'ptau.bin'].map(get),
    );
    data = {
      psini: new Uint8Array(psini),
      lsini4: new Int16Array(lsini4),
      lsini16: new Int16Array(lsini16),
      ptau: new Uint8Array(ptau),
    };
  },
  run(dis, vga) {
    if (!data) throw new Error('plasma: load() first');
    return run(data, dis, vga);
  },
};
