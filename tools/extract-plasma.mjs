#!/usr/bin/env node
// Converts the plasma's wave tables from the original source tree.
//
// Usage: node tools/extract-plasma.mjs [reference/SecondReality] [public/assets/plasma]
//
//   psini.bin    16384 bytes: the color wave
//   lsini4.bin   8192 int16: a wave of offsets into psini
//   lsini16.bin  8192 int16: the same, twice as strong
//   ptau.bin     129 bytes: one smooth hump, 0..63, for building palettes

import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.argv[2] ?? 'reference/SecondReality', 'PLZPART');
const out = path.resolve(process.argv[3] ?? 'public/assets/plasma');
fs.mkdirSync(out, { recursive: true });

for (const [from, to, count, Type] of [
  ['PSINI.INC', 'psini.bin', 16384, Uint8Array],
  ['LSINI4.INC', 'lsini4.bin', 8192, Int16Array],
  ['LSINI16.INC', 'lsini16.bin', 8192, Int16Array],
  ['PTAU.PRE', 'ptau.bin', 129, Uint8Array],
]) {
  const values = fs.readFileSync(path.join(src, from), 'latin1').match(/\d+/g).map(Number);
  if (values.length !== count) throw new Error(`${from}: expected ${count} values, got ${values.length}`);
  fs.writeFileSync(path.join(out, to), new Uint8Array(Type.from(values).buffer));
}
console.log(`wrote ${out}: psini, lsini4, lsini16, ptau`);
