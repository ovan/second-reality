#!/usr/bin/env node
// Copies the data of the opening titles and the explosion from the original
// source tree. The spaceships' scene comes from extract-visu.mjs.
//
// Usage: node tools/extract-intro.mjs [reference/SecondReality] [public/assets]
//
//   alku/horizon.bin    HOI.IN0 and HOI.IN1: 768 bytes palette, then 640x200
//                       pixels. (HOI.U is almost the same, but the three text
//                       colors were only put into the include files.)
//   alku/font.bin       FONA.UH: 1500x30 pixels, all letters in one row
//   boom/animation.bin  OUT.ANI: changes from picture to picture (see ANIM.C)
//   boom/palette.bin    PAL.PAL

import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.argv[2] ?? 'reference/SecondReality');
const out = path.resolve(process.argv[3] ?? 'public/assets');
const write = (to, data) => {
  const file = path.join(out, to);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
};

const horizon = ['HOI.IN0', 'HOI.IN1'].flatMap((name) =>
  fs.readFileSync(path.join(src, 'ALKU', name), 'latin1').split(/\r?\n/)
    .flatMap((l) => l.match(/^\s*db\s+(.*)$/i)?.[1].match(/\d+/g) ?? [])).map(Number);
const HORIZON = 784 + 640 * 200;
if (horizon.length < HORIZON) throw new Error(`HOI.IN0/1: only ${horizon.length} bytes`);
write('alku/horizon.bin', Buffer.from(horizon.slice(16, HORIZON)));

for (const [from, to, size, start] of [
  ['ALKU/FONA.UH', 'alku/font.bin', 45784, 784],
  ['PAM/OUT.ANI', 'boom/animation.bin', 324625, 0],
  ['PAM/PAL.PAL', 'boom/palette.bin', 768, 0],
]) {
  const data = fs.readFileSync(path.join(src, from));
  if (data.length !== size) throw new Error(`${from}: expected ${size} bytes, got ${data.length}`);
  write(to, data.subarray(start));
}
console.log(`wrote ${out}/{alku,boom}`);
