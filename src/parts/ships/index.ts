// Spaceships (PSI), part 2 of Second Reality: ships fly past the viewer toward
// the horizon of the opening titles.
// Ported from reference/SecondReality/VISU/C/U2A.C. It uses the same engine as
// the city flight, with a picture for a background instead of black.

import type { Dis } from '../../core/dis';
import type { Part, PartRun } from '../../core/runner';
import { NO_SPLIT, type Vga } from '../../core/vga';
import { Engine } from '../../visu/engine';
import { Scene, SceneData } from '../../visu/scene';
import { drawScene, type SceneProbe } from '../../visu/show';
import { alku, horizonEnd, ROW } from '../alku';
import { loadAsset } from '../assets';

const PAGE = 0x4000;
const [TOP, BOTTOM] = [25, 174];
/** The background's 64 colors come after those of the ships. */
const FIRST_COLOR = 192;

let data: SceneData | null = null;

function* run(d: SceneData, dis: Dis, vga: Vga): PartRun {
  // @code ships.background
  const { palette, pixels } = horizonEnd();
  const colors = d.palette.slice();
  colors.set(palette, FIRST_COLOR * 3); // ships below 192, horizon above
  const background = [0, 1, 2, 3].map(() => new Uint8Array(200 * 80));
  pixels.forEach((c, i) => {
    background[i & 3][TOP * 80 + (i >> 2)] = c + FIRST_COLOR;
  });
  const clear = (page: number) => vga.planes.forEach((p, i) => p.set(background[i], page * PAGE));
  // @end

  const probe: SceneProbe = {
    palette: colors, report: { drawn: [], hidden: [] }, objects: [], bytes: [0], picture: 0, pictures: 522,
  };
  dis.probe.scene = probe;
  dis.mark('ships.background');
  while (!dis.exit() && !(dis.musorder() > 10 && dis.musrow() > 46)) yield;

  // From here on 200 lines with 80 bytes each, on four pages.
  clear(0);
  vga.setPalette(0, colors);
  Object.assign(vga, { height: 200, rowBytes: 80, start: 0, pan: 0, split: NO_SPLIT });
  const scene = new Scene(d);
  const engine = new Engine();
  engine.setWindow(0, 319, TOP, BOTTOM, 512, 9999999);
  let page = 0;
  while (!dis.exit() && !scene.ended) {
    if (dis.musorder() > 11 && dis.musrow() > 54) break;
    page = (page + 1) & 3;
    if (dis.replaying <= 6) {
      clear(page);
      drawScene(engine, scene, { planes: vga.planes, start: page * PAGE }, probe);
    }
    vga.start = page * PAGE;
    yield;
    scene.step();
    probe.bytes[++probe.picture] = scene.at;
  }
  for (const page of [0, 1, 2, 3]) clear(page);
}

export const ships: Part = {
  name: 'Spaceships',
  async load() {
    await alku.load();
    if (data) return;
    const [scene, objects, animation] = await Promise.all(
      ['scene', 'objects', 'animation'].map((n) => loadAsset(`ships/${n}.bin`)),
    );
    data = new SceneData(scene, objects, animation);
  },
  /** The horizon as the titles leave it. */
  prepare(vga) {
    const { palette, pixels } = horizonEnd();
    vga.setMode('unchained256', 400);
    vga.rowBytes = ROW;
    vga.dac.fill(0);
    vga.setPalette(0, palette);
    for (let y = 0; y < 300; y++) {
      for (let x = 0; x < 320; x++) vga.planes[x & 3][(50 + y) * ROW + (x >> 2)] = pixels[(y >> 1) * 320 + x];
    }
  },
  run(dis, vga) {
    if (!data) throw new Error('ships: load() first');
    return run(data, dis, vga);
  },
};
