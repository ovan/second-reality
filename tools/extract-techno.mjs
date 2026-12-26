#!/usr/bin/env node
// Extracts the data the Techno part needs from the original source tree.
//
// Usage: node tools/extract-techno.mjs [reference/SecondReality] [public/assets/techno]
//
// Outputs:
//   sin1024.json  1024-entry sine table (amplitude 255) from TECHNO/SIN1024.INC
//   circle.bin    24000 bytes: 200 rows x 3 bitplanes x 40 bytes (_circle in _CIRCLE.OBK)
//   circle2.bin   8000 bytes: 200 rows x 1 bitplane x 40 bytes (_circle2 in _CIRCLE2.OBK)
//   troll.up      the picture shown at the end of the part (TECHNO/TROLL.UP, copied as is)
//
// The .OBK files are OMF object files (made from the Deluxe Paint pictures);
// the bitmap is the payload of their LEDATA/LIDATA records.

import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.argv[2] ?? 'reference/SecondReality');
const out = path.resolve(process.argv[3] ?? 'public/assets/techno');
fs.mkdirSync(out, { recursive: true });

function readSin(file) {
  const text = fs.readFileSync(file, 'latin1');
  const values = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*dw\s+(.*)$/i);
    if (m) values.push(...m[1].split(',').map((v) => parseInt(v.trim(), 10)));
  }
  if (values.length !== 1024 || values.some(Number.isNaN)) {
    throw new Error(`${file}: expected 1024 values, got ${values.length}`);
  }
  return values;
}

// Reads the data of an OMF object file: LEDATA (A0/A1) records are placed at
// their offset; LIDATA (A2/A3) repeat blocks are expanded.
function readOmf(file) {
  const buf = fs.readFileSync(file);
  const chunks = [];
  let o = 0;
  while (o < buf.length) {
    const type = buf[o];
    const len = buf.readUInt16LE(o + 1);
    const body = buf.subarray(o + 3, o + 3 + len - 1); // last byte is the checksum
    o += 3 + len;
    if (type === 0x8a || type === 0x8b) break; // MODEND
    if (type < 0xa0 || type > 0xa3) continue;
    const big = type & 1; // 32-bit offsets
    let p = 0;
    if (body[p] & 0x80) p += 2; else p += 1; // segment index
    const offset = big ? body.readUInt32LE(p) : body.readUInt16LE(p);
    p += big ? 4 : 2;
    let data;
    if (type <= 0xa1) {
      data = body.subarray(p);
    } else {
      const parts = [];
      const block = () => {
        const rep = big ? body.readUInt32LE(p) : body.readUInt16LE(p);
        p += big ? 4 : 2;
        const nested = body.readUInt16LE(p);
        p += 2;
        let content;
        if (nested === 0) {
          const n = body[p++];
          content = body.subarray(p, p + n);
          p += n;
        } else {
          const inner = [];
          for (let i = 0; i < nested; i++) inner.push(block());
          content = Buffer.concat(inner);
        }
        return Buffer.concat(Array(rep).fill(content));
      };
      while (p < body.length) parts.push(block());
      data = Buffer.concat(parts);
    }
    chunks.push({ offset, data });
  }
  const size = Math.max(...chunks.map((c) => c.offset + c.data.length));
  const result = Buffer.alloc(size);
  for (const c of chunks) c.data.copy(result, c.offset);
  return result;
}

function expectSize(name, buf, size) {
  if (buf.length < size) throw new Error(`${name}: expected ${size} bytes, got ${buf.length}`);
  return buf.subarray(0, size);
}

const techno = path.join(src, 'TECHNO');
const sin = readSin(path.join(techno, 'SIN1024.INC'));
fs.writeFileSync(path.join(out, 'sin1024.json'), JSON.stringify(sin));

const circle = expectSize('_CIRCLE.OBK', readOmf(path.join(techno, '_CIRCLE.OBK')), 24000);
const circle2 = expectSize('_CIRCLE2.OBK', readOmf(path.join(techno, '_CIRCLE2.OBK')), 8000);
fs.writeFileSync(path.join(out, 'circle.bin'), circle);
fs.writeFileSync(path.join(out, 'circle2.bin'), circle2);

fs.copyFileSync(path.join(techno, 'TROLL.UP'), path.join(out, 'troll.up'));

console.log(`wrote ${out}: sin1024.json, circle.bin (${circle.length}), circle2.bin (${circle2.length}), troll.up`);
