#!/usr/bin/env node
// Copies the dot tunnel's precomputed tables from the original source tree.
//
// Usage: node tools/extract-tunnel.mjs [reference/SecondReality] [public/assets/tunnel]
//
//   rings.bin  TUNNEL.DAT: 138 circles x 64 points x (int16 x, int16 y)
//   sines.bin  SINIT.DAT: 4097 int16 sine values, then 2049 int16 cosine values

import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.argv[2] ?? 'reference/SecondReality', 'TUNNELI');
const out = path.resolve(process.argv[3] ?? 'public/assets/tunnel');
fs.mkdirSync(out, { recursive: true });

for (const [from, to, size] of [
  ['TUNNEL.DAT', 'rings.bin', 138 * 64 * 4],
  ['SINIT.DAT', 'sines.bin', (4097 + 2049) * 2],
]) {
  const data = fs.readFileSync(path.join(src, from));
  if (data.length !== size) throw new Error(`${from}: expected ${size} bytes, got ${data.length}`);
  fs.writeFileSync(path.join(out, to), data);
}
console.log(`wrote ${out}: rings.bin, sines.bin`);
