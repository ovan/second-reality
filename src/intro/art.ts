// Small views of the demo's parts, taken from its credits: the pictures that the
// introduction plays with, and those in the chapter list.

import { loadAsset } from '../parts/assets';

const [W, H] = [160, 100];

export interface Picture {
  width: number;
  height: number;
  pixels: Uint8Array;
  /** 6-bit rgb. Entry 0 is black. */
  palette: Uint8Array;
}

/** Draws one credits picture in its own colors. */
export async function drawPicture(canvas: HTMLCanvasElement, number: number): Promise<void> {
  const file = new Uint8Array(await loadAsset('credits/pictures.bin'));
  const palette = file.subarray(number * 16768, number * 16768 + 768);
  canvas.width = W;
  canvas.height = H;
  const image = new ImageData(W, H);
  file.subarray(number * 16768 + 768, (number + 1) * 16768).forEach((c, p) => {
    for (let k = 0; k < 3; k++) image.data[p * 4 + k] = palette[c * 3 + k] * 4.05;
    image.data[p * 4 + 3] = 255;
  });
  canvas.getContext('2d')!.putImageData(image, 0, 0);
}

/** Puts credits pictures side by side, with one palette of `colors` for all. */
export async function collage(numbers: number[], across: number, colors: number): Promise<Picture> {
  const file = new Uint8Array(await loadAsset('credits/pictures.bin'));
  const width = across * W;
  const height = (numbers.length / across) * H;
  const rgb = new Uint32Array(width * height);
  numbers.forEach((n, i) => {
    const palette = file.subarray(n * 16768, n * 16768 + 768);
    const pixels = file.subarray(n * 16768 + 768, (n + 1) * 16768);
    const at = Math.floor(i / across) * H * width + (i % across) * W;
    pixels.forEach((c, p) => {
      const [r, g, b] = palette.subarray(c * 3, c * 3 + 3);
      rgb[at + Math.floor(p / W) * width + (p % W)] = (r << 16) | (g << 8) | b;
    });
  });
  const { palette, indexOf } = commonPalette(rgb, colors);
  return { width, height, palette, pixels: Uint8Array.from(rgb, (c) => indexOf.get(c)!) };
}

/** Median cut: splits the colors in use into groups that are alike. */
function commonPalette(rgb: Uint32Array, colors: number): { palette: Uint8Array; indexOf: Map<number, number> } {
  const uses = new Map<number, number>();
  for (const c of rgb) uses.set(c, (uses.get(c) ?? 0) + 1);
  const shift = [16, 8, 0];
  const range = (group: number[]) => {
    const spans = shift.map((s) => {
      const values = group.map((c) => (c >> s) & 255);
      return Math.max(...values) - Math.min(...values);
    });
    const widest = Math.max(...spans);
    return { widest, channel: shift[spans.indexOf(widest)], weight: widest * Math.sqrt(group.reduce((n, c) => n + uses.get(c)!, 0)) };
  };
  const make = (group: number[]) => ({ group, ...range(group) });
  const groups = [make([...uses.keys()].filter((c) => c !== 0))];
  while (groups.length < colors - 1) {
    groups.sort((a, b) => a.weight - b.weight);
    const { group, channel, widest } = groups.pop()!;
    if (!widest) break;
    group.sort((a, b) => ((a >> channel) & 255) - ((b >> channel) & 255));
    // Never cut between two equal values, or the halves could not differ.
    const middle = (group[group.length >> 1] >> channel) & 255;
    let cut = group.findIndex((c) => ((c >> channel) & 255) >= middle);
    if (cut === 0) cut = group.findIndex((c) => ((c >> channel) & 255) > middle);
    groups.push(make(group.slice(0, cut)), make(group.slice(cut)));
  }
  const palette = new Uint8Array(768);
  const indexOf = new Map([[0, 0]]);
  groups.forEach(({ group }, i) => {
    const total = group.reduce((n, c) => n + uses.get(c)!, 0);
    shift.forEach((s, k) => {
      palette[(i + 1) * 3 + k] = Math.round(group.reduce((sum, c) => sum + ((c >> s) & 255) * uses.get(c)!, 0) / total);
    });
    for (const c of group) indexOf.set(c, i + 1);
  });
  return { palette, indexOf };
}
