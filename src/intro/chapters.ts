// The chapters of the introduction. Each sets up a VGA of its own, the same
// model that the demo runs on, and lets the reader change what the parts of the
// demo change: the memory, the window, or the palette.

import { Vga } from '../core/vga';
import { AMBER_PX, BLACK_PX, dacPixels, drawMemory, element, Figure, row } from '../explain/figures';
import { loadAsset } from '../parts/assets';
import { Font } from '../parts/font';
import { collage, type Picture } from './art';
import { button, choice, draggable, slider } from './controls';

export interface Scene {
  /** Where the picture comes from, and what it looks like on screen. */
  source: HTMLElement;
  screen: HTMLElement;
  controls: HTMLElement[];
  /** Called for every picture the browser shows, with the time in seconds. */
  frame?(time: number): void;
}

export interface Chapter {
  id: string;
  /** One word, for the list of chapters. */
  name: string;
  title: string;
  text: string;
  /** What to do first. */
  task: string;
  /** Parts of the demo that use it: [name, part id]. */
  seen: [string, string][];
  build(): Promise<Scene>;
}

/** Pixels of 320x200 are this much taller than wide. */
const TALLER = 1.2;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const thousands = (n: number) => n.toLocaleString('en-US');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const [WIDE, TALL] = [640, 400];
let world: Promise<Picture> | null = null;
/** 640x400 pixels, which is four screens and nearly all of video memory. */
const getWorld = () => (world ??= collage([3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 18, 19, 20], 4, 240));

/** A screen of 320x200 in 256 colors with the world in memory, 640 pixels to a row. */
function worldVga(picture: Picture): Vga {
  const vga = new Vga();
  vga.setMode('unchained256');
  vga.rowBytes = WIDE / 4;
  vga.setPalette(0, picture.palette);
  picture.pixels.forEach((c, i) => (vga.planes[i & 3][i >> 2] = c));
  return vga;
}

const pixels = new Uint8Array(320 * 200);
/** Shows what the VGA would. */
function display(fig: Figure, vga: Vga, lut = dacPixels(vga)): void {
  vga.render(pixels);
  for (let i = 0; i < pixels.length; i++) fig.px[i] = lut[pixels[i]];
  fig.flush();
}

const screenFigure = () => new Figure('The screen', 320, 200);
const memoryFigure = (label = 'Video memory') => new Figure(label, WIDE, TALL);

/** An outline on a figure, placed in the figure's own pixels. */
function outline(fig: Figure, width: number, height: number): (x: number, y: number, w: number, h: number) => void {
  const box = element('div', 'window');
  fig.frame.append(box);
  return (x, y, w, h) => {
    box.hidden = h <= 0;
    box.style.cssText = `left: ${(x / width) * 100}%; top: ${(y / height) * 100}%; width: ${(w / width) * 100}%; height: ${(h / height) * 100}%`;
  };
}

const dimmed = (c: number) => 0xff000000 | ((c >>> 2) & 0x3f3f3f);

async function windowScene(): Promise<Scene> {
  const vga = worldVga(await getWorld());
  const memory = memoryFigure();
  const screen = screenFigure();
  const place = outline(memory, WIDE, TALL);
  drawMemory(vga, 0, vga.rowBytes, TALL, memory.px);
  memory.flush();

  let [x, y] = [160, 100];
  let panning = true;
  let touched = calm;
  const readout = element('p', 'readout');
  const update = () => {
    vga.start = y * vga.rowBytes + (x >> 2);
    vga.pan = panning ? (x & 3) * 2 : 0;
    place(panning ? x : x & ~3, y, 320, 200);
    readout.textContent = `Start address ${thousands(vga.start)}, panning ${vga.pan >> 1}`;
    display(screen, vga);
  };
  const moved = () => {
    touched = true;
    [x, y] = [across.value, down.value];
    update();
  };
  const across = slider('Across', 0, 320, x, (v) => `${v} pixels`, moved);
  const down = slider('Down', 0, 200, y, (v) => `${v} lines`, moved);
  let [fx, fy] = [0, 0];
  draggable(memory.frame, (dx, dy, px, py, first) => {
    touched = true;
    if (first) {
      [fx, fy] = [x, y];
      const inside = px * WIDE >= x && px * WIDE < x + 320 && py * TALL >= y && py * TALL < y + 200;
      if (!inside) [fx, fy] = [px * WIDE - 160, py * TALL - 100];
    }
    fx += dx * WIDE;
    fy += dy * TALL;
    x = across.value = clamp(Math.round(fx), 0, 320);
    y = down.value = clamp(Math.round(fy), 0, 200);
    update();
  });
  const pan = choice('Panning', ['On', 'Off'], (i) => {
    panning = i === 0;
    update();
  });
  update();
  return {
    source: memory.el, screen: screen.el, controls: [across.el, down.el, pan, readout],
    // Drifts until the reader takes over.
    frame(time) {
      if (touched) return;
      x = across.value = Math.round(160 + 150 * Math.sin(time / 3));
      y = down.value = Math.round(100 + 90 * Math.sin(time / 4.3));
      update();
    },
  };
}

async function rowsScene(): Promise<Scene> {
  const vga = worldVga(await getWorld());
  const memory = memoryFigure('Video memory. Bright: the bytes that show');
  const screen = screenFigure();
  const all = new Uint32Array(WIDE * TALL);
  drawMemory(vga, 0, WIDE / 4, TALL, all);
  const update = () => {
    vga.rowBytes = length.value;
    for (let i = 0; i < all.length; i++) memory.px[i] = dimmed(all[i]);
    for (let y = 0; y < 200; y++) {
      const from = y * vga.rowBytes * 4;
      memory.px.set(all.subarray(from, from + 320), from);
    }
    memory.flush();
    display(screen, vga);
  };
  const length = slider('Row length', 76, 168, 159, (v) => `${v} bytes (${v * 4} pixels)`, update);
  update();
  return { source: memory.el, screen: screen.el, controls: [length.el] };
}

async function pagesScene(): Promise<Scene> {
  const PAGE = 0x4000;
  const BALL = 230;
  const back = await collage([9, 13, 20, 7], 2, 200);
  const vga = new Vga();
  vga.setMode('unchained256');
  vga.setPalette(0, back.palette);
  for (let i = 0; i < 24; i++) vga.setPalette(BALL + i, [10 + i * 2, 7 + i * 1.7, 2 + i]);
  const figs = [0, 1].map((i) => new Figure(`Page ${i + 1}`, 320, 200));
  const screen = screenFigure();

  const BANDS = 20;
  const R = 46;
  let ball = { x: 160, y: 100 };
  /** One step of drawing a picture: first the background, then the ball. */
  const draw = (page: number, step: number) => {
    const band = (step % BANDS) * (200 / BANDS);
    for (let y = band; y < band + 200 / BANDS; y++) {
      for (let x = 0; x < 320; x++) {
        const at = page * PAGE + y * 80 + (x >> 2);
        const [dx, dy] = [(x - ball.x) / R, ((y - ball.y) * TALLER) / R];
        const inside = 1 - dx * dx - dy * dy;
        if (step < BANDS) vga.planes[x & 3][at] = back.pixels[y * 320 + x];
        else if (inside > 0) {
          const light = Math.max(0, -0.5 * dx - 0.6 * dy + 0.62 * Math.sqrt(inside));
          vga.planes[x & 3][at] = BALL + Math.min(23, Math.floor(light * 24));
        }
      }
    }
  };
  let shown = 0;
  let hidden = false;
  let step = 0;
  let done = 0;
  let clock = 0;
  for (const page of [0, 1]) for (let s = 0; s < BANDS * 2; s++) draw(page, s);
  const update = (target: number) => {
    vga.start = shown * PAGE;
    figs.forEach((f, i) => {
      drawMemory(vga, i * PAGE, 80, 200, f.px);
      f.label = `Page ${i + 1}: ${[i === shown && 'shown', i === target && 'drawn on'].filter(Boolean).join(', ') || 'waiting'}`;
      f.active = i === shown;
      f.flush();
    });
    display(screen, vga);
  };
  const speed = slider('Drawing speed', 4, 160, 40, (v) => (v < 30 ? 'very slow' : v < 100 ? 'slow' : 'less slow'), () => {});
  const where = choice('Draw on', ['The page shown', 'The other page, then switch'], (i) => {
    hidden = i === 1;
    step = 0;
  });
  update(0);
  let before = 0;
  return {
    source: row(...figs), screen: screen.el, controls: [where, speed.el],
    frame(time) {
      const passed = Math.min(0.1, time - before);
      before = time;
      clock += passed * speed.value;
      const target = hidden ? 1 - shown : shown;
      if (clock < 1) return;
      for (; clock >= 1; clock--) {
        if (step === 0) {
          done++;
          ball = { x: Math.round(160 + 100 * Math.sin(done * 0.35)), y: Math.round(100 + 40 * Math.cos(done * 0.5)) };
        }
        draw(target, step++);
        if (step === BANDS * 2) {
          step = 0;
          if (hidden) shown = target;
          clock = 0;
          break;
        }
      }
      update(hidden ? 1 - shown : shown);
    },
  };
}

async function splitScene(): Promise<Scene> {
  const vga = worldVga(await getWorld());
  const memory = memoryFigure();
  const screen = screenFigure();
  const upper = outline(memory, WIDE, TALL);
  const lower = outline(memory, WIDE, TALL);
  drawMemory(vga, 0, vga.rowBytes, TALL, memory.px);
  memory.flush();
  vga.splitStill = true;
  const update = () => {
    const x = side.value;
    const lines = line.value;
    vga.split = lines - 1;
    vga.start = 200 * vga.rowBytes + (x >> 2);
    vga.pan = (x & 3) * 2;
    upper(x, 200, 320, lines);
    lower(0, 0, 320, 200 - lines);
    display(screen, vga);
  };
  const line = slider('Split after', 1, 200, 110, (v) => `line ${v}`, update);
  const side = slider('Slide the top', 0, 320, 160, (v) => `${v} pixels`, update);
  draggable(screen.frame, (_dx, _dy, _x, y) => {
    line.value = clamp(Math.round(y * 200), 1, 200);
    update();
  });
  update();
  return { source: memory.el, screen: screen.el, controls: [line.el, side.el] };
}

async function planesScene(): Promise<Scene> {
  const vga = new Vga();
  vga.setMode('planar16');
  const LIGHTS = [[63, 38, 6], [8, 30, 60], [52, 8, 30], [8, 40, 18]];
  /** Mixes the lights of the planes that are set in a color number. */
  const mixed = (c: number) => [0, 1, 2].map((k) => Math.min(63, LIGHTS.reduce((sum, l, p) => sum + ((c >> p) & 1 ? l[k] : 0), 0)));
  const bits = (c: number) => [0, 1, 2, 3].filter((p) => (c >> p) & 1).length;
  const front = (c: number) => (c ? LIGHTS[31 - Math.clz32(c)] : [0, 0, 0]);
  const PALETTES = [mixed, (c: number) => Array(3).fill(bits(c) * 15), front];
  let palette = PALETTES[0];

  const at = [{ x: 118, y: 86 }, { x: 196, y: 92 }, { x: 160, y: 132 }, { x: 160, y: 70 }];
  const SHAPES: ((x: number, y: number) => boolean)[] = [
    (x, y) => x * x + y * y < 62 * 62,
    (x, y) => Math.abs(x) + Math.abs(y) < 74,
    (x, y) => Math.abs(x) < 110 && Math.abs(y) < 60 && (((x + 200) >> 4) & 1) === 0,
    (x, y) => { const d = x * x + y * y; return d < 66 * 66 && d > 44 * 44; },
  ];
  const plane = (p: number) => {
    for (let a = 0; a < 200 * 40; a++) {
      const [x, y] = [(a % 40) * 8 - at[p].x, (Math.floor(a / 40) - at[p].y) * TALLER];
      let byte = 0;
      for (let b = 0; b < 8; b++) if (SHAPES[p](x + b, y)) byte |= 0x80 >> b;
      vga.planes[p][a] = byte;
    }
  };
  const on = [true, true, true, true];
  let looked = { x: 160, y: 90 };
  const figs = at.map((_, p) => new Figure(`Plane ${p}, worth ${1 << p}`, 320, 200));
  const screen = screenFigure();
  const spot = outline(screen, 320, 200);
  const readout = element('p', 'readout');
  const swatch = element('i', 'pixel');
  const update = () => {
    // A plane that is off counts as 0 in every pixel (color plane enable).
    const mask = on.reduce((m, o, p) => m | (o ? 1 << p : 0), 0);
    for (let c = 0; c < 16; c++) vga.setPalette(c, palette(c & mask));
    display(screen, vga);
    figs.forEach((f, p) => {
      for (let i = 0; i < f.px.length; i++) {
        const lit = vga.planes[p][i >> 3] & (0x80 >> (i & 7));
        f.px[i] = lit ? (on[p] ? 0xffe6e6e6 : 0xff444444) : BLACK_PX;
      }
      f.flush();
    });
    const i = looked.y * 320 + looked.x;
    const values: number[] = [3, 2, 1, 0].map((p) => (on[p] && vga.planes[p][i >> 3] & (0x80 >> (i & 7)) ? 1 : 0));
    const number = values.reduce((n, b) => n * 2 + b, 0);
    readout.textContent = `The marked pixel: planes 3 to 0 hold ${values.join('')}, which is color ${number}`;
    const [r, g, b] = vga.dac.subarray(number * 3, number * 3 + 3);
    swatch.style.background = `rgb(${r * 4} ${g * 4} ${b * 4})`;
    readout.append(swatch);
    spot(looked.x - 5, looked.y - 5, 10, 10);
  };
  figs.forEach((f, p) => {
    draggable(f.frame, (dx, dy) => {
      at[p].x = clamp(at[p].x + dx * 320, 0, 319);
      at[p].y = clamp(at[p].y + dy * 200, 0, 199);
      plane(p);
      update();
    });
    const label = element('label', 'toggle');
    const input = document.createElement('input');
    Object.assign(input, { type: 'checkbox', checked: true });
    input.addEventListener('change', () => {
      on[p] = input.checked;
      update();
    });
    label.append(input, 'On');
    f.el.querySelector('figcaption')!.append(label);
    plane(p);
  });
  const look = (x: number, y: number) => {
    looked = { x: clamp(Math.floor(x * 320), 0, 319), y: clamp(Math.floor(y * 200), 0, 199) };
    update();
  };
  draggable(screen.frame, (_dx, _dy, x, y) => look(x, y));
  const colors = choice('Palette', ['Colored glass', 'Count the layers', 'Highest plane in front'], (i) => {
    palette = PALETTES[i];
    update();
  });
  update();
  const source = row(...figs);
  source.classList.add('grid');
  return { source, screen: screen.el, controls: [colors, readout] };
}

async function paletteScene(): Promise<Scene> {
  const [picture, pixelsOfFont] = await Promise.all([collage([16, 12, 5, 18], 2, 64), loadAsset('credits/font.bin')]);
  const letters = Uint8Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', (c) => c.charCodeAt(0));
  const font = new Font(new Uint8Array(pixelsOfFont), 1500, 32, letters, { x: 1468, width: 8 });
  const image = picture.pixels.slice();
  // Six bits of picture and two of text, as in the opening titles.
  ['IT WAS HERE', 'ALL ALONG'].forEach((s, i) => {
    const text = Uint8Array.from(s, (c) => c.charCodeAt(0));
    const left = 160 - (font.measure(text) >> 1);
    for (let line = 0; line < 32; line++) {
      for (const [x, v] of font.line(text, line)) image[(62 + i * 42 + line) * 320 + left + x] |= Math.ceil(v / 3) << 6;
    }
  });
  const vga = new Vga();
  vga.setMode('unchained256');
  image.forEach((c, i) => (vga.planes[i & 3][i >> 2] = c));

  const CELL = 16;
  const table = new Figure('The palette: 256 entries', 16 * CELL, 16 * CELL, '4 / 3');
  const screen = screenFigure();
  const painted = new Set<number>();
  const update = () => {
    const light = fade.value / 100;
    for (let c = 0; c < 256; c++) {
      const ink = ((c >> 6) / 3) * (reveal.value / 100);
      const rgb = [0, 1, 2].map((k) => (picture.palette[(c & 63) * 3 + k] * (1 - ink) + 63 * ink) * light);
      vga.setPalette(c, painted.has(c) ? [63, 45, 11] : rgb);
    }
    const lut = dacPixels(vga);
    for (let i = 0; i < table.px.length; i++) {
      const [x, y] = [i % (16 * CELL), Math.floor(i / (16 * CELL))];
      const gap = x % CELL === 0 || y % CELL === 0;
      table.px[i] = gap ? 0xff121314 : lut[Math.floor(y / CELL) * 16 + Math.floor(x / CELL)];
    }
    table.flush();
    display(screen, vga, lut);
  };
  let adding = true;
  draggable(table.frame, (_dx, _dy, x, y, first) => {
    const c = clamp(Math.floor(y * 16), 0, 15) * 16 + clamp(Math.floor(x * 16), 0, 15);
    if (first) adding = !painted.has(c);
    if (adding) painted.add(c);
    else painted.delete(c);
    reset.disabled = !painted.size;
    update();
  });
  const fade = slider('Brightness', 0, 100, 100, (v) => `${v}%`, () => update());
  const reveal = slider('Text colors', 0, 100, 0, (v) => (v ? `${v}% white` : 'same as the picture'), () => update());
  const reset = button('Clear the paint', () => {
    painted.clear();
    reset.disabled = true;
    update();
  });
  reset.disabled = true;
  update();
  return { source: table.el, screen: screen.el, controls: [reveal.el, fade.el, reset] };
}

async function beamScene(): Promise<Scene> {
  const picture = await collage([13, 19, 6, 15], 2, 200);
  const vga = new Vga();
  vga.setMode('unchained256');
  picture.pixels.forEach((c, i) => (vga.planes[i & 3][i >> 2] = c));
  vga.setPalette(0, picture.palette);
  vga.render(pixels);
  const image = pixels.slice();
  const day = dacPixels(vga);
  // The same picture in one warm color, by palette alone.
  for (let c = 0; c < 256; c++) {
    const [r, g, b] = picture.palette.subarray(c * 3, c * 3 + 3);
    const v = r * 0.35 + g * 0.5 + b * 0.15;
    vga.setPalette(c, [Math.min(63, v * 1.5), v * 0.9, v * 0.35]);
  }
  const warm = dacPixels(vga);
  /** For every line, colors that go around the rainbow. */
  const bars = Array.from({ length: 200 }, (_, y) => {
    const wave = (k: number) => 0.5 + 0.5 * Math.cos((y / 200 + k / 3) * Math.PI * 2);
    return warm.map((c) => {
      const v = c & 255;
      return 0xff000000 | (Math.round(v * wave(2)) << 16) | (Math.round(v * wave(1)) << 8) | Math.round(v * wave(0));
    });
  });
  const slow = new Figure('One picture in slow motion', 320, 200);
  const screen = screenFigure();
  let every = false;
  const color = (i: number) => {
    const y = Math.floor(i / 320);
    return (every ? bars[y] : y < when.value ? day : warm)[image[i]];
  };
  const update = () => {
    for (let i = 0; i < image.length; i++) screen.px[i] = color(i);
    screen.flush();
    when.el.classList.toggle('off', every);
  };
  const when = slider('Change the colors', 0, 199, 0, (v) => (v ? `at line ${v}` : 'in the pause'), () => update());
  const mode = choice('How often', ['Once', 'On every line'], (i) => {
    every = i === 1;
    update();
  });
  update();
  const PAUSE = 26;
  let at = calm ? 120 : 0;
  let before = 0;
  return {
    source: slow.el, screen: screen.el, controls: [when.el, mode],
    frame(time) {
      if (!calm) at = (at + Math.min(0.1, time - before) * 55) % (200 + PAUSE);
      before = time;
      const beam = Math.floor(at);
      for (let i = 0; i < image.length; i++) {
        const y = Math.floor(i / 320);
        slow.px[i] = y === beam || y === beam - 1 ? AMBER_PX : y < beam ? color(i) : dimmed(color(i));
      }
      slow.label = `One picture in slow motion: ${beam < 200 ? `line ${beam}` : 'the pause'}`;
      slow.flush();
    },
  };
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'window',
    name: 'Window',
    title: 'The screen is a window',
    text: 'A program does not draw on the screen. It changes video memory, and the graphics card turns part of that memory into a picture, 70 times a second. Memory holds more than fits on the screen. Where the window starts is one number, the start address, so moving everything you see costs almost nothing. One address covers four pixels here; panning adds the steps in between.',
    task: 'Drag the amber window. Then turn panning off and slide across slowly.',
    seen: [['Opening titles', 'alku'], ['Jelly picture', 'jelly'], ['Greetings', 'greetings']],
    build: windowScene,
  },
  {
    id: 'rows',
    name: 'Rows',
    title: 'Memory has no rows',
    text: 'Memory is one long line of bytes. A picture appears only because the card is told how far apart its rows are. Get that number wrong and every row starts a little too early or too late, so the picture leans. Get it right and it can be longer than the screen is wide. The rest of each row is out of sight, which leaves room to slide sideways.',
    task: 'One byte more straightens the picture. Then try 80: the left and right half of memory take turns.',
    seen: [['Credits', 'credits'], ['Opening titles', 'alku']],
    build: rowsScene,
  },
  {
    id: 'pages',
    name: 'Pages',
    title: 'Draw where nobody is looking',
    text: 'Drawing takes time, and on the visible part of memory you can watch it happen: the old picture is wiped, and the ball comes back piece by piece. The cure is two pages. One is shown while the next picture is drawn on the other, and then the window jumps across. It is exactly as much work, but you only ever see finished pictures.',
    task: 'Watch the ball flicker, then draw on the other page instead.',
    seen: [['City flight', 'city'], ['Explosion', 'boom']],
    build: pagesScene,
  },
  {
    id: 'split',
    name: 'Split',
    title: 'Two windows on one screen',
    text: 'The card can be told to start over from address 0 when it reaches a certain line. Above that line you see the window, and below it the very beginning of memory. The two parts can then move on their own: the top slides sideways while the bottom stands still.',
    task: 'Drag up and down on the screen, then slide the top.',
    seen: [['Credits', 'credits'], ['Plasma', 'plasma']],
    build: splitScene,
  },
  {
    id: 'planes',
    name: 'Planes',
    title: 'Four sheets on top of each other',
    text: 'Video memory is four planes that share the same addresses. In the 16-color modes, a pixel is one bit from each plane, and the four bits together are its color number. So the planes behave like sheets of glass: one can be redrawn or moved without touching the others. In the 256-color mode of the other chapters, the planes instead hold every fourth pixel each.',
    task: 'Drag a shape in one of the planes. Then change the palette.',
    seen: [['Techno', 'techno'], ['Greetings', 'greetings']],
    build: planesScene,
  },
  {
    id: 'palette',
    name: 'Palette',
    title: 'A pixel is a number, not a color',
    text: 'Memory holds numbers. The palette says what color each number is, and changing one of its 256 entries changes every pixel with that number at once. Fades work this way. So do things that are drawn long before you see them: this picture already has text in it, in entries that have the same colors as the picture.',
    task: 'Raise the text colors. Then drag across the palette to paint entries amber.',
    seen: [['Opening titles', 'alku'], ['Title picture', 'title'], ['Glenz', 'glenz']],
    build: paletteScene,
  },
  {
    id: 'beam',
    name: 'Beam',
    title: 'The picture is drawn from the top down',
    text: 'The monitor draws line by line, then pauses for a moment before the next picture. Change the colors halfway down and the top of the screen has the old ones, the bottom the new. That is why nearly every part waits for the pause before it changes anything: it is what the frame steps in the demo count. The same thing done on purpose was a popular trick, since it gives more colors than the palette holds.',
    task: 'Move the change down from the pause. Then make it on every line.',
    seen: [],
    build: beamScene,
  },
];
