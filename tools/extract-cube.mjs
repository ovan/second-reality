#!/usr/bin/env node
// Converts the plasma cube's tables from the original source tree.
//
// Usage: node tools/extract-cube.mjs [reference/SecondReality] [public/assets/cube]
//
//   sinit.bin   1280 int16: 1024 steps of sine (+-32766), then a quarter more
//               so that sinit + 256 is the cosine
//   spline.bin  1024 int16: weights of four neighboring control points, 256 each
//   path.bin    control points of 8 int16: x, y, distance, three rotation
//               angles and two angles for the light

import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.argv[2] ?? 'reference/SecondReality', 'PLZPART');
const out = path.resolve(process.argv[3] ?? 'public/assets/cube');
fs.mkdirSync(out, { recursive: true });

const lines = (file) => fs.readFileSync(path.join(src, file), 'latin1').split(/\r?\n/).map((l) => l.replace(/;.*/, ''));
const operands = (line, directive) => line.match(new RegExp(`^\\s*${directive}\\s+(.*)$`, 'i'))?.[1].split(',') ?? [];
const save = (name, values) => fs.writeFileSync(path.join(out, name), new Uint8Array(Int16Array.from(values).buffer));

const bytes = lines('SINIT.INC').flatMap((l) => operands(l, 'db')).map(Number);
const sine = Array.from({ length: 1280 }, (_, i) => bytes[i * 2] | (bytes[i * 2 + 1] << 8));
save('sinit.bin', sine);

const spline = lines('SPLINE.INC').flatMap((l) => operands(l, 'dw')).map(Number);
if (spline.length !== 1024 || spline.some(Number.isNaN)) throw new Error(`SPLINE.INC: ${spline.length} values`);
save('spline.bin', spline);

const points = [];
let repeat = 1;
for (const line of lines('RATA.INC')) {
  const rept = line.match(/^\s*REPT\s+(\d+)/i);
  if (rept) repeat = Number(rept[1]);
  const point = operands(line, 'dw').map((term) => term.replace('kkk', '100').split('*').reduce((a, b) => a * Number(b), 1));
  if (!point.length) continue;
  if (point.length !== 8 || point.some(Number.isNaN)) throw new Error(`RATA.INC: cannot read "${line.trim()}"`);
  for (let i = 0; i < repeat; i++) points.push(...point);
  repeat = 1;
}
save('path.bin', points);
console.log(`wrote ${out}: sinit, spline, path (${points.length / 8} points)`);
