#!/usr/bin/env node
// Copies the data of the vector balls, mirror ball, sine field and jelly
// picture from the original source tree.
//
// Usage: node tools/extract-second-half.mjs [reference/SecondReality] [public/assets]
//
//   dots/sin1024.bin     1024 int16 (amplitude 256), also used by coman
//   water/scene.bin      BKG.CLX: 320x200 pixels
//   water/text.bin       MIEKKA.SCI without its header: 768 bytes palette (used
//                        for the whole part), then the 400x34 picture that scrolls
//   water/pos1..3.bin    for each of 158x34 picture pixels: uint16 count, then
//                        that many uint16 screen addresses
//   coman/wave1,2.bin    32768 int16 each: two landscapes that are added up
//   jelly/sin1024.bin    1024 int16 (amplitude 255)
//   jelly/picture.up     ICEKNGDM.UP

import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.argv[2] ?? 'reference/SecondReality');
const out = path.resolve(process.argv[3] ?? 'public/assets');
const read = (...p) => fs.readFileSync(path.join(src, ...p));
const write = (name, data) => {
  const file = path.join(out, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
};
const sized = (data, size, name) => {
  if (data.length !== size) throw new Error(`${name}: expected ${size} bytes, got ${data.length}`);
  return data;
};
const sine = (folder) => {
  const values = read(folder, 'SIN1024.INC').toString('latin1').split(/\r?\n/)
    .flatMap((l) => l.match(/^\s*dw\s+(.*)$/i)?.[1].split(',') ?? []).map(Number);
  if (values.length !== 1024 || values.some(Number.isNaN)) throw new Error(`${folder}/SIN1024.INC: ${values.length} values`);
  return new Uint8Array(Int16Array.from(values).buffer);
};

write('dots/sin1024.bin', sine('DOTS'));
write('jelly/sin1024.bin', sine('JPLOGO'));
write('jelly/picture.up', read('JPLOGO', 'ICEKNGDM.UP'));
write('coman/wave1.bin', sized(read('COMAN', 'W1DTA.BIN'), 65536, 'W1DTA.BIN'));
write('coman/wave2.bin', sized(read('COMAN', 'W2DTA.BIN'), 65536, 'W2DTA.BIN'));

write('water/scene.bin', sized(read('WATER', 'BKG.CLX'), 64778, 'BKG.CLX').subarray(778));
write('water/text.bin', read('WATER', 'MIEKKA.SCI').subarray(10, 778 + 400 * 34));
for (const n of [1, 2, 3]) {
  const data = read('WATER', `WAT${n}.DAT`);
  let i = 0;
  for (let e = 0; e < 158 * 34; e++) i += 2 + data.readUInt16LE(i) * 2;
  if (i !== data.length) throw new Error(`WAT${n}.DAT: ${data.length} bytes, but the table ends at ${i}`);
  write(`water/pos${n}.bin`, data);
}
console.log(`wrote ${out}/{dots,water,coman,jelly}`);
