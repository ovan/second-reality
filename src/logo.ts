import { loadAsset } from './parts/assets';
import { Font } from './parts/font';

/** Writes the demo's name in the font of its greetings. */
export async function drawLogo(canvas: HTMLCanvasElement): Promise<void> {
  const [pixels, order] = await Promise.all(['font.bin', 'order.bin'].map((n) => loadAsset(`greetings/${n}`)));
  // The space is narrower than in the greetings, so that the letters can be larger.
  const font = new Font(new Uint8Array(pixels), 1550, 25, new Uint8Array(order), { x: 1530, width: 8 });
  const text = Uint8Array.from('Second Reality', (c) => c.charCodeAt(0));
  canvas.width = font.measure(text) - 2;
  canvas.height = 20;
  // Those pixels are a little taller than wide.
  canvas.style.aspectRatio = `${canvas.width * 0.83} / ${canvas.height}`;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(canvas.width, canvas.height);
  const out = new Uint32Array(image.data.buffer);
  const shades = [0, 0xff474a4d, 0xff919599, 0xffe3e9ec];
  for (let y = 0; y < canvas.height; y++) {
    for (const [x, v] of font.line(text, y)) out[y * canvas.width + x] = shades[v];
  }
  ctx.putImageData(image, 0, 0);
}
