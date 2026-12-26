#!/usr/bin/env node
// Copies the mountain scroller's data from the original source tree.
//
// Usage: node tools/extract-forest.mjs [reference/SecondReality] [public/assets/forest]
//
//   hill.bin   HILLBACK.CLX without its header: 768 bytes palette, 320x200 pixels
//   text.bin   O2.SCI without header and palette: the 640x31 scroll text
//   pos1..3.bin  for each of the 237x31 text pixels: uint16 count, then that
//              many uint16 screen addresses

import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.argv[2] ?? 'reference/SecondReality', 'FOREST');
const out = path.resolve(process.argv[3] ?? 'public/assets/forest');
fs.mkdirSync(out, { recursive: true });

const read = (name) => fs.readFileSync(path.join(src, name));
const write = (name, data) => fs.writeFileSync(path.join(out, name), data);

const hill = read('HILLBACK.CLX');
if (hill.length !== 778 + 64000) throw new Error(`HILLBACK.CLX: unexpected size ${hill.length}`);
write('hill.bin', hill.subarray(10));
write('text.bin', read('O2.SCI').subarray(778, 778 + 640 * 31));
for (const n of [1, 2, 3]) {
  const data = read(`POS${n}.DAT`);
  let i = 0;
  for (let e = 0; e < 237 * 31; e++) i += 2 + data.readUInt16LE(i) * 2;
  if (i !== data.length) throw new Error(`POS${n}.DAT: ${data.length} bytes, but the table ends at ${i}`);
  write(`pos${n}.bin`, data);
}
console.log(`wrote ${out}: hill.bin, text.bin, pos1..3.bin`);
