// Dottitunneli, the dot tunnel (TRUG), part 5 of Second Reality. Ported from
// reference/SecondReality/TUNNELI/TUN10.PAS.
//
// There is no 3D math at run time. The tunnel is a queue of circles:
//  - Every frame a new circle center, taken from a sum of sines, enters the
//    far end of the queue and all others move one step closer.
//  - A circle's place in the queue gives its size (perspective: 16384 /
//    (z * 7 + 95) picks one of 138 precomputed circles) and its brightness.
//  - Centers are drawn relative to the circle nearest the viewer, so the
//    camera appears to fly along the curve.
//  - Only dots are touched: each dot's previous screen position is remembered
//    and erased just before the dot is drawn again. The screen is never cleared.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';

/** Frame count to exit ("veke" in the original). */
const FRAMES = 1060;
const DOTS = 64;
const FAR = 80;
const NEAR = 4;
/** An offset just below the visible 64000 bytes: dots off screen go here. */
const OFFSCREEN = 64000;

interface TunnelData {
  rings: Int16Array;
  sinit: Int16Array;
  cosit: Int16Array;
}

let data: TunnelData | null = null;

async function loadInt16(name: string): Promise<Int16Array> {
  const url = `${import.meta.env.BASE_URL}assets/tunnel/${name}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Int16Array(await r.arrayBuffer());
}

function setTunnelPalette(vga: Vga): void {
  // Two gray ramps, near to far: 64.. is bright, 128.. is a 3/4 shade. Eight
  // circles use one and the next eight the other, which makes the bands.
  for (let x = 0; x <= 64; x++) {
    const v = 64 - x;
    vga.setPalette(64 + x, [v, v, v]);
  }
  for (let x = 0; x <= 64; x++) {
    const v = Math.trunc(((64 - x) * 3) / 4);
    vga.setPalette(128 + x, [v, v, v]);
  }
  vga.setPalette(68, [0, 0, 0]);
  vga.setPalette(132, [0, 0, 0]);
}

function* run(d: TunnelData, dis: Dis, vga: Vga): PartRun {
  const { rings, sinit, cosit } = d;
  // The queue of circles: center x, y and base color. Index 100 is far away.
  const px = new Int16Array(101);
  const py = new Int16Array(101);
  const color = new Uint8Array(101);
  const oldpos = new Uint16Array(7501);

  vga.setMode('chained256');
  vga.dac.fill(0);
  setTunnelPalette(vga);
  yield;

  // For the explanation views: follow one circle from far to near.
  const trackDots = new Uint16Array(DOTS);
  dis.probe.tunnel = { x: px, color, trackZ: 0, trackDots };
  dis.mark('tunnel.queue');

  const screen = vga.linear;
  let sx = 0;
  let sy = 0;
  for (let frame = 0; frame <= FRAMES && !dis.exit(); frame++) {
    yield;
    if (frame === FRAMES / 2) dis.mark('tunnel.dots');
    const trackZ = FAR - (frame % (FAR - NEAR + 1));
    dis.probe.tunnel.trackZ = trackZ;
    trackDots.fill(OFFSCREEN);

    let slot = 0;
    for (let z = FAR; z >= NEAR; z--) {
      const c = (color[z] + Math.round(z / 1.3)) & 0xff;
      if (c < 64) continue; // no circle here (start and end of the tunnel)
      const dx = px[z] - px[5];
      const dy = py[z] - py[5];
      let ring = Math.trunc(16384 / (z * 7 + 95)) * DOTS * 2;
      // @code tunnel.dots
      for (let i = 0; i < DOTS; i++, ring += 2, slot++) {
        screen[oldpos[slot]] = 0;
        let pos = (rings[ring] + dx) & 0xffff;
        if (pos <= 319) {
          const y = rings[ring + 1] + dy;
          pos += y >= 0 && y < 200 ? y * 320 : OFFSCREEN;
          screen[pos] = c;
        }
        oldpos[slot] = pos;
      // @end
        if (z === trackZ) trackDots[i] = pos;
      }
    }

    // Move every circle one step closer; the new one enters at 99.
    // @code tunnel.queue
    px[100] = cosit[sy & 2047] - sinit[(sy * 3) & 4095] - cosit[sx & 2047];
    py[100] = sinit[(sx * 2) & 4095] - cosit[sx & 2047] + sinit[0];
    px.copyWithin(0, 1);
    py.copyWithin(0, 1);
    color.copyWithin(0, 1);
    sy++;
    sx++;
    // @end
    color[99] = (sy & 15) > 7 ? 128 : 64;
    if (frame >= FRAMES - 102) color[99] = 0; // let the tunnel run out
  }
}

export const tunnel: Part = {
  name: 'Dot tunnel',
  async load() {
    if (data) return;
    const [rings, sines] = await Promise.all([loadInt16('rings.bin'), loadInt16('sines.bin')]);
    data = { rings, sinit: sines.subarray(0, 4097), cosit: sines.subarray(4097) };
  },
  run(dis, vga) {
    if (!data) throw new Error('tunnel: load() first');
    return run(data, dis, vga);
  },
};
