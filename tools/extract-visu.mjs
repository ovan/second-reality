#!/usr/bin/env node
// Packs the files of a 3D scene (MAIN/DATA/U2E.*) for the browser.
//
// Usage: node tools/extract-visu.mjs <scene> <out folder> [reference/SecondReality]
//
//   scene.bin      <scene>.00M: palette and the list of objects
//   objects.bin    <scene>.001, .002...: for each, int32 length and the file
//   animation.bin  <scene>.0AB: the recorded movement of all objects

import fs from 'node:fs';
import path from 'node:path';

const [scene, outArg, srcArg = 'reference/SecondReality'] = process.argv.slice(2);
const src = path.resolve(srcArg, 'MAIN', 'DATA');
const out = path.resolve(outArg);
fs.mkdirSync(out, { recursive: true });
const read = (ext) => fs.readFileSync(path.join(src, `${scene}.${ext}`));

const main = read('00M');
fs.writeFileSync(path.join(out, 'scene.bin'), main);
const list = main.readInt32LE(4);
const count = main.readInt16LE(list);
const ids = new Set();
for (let i = 1; i < count; i++) ids.add(main.readInt16LE(list + i * 2));
const parts = [...ids].sort((a, b) => a - b).flatMap((id) => {
  const data = read(String(id).padStart(3, '0'));
  const length = Buffer.alloc(4);
  length.writeInt32LE(data.length);
  return [length, data];
});
fs.writeFileSync(path.join(out, 'objects.bin'), Buffer.concat(parts));
fs.writeFileSync(path.join(out, 'animation.bin'), read('0AB'));
console.log(`wrote ${out}: ${count - 1} objects from ${ids.size} files`);
