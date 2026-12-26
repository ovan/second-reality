#!/usr/bin/env node
// Copies the lens and rotozoomer data from the original source tree.
//
// Usage: node tools/extract-lens.mjs [reference/SecondReality] [public/assets/lens]
//
//   picture.bin  LENS.EXB without its header: 768 bytes palette, 320x200 pixels
//   lens0.bin    LENS.EX0: int16 width, int16 height, 3 tint colors
//   lens1..4.bin LENS.EX1..4: the lens as address tables (see CALC.C)
//   path.bin     LENS.EXP: the lens positions and the rotozoomer's movement

import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.argv[2] ?? 'reference/SecondReality', 'LENS');
const out = path.resolve(process.argv[3] ?? 'public/assets/lens');
fs.mkdirSync(out, { recursive: true });

for (const [from, to, size, start, end] of [
  ['LENS.EXB', 'picture.bin', 64784, 16],
  ['LENS.EX0', 'lens0.bin', 215, 0, 13],
  ['LENS.EX1', 'lens1.bin', 19588],
  ['LENS.EX2', 'lens2.bin', 6860],
  ['LENS.EX3', 'lens3.bin', 1538],
  ['LENS.EX4', 'lens4.bin', 6252],
  ['LENS.EXP', 'path.bin', 18864],
]) {
  const data = fs.readFileSync(path.join(src, from));
  if (data.length !== size) throw new Error(`${from}: expected ${size} bytes, got ${data.length}`);
  fs.writeFileSync(path.join(out, to), data.subarray(start ?? 0, end));
}
console.log(`wrote ${out}: picture.bin, lens0..4.bin, path.bin`);
