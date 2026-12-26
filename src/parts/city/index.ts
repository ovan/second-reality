// Vector Part II (PSI), part 17 of Second Reality: a flight over a city.
// Ported from reference/SecondReality/VISU/C/U2E.C. The engine it uses is in
// src/visu.
//
// The jelly picture turns white and the white opens to the sides, which leaves
// a wide screen. Then the flight plays from a recording, 35 pictures a second.
// It is drawn on four pages of video memory in turn.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import type { Vga } from '../../core/vga';
import { Engine, locate, seenFrom, type Report, type Target } from '../../visu/engine';
import { Scene, SceneData } from '../../visu/scene';
import { loadAsset } from '../assets';

const PAGE = 0x4000;
const [TOP, BOTTOM] = [25, 174];
/** Color of the sky. */
const BLACK = 255;

/** What the explanation views draw. */
export interface CityProbe {
  palette: Uint8Array;
  report: Report;
  /** The objects of the last picture, the furthest first. */
  objects: { name: string; middle: { x: number; y: number; z: number }; depth: number }[];
  /** Bytes read from the recording up to each picture. */
  bytes: number[];
  picture: number;
  pictures: number;
}

let data: SceneData | null = null;

/** fadeset: white where the jelly picture was, in colors that fade apart. */
function whiteFrame(vga: Vga, start: number): void {
  for (let y = 0; y < 200; y++) {
    const middle = y >= TOP && y <= BOTTOM;
    for (let x = 0; x < 320; x++) {
      const inside = x >= 68 && x < 253;
      if (!middle && x >= 256) continue; // left alone; it is black already
      const color = middle ? (inside ? 253 : 254) : inside ? 252 : 0;
      vga.planes[x & 3][start + y * 80 + (x >> 2)] = color;
    }
  }
}

function* run(d: SceneData, dis: Dis, vga: Vga): PartRun {
  const probe: CityProbe = {
    palette: d.palette, report: { drawn: [], hidden: [] }, objects: [], bytes: [0], picture: 0, pictures: 1801,
  };
  dis.probe.city = probe;
  dis.mark('city.path');

  // Colors 1 to 253 turn white, whatever they are.
  const fpal = vga.dac.slice();
  for (let b = 0; b < 33; b++) {
    for (let a = 3; a < 768 - 6; a++) fpal[a] = Math.min(63, fpal[a] + 2);
    yield;
    vga.setPalette(0, fpal);
  }
  for (let b = 0; b < 16; b++) yield;
  whiteFrame(vga, 0);
  yield;
  vga.height = 200;
  yield;
  for (const page of [1, 2, 3]) whiteFrame(vga, page * PAGE);
  for (let b = 0; b < 16; b++) yield;
  // Above and below turn black, the sides white.
  for (let b = 0; b < 33; b++) {
    for (let a = 3; a < 768 - 9; a++) fpal[a] = Math.max(0, fpal[a] - 2);
    for (let a = 768 - 9; a < 768 - 3; a++) fpal[a] = Math.min(63, fpal[a] + 2);
    yield;
    vga.setPalette(0, fpal);
  }
  const colors = d.palette.slice();
  colors.fill(0, 252 * 3, 253 * 3);
  colors.fill(63, 253 * 3, 255 * 3);
  colors.fill(0, 255 * 3, 256 * 3);
  yield;
  vga.setPalette(0, colors);
  while (!dis.exit() && dis.musorder() <= 18) yield;

  const scene = new Scene(d);
  const engine = new Engine();
  engine.setWindow(0, 319, TOP, BOTTOM, 512, 9999999);
  engine.report = probe.report;
  let page = 0;
  for (let picture = 1; !dis.exit(); picture++) {
    scene.step();
    if (scene.ended) break;
    probe.picture = picture;
    probe.bytes[picture] = scene.at;
    if (picture === 280) dis.mark('city.scene');
    if (picture === 430) dis.mark('city.project');
    if (picture === 640) dis.mark('city.sides');
    if (picture === 1050) dis.mark('city.light');

    page = (page + 1) & 3;
    // Every page is drawn from scratch, so replays only need the last ones, and
    // the end of the flight, which stays on screen while it fades.
    if (dis.replaying <= 10 || picture > probe.pictures - 6) {
      const target: Target = { planes: vga.planes, start: page * PAGE };
      for (const p of vga.planes) p.fill(BLACK, target.start, target.start + 200 * 80);
      probe.report.drawn = [];
      probe.report.hidden = [];
      engine.setView(scene.fov);
      const visible = scene.objects.filter((o) => o.on).map((o) => {
        const seen = seenFrom(scene.camera, o.place);
        const { name, orders } = o.shape;
        const middle = locate(o.shape, orders[0].vertex, seen);
        let depth = middle.z;
        if (name[1] === '_') depth = 1000000000; // the ground, always first
        // For a while the spaceship is always drawn last, in front of it all.
        if (picture > 900 && picture < 1100 && name.startsWith('s01', 1)) depth = 1;
        return { shape: o.shape, name: name.slice(1, -1), seen, middle, depth };
      });
      // @code city.scene
      visible.sort((a, b) => b.depth - a.depth); // the furthest first
      visible.forEach((o, i) => engine.draw(o.shape, o.seen, target, i));
      // @end
      probe.objects = visible;
    }
    vga.start = page * PAGE;
    yield;
    yield;
  }

  // The colors turn white, each one place too far, since the original sends
  // them from color 255 on.
  const last = vga.dac.slice();
  for (let b = 0; b < 16; b++) {
    for (let a = 0; a < 768; a++) last[a] = Math.min(63, last[a] + 4);
    yield;
    for (let i = 0; i < 256; i++) vga.setPalette((255 + i) & 255, last.subarray(i * 3, i * 3 + 3));
  }
}

export const city: Part = {
  name: 'City flight',
  music: { song: 'ending', order: 18 },
  async load() {
    if (data) return;
    const [scene, objects, animation] = await Promise.all(
      ['scene', 'objects', 'animation'].map((n) => loadAsset(`city/${n}.bin`)),
    );
    data = new SceneData(scene, objects, animation);
  },
  prepare(vga) {
    vga.setMode('unchained256', 400);
    vga.dac.fill(0);
  },
  run(dis, vga) {
    if (!data) throw new Error('city: load() first');
    return run(data, dis, vga);
  },
};
