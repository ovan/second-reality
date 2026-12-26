#!/usr/bin/env node
// Copies the data of the title picture and Glenz from the original source tree.
//
// Usage: node tools/extract-glenz.mjs [reference/SecondReality] [public/assets]
//
//   title/picture.up  BEG/SRTITLE.UP
//   glenz/floor.bin   from FC.UH: 16 palette colors, then the checkered floor,
//                     100 lines of 320 pixels, and 16 lines of its front side
//   glenz/sine.bin    MATHSIN.INC: 3600 int16 (a tenth of a degree each) and
//                     900 more, so that the cosine is sine + 900

import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.argv[2] ?? 'reference/SecondReality');
const out = path.resolve(process.argv[3] ?? 'public/assets');
const write = (name, data) => {
  const file = path.join(out, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
};

write('title/picture.up', fs.readFileSync(path.join(src, 'BEG', 'SRTITLE.UP')));
const fc = fs.readFileSync(path.join(src, 'GLENZ', 'FC.UH'));
write('glenz/floor.bin', Buffer.concat([fc.subarray(16, 16 + 48), fc.subarray(784, 784 + 116 * 320)]));
const sine = fs.readFileSync(path.join(src, 'GLENZ', 'MATHSIN.INC'), 'latin1').split(/\r?\n/)
  .flatMap((l) => l.match(/^\s*dw\s+(.*)$/i)?.[1].match(/-?\d+/g) ?? []).map(Number);
if (sine.length !== 4500) throw new Error(`MATHSIN.INC: ${sine.length} values`);
write('glenz/sine.bin', new Uint8Array(Int16Array.from(sine).buffer));
console.log(`wrote ${out}/{title,glenz}`);
