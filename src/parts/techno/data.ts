// Data for the Techno part, produced by tools/extract-techno.mjs from
// reference/SecondReality/TECHNO.

export interface TechnoData {
  /** 1024-entry sine table, amplitude 255 (SIN1024.INC). */
  sin: Int16Array;
  /** Quarter of the ring picture, 3 bitplanes: 200 rows x (3 x 40 bytes). */
  circle: Uint8Array;
  /** Quarter of the second ring picture, 1 bitplane: 200 rows x 40 bytes. */
  circle2: Uint8Array;
  /** The picture at the end of the part (TROLL.UP), decoded. */
  troll: Picture;
}

export interface Picture {
  width: number;
  height: number;
  /** 6-bit rgb palette, 256 entries. */
  palette: Uint8Array;
  /** width x height palette indices. */
  pixels: Uint8Array;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

export async function loadTechnoData(): Promise<TechnoData> {
  const base = `${import.meta.env.BASE_URL}assets/techno/`;
  const [sin, circle, circle2, troll] = await Promise.all([
    fetch(`${base}sin1024.json`).then((r) => r.json() as Promise<number[]>),
    fetchBytes(`${base}circle.bin`),
    fetchBytes(`${base}circle2.bin`),
    fetchBytes(`${base}troll.up`),
  ]);
  return { sin: Int16Array.from(sin), circle, circle2, troll: decodeUp(troll) };
}

/**
 * Decodes Future Crew's ".UP" picture format (written by lbm2p, read by
 * TECHNO/READP.C): a 16-byte header (magic, width, height, colors, data
 * offset in paragraphs), the palette, then one RLE-packed record per row.
 */
export function decodeUp(src: Uint8Array): Picture {
  const view = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const width = view.getInt16(2, true);
  const height = view.getInt16(4, true);
  const colors = view.getInt16(6, true);
  const add = view.getInt16(8, true);
  const palette = new Uint8Array(768);
  palette.set(src.subarray(16, 16 + colors * 3));
  const pixels = new Uint8Array(width * height);
  let p = add * 16;
  // @code endlogo.rows
  for (let y = 0; y < height; y++) {
    const bytes = view.getUint16(p, true);
    p += 2;
    const end = p + bytes;
    let o = y * width;
    while (p < end) {
      const b = src[p++];
      if (b & 0x80) {
        const v = src[p++];
        for (let n = b & 0x7f; n > 0; n--) pixels[o++] = v;
      } else {
        pixels[o++] = b;
      }
    }
  }
  // @end
  return { width, height, palette, pixels };
}

/** How a picture is packed, for the explanation. */
export interface PackedRows {
  /** Bytes that each row takes. */
  sizes: Uint16Array;
  /** 1 for each pixel that is not stored itself, but as part of a run. */
  inRun: Uint8Array;
}

export function packedRows(src: Uint8Array): PackedRows {
  const view = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const width = view.getInt16(2, true);
  const height = view.getInt16(4, true);
  const sizes = new Uint16Array(height);
  const inRun = new Uint8Array(width * height);
  let p = view.getInt16(8, true) * 16;
  for (let y = 0, o = 0; y < height; y++) {
    sizes[y] = view.getUint16(p, true);
    p += 2;
    for (const end = p + sizes[y]; p < end; ) {
      const count = src[p] & 0x80 ? src[p] & 0x7f : 0;
      inRun.fill(1, o, o + count);
      o += count || 1;
      p += count ? 2 : 1;
    }
  }
  return { sizes, inRun };
}
