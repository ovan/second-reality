#!/usr/bin/env node
// Extracts the data of the end logo, the credits and the greetings scroller.
//
// Usage: node tools/extract-ending.mjs [reference/SecondReality] [public/assets]
//
// The credits and the scroller come from the programs that were released
// (MAIN/DATA/*.EXE), not from the source folders: the credits were corrected
// after the published source, and the scroller's final font is nowhere else.
//
//   endlogo/picture.up     PIC.UH, the 320x400 picture
//   credits/pictures.bin   21 times a 768 byte palette and 160x100 pixels
//   credits/font.bin       1500x32 pixels, all letters in a row
//   credits/texts.json     the lines of text for each picture
//   greetings/font.bin     1550x25 pixels
//   greetings/order.bin    which character each letter in the font is
//   greetings/text.bin     ENDSCROL.TXT without carriage returns
//   greetings/programs.json  [file, KB] for each program, in playing order

import fs from 'node:fs';
import path from 'node:path';
import { unpackExe, unpackLzexe } from './pklite.mjs';

const src = path.resolve(process.argv[2] ?? 'reference/SecondReality');
const out = path.resolve(process.argv[3] ?? 'public/assets');
const read = (...p) => fs.readFileSync(path.join(src, ...p));
const write = (name, data) => {
  const file = path.join(out, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
};
const check = (ok, what) => {
  if (!ok) throw new Error(`extract-ending: ${what}`);
};
const release = (name) => unpackExe(read('MAIN', 'DATA', name));

// The same picture as in ENDLOGO.EXE, but for one stray byte at its very end.
write('endlogo/picture.up', read('END', 'PIC.UH'));

{
  const exe = release('CRED.EXE');
  const pictures = [];
  const magic = Buffer.from([0xfc, 0xfc, 160, 0, 100, 0]);
  for (let at = exe.indexOf(magic); at >= 0; at = exe.indexOf(magic, at + 1)) pictures.push(exe.subarray(at + 16, at + 16 + 768 + 16000));
  check(pictures.length === 21, `${pictures.length} pictures in CRED.EXE`);

  // Here the font is the same as in the source, which finds it.
  const font = Buffer.from(
    read('CREDITS', 'FONA.INC').toString('latin1').split(/\r?\n/)
      .flatMap((l) => l.match(/^\s*db\s+(.*)$/i)?.[1].split(',') ?? []).map(Number),
  );
  check(exe.includes(font), 'the font of CREDITS is not in CRED.EXE');

  // Each screen is a list of strings that ends with an empty one. An empty
  // string at the start is a line left blank.
  let at = exe.indexOf('GRAPHICS - MARVEL\0');
  check(at > 0, 'no texts in CRED.EXE');
  const string = () => {
    const end = exe.indexOf(0, at);
    const s = exe.toString('latin1', at, end);
    at = end + 1;
    return s;
  };
  const texts = pictures.map(() => {
    const lines = [string()];
    for (let s = string(); s; s = string()) lines.push(s);
    return lines;
  });
  write('credits/pictures.bin', Buffer.concat(pictures));
  write('credits/font.bin', font.subarray(0, 1500 * 32));
  write('credits/texts.json', JSON.stringify(texts));
}

{
  const exe = unpackLzexe(release('ENDSCRL.EXE'));
  // The font follows the 64000 bytes for the text, which open with tests.
  const text = exe.indexOf('Testing Testing\0PIXEL SUCKS\0');
  check(text > 0, 'no text buffer in ENDSCRL.EXE');
  const font = exe.subarray(text + 64000, text + 64000 + 1550 * 25);
  check(font.length === 1550 * 25 && font.every((v) => v < 4) && font.some((v) => v === 3), 'the font of ENDSCRL.EXE');
  const order = exe.indexOf('ABCDEFGHIJKLMNOPQRSTUVWXabc');
  check(order > 0, 'no list of letters in ENDSCRL.EXE');
  write('greetings/font.bin', font);
  write('greetings/order.bin', exe.subarray(order, exe.indexOf(0, order)));
  write('greetings/text.bin', read('MAIN', 'DATA', 'ENDSCROL.TXT').filter((c) => c !== 13));
}

const programs = [
  'ALKU', 'U2A', 'PAM', 'BEGLOGO', 'GLENZ', 'TUNNELI', 'TECHNO', 'PANICEND', 'MNTSCRL', 'LNS&ZOOM', 'PLZPART',
  'MINVBALL', 'RAYSCRL', '3DSINFLD', 'JPLOGO', 'U2E', 'ENDLOGO', 'CRED', 'ENDSCRL',
].map((name) => [`${name}.EXE`, Math.round(read('MAIN', 'DATA', `${name}.EXE`).length / 1024)]);
write('greetings/programs.json', JSON.stringify(programs));
console.log(`wrote ${out}/{endlogo,credits,greetings}`);
