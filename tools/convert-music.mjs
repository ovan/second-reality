#!/usr/bin/env node
// Converts the Second Reality music files (MUSIC0.S3M, MUSIC1.S3M) into
// standard, playable S3M files, and optionally writes a JSON sync table.
//
// Usage: node tools/convert-music.mjs <in.s3m> <out.s3m> [<out-sync.json>] [<first order>]
//
// MUSIC0.S3M holds several pieces in one order list, and the demo starts it in
// the middle for the ending. Given a first order, the output only has the
// orders from there to the next end mark, so that it is a normal song. Jumps to
// an order (command B, which the ending loops with) are moved along. The sync
// table keeps the original order numbers and says where it starts.
//
// Format notes (found by disassembling the STMIK.300 player, row decoder at
// code offset 0x4555 of its OMF code segment):
//
// Everything in the files is standard S3M except the packed pattern data,
// which is obfuscated with a position-dependent XOR. For a pattern block at
// paragraph pointer P (block starts at file offset P*16, with the usual
// little-endian length word at block offset 0, length including itself),
// every data byte at block offset i (i >= 2) is stored as
//
//   stored = plain XOR (((i * 4) XOR i) & 0xFF)
//
// The plain bytes are standard ST3 packed rows (what/note/ins/vol/cmd/info,
// 0x00 ends a row). Decoding does not change any lengths, so patterns are
// rewritten in place and the parapointers stay valid.
//
// Sync: the player's Z command (cmd 26) stores its info byte in _np_zinfo.
// _np_zplus is derived from 0xFE ("+++") markers in the order list when the
// player advances to a new order: bit 1 is set if the order just entered was
// preceded by a marker, bit 0 if the next order entry is a marker.

import fs from 'node:fs';
import path from 'node:path';

const ROWS = 64;

function xorKey(i) {
  return ((i * 4) ^ i) & 0xff;
}

function fail(msg) {
  console.error(`convert-music: ${msg}`);
  process.exit(1);
}

// Walks one packed pattern (already decoded) and returns its events.
// Throws if it does not contain exactly 64 rows ending at the block length.
function parsePattern(buf, start, len, patIndex) {
  const events = [];
  let i = 2;
  let row = 0;
  const need = (n) => {
    if (i + n > len) throw new Error(`pattern ${patIndex}: data overruns block length ${len}`);
  };
  while (row < ROWS) {
    need(1);
    const what = buf[start + i++];
    if (what === 0) {
      row++;
      continue;
    }
    const ev = { row, channel: what & 31 };
    if (what & 0x20) {
      need(2);
      ev.note = buf[start + i];
      ev.ins = buf[start + i + 1];
      i += 2;
    }
    if (what & 0x40) {
      need(1);
      ev.vol = buf[start + i++];
    }
    if (what & 0x80) {
      need(2);
      ev.cmd = buf[start + i];
      ev.info = buf[start + i + 1];
      ev.infoAt = start + i + 1;
      i += 2;
    }
    events.push(ev);
  }
  if (i !== len) throw new Error(`pattern ${patIndex}: 64 rows end at ${i}, block length is ${len}`);
  return events;
}

// _np_zplus value the STMIK player (order advance at offset 0x442d) computes
// when it reaches each pattern entry of the order list by normal playback:
// bit 1 if the previous entry is a 0xFE marker (skipped on the way), bit 0 if
// the next entry is a 0xFE marker. Markers and 0xFF entries are not listed.
function orderZplus(orders) {
  const list = [];
  orders.forEach((pattern, order) => {
    if (pattern >= 0xfe) return;
    let zplus = 0;
    if (order > 0 && orders[order - 1] === 0xfe) zplus |= 2;
    if (orders[order + 1] === 0xfe) zplus |= 1;
    list.push({ order, pattern, zplus });
  });
  return list;
}

function main() {
  const [inPath, outPath, syncPath, firstArg] = process.argv.slice(2);
  const firstOrder = Number(firstArg ?? 0);
  if (!inPath || !outPath) {
    fail('usage: node tools/convert-music.mjs <in.s3m> <out.s3m> [<out-sync.json>]');
  }
  const src = fs.readFileSync(inPath);
  if (src.length < 0x60 || src.toString('latin1', 0x2c, 0x30) !== 'SCRM') {
    fail(`${inPath} is not an S3M file`);
  }
  const buf = Buffer.from(src);
  const title = buf.toString('latin1', 0, 28).replace(/\0.*$/s, '');
  const ordNum = buf.readUInt16LE(0x20);
  const insNum = buf.readUInt16LE(0x22);
  const patNum = buf.readUInt16LE(0x24);
  const orders = [...buf.subarray(0x60, 0x60 + ordNum)];
  const patPtrBase = 0x60 + ordNum + insNum * 2;

  const patterns = [];
  for (let p = 0; p < patNum; p++) {
    const para = buf.readUInt16LE(patPtrBase + p * 2);
    if (para === 0) {
      patterns.push(null);
      continue;
    }
    const start = para * 16;
    if (start + 2 > buf.length) fail(`pattern ${p}: pointer outside file`);
    const len = buf.readUInt16LE(start);
    if (start + len > buf.length) fail(`pattern ${p}: block outside file`);
    for (let i = 2; i < len; i++) buf[start + i] ^= xorKey(i);
    try {
      patterns.push(parsePattern(buf, start, len, p));
    } catch (e) {
      fail(`${e.message} (input is not in the expected obfuscated format?)`);
    }
  }

  if (firstOrder) {
    const end = orders.indexOf(0xff, firstOrder);
    const piece = orders.slice(firstOrder, end < 0 ? ordNum : end);
    for (let i = 0; i < ordNum; i++) buf[0x60 + i] = piece[i] ?? 0xff;
    for (const p of new Set(piece)) {
      for (const ev of patterns[p] ?? []) if (ev.cmd === 2) buf[ev.infoAt] -= firstOrder;
    }
  }

  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, buf);

  const zCommands = [];
  patterns.forEach((events, pattern) => {
    if (!events) return;
    for (const ev of events) {
      if (ev.cmd === 26) zCommands.push({ pattern, row: ev.row, channel: ev.channel, param: ev.info });
    }
  });

  console.log(`${path.basename(inPath)}: "${title}", ${ordNum} orders, ${insNum} instruments, ${patNum} patterns decoded, ${zCommands.length} Z commands`);

  if (syncPath) {
    const sync = {
      source: path.basename(inPath),
      title,
      initialSpeed: buf[0x31],
      initialTempo: buf[0x32],
      firstOrder,
      orders,
      plusMarkerOrderIndices: orders.flatMap((o, i) => (o === 0xfe ? [i] : [])),
      orderZplus: orderZplus(orders),
      zCommands,
      notes: [
        'orders: raw order list; 254 (0xFE) is a "+++" marker, 255 (0xFF) ends the song.',
        'orderZplus: for each pattern entry of the order list, the _np_zplus value the STMIK player computes when playback reaches it sequentially (bit 1: previous entry is a 0xFE marker, bit 0: next entry is a 0xFE marker).',
        'zCommands: every Z (command 26) event; the player copies its param into _np_zinfo.',
        'DIS muscode/musplus: musplus = -32 if zplus==0; row-64 (min -32) if zplus==1; row if row<32 else -32 if zplus==2; if zplus==3 it acts like 1 when row>32, else like 2.',
      ],
    };
    fs.mkdirSync(path.dirname(path.resolve(syncPath)), { recursive: true });
    fs.writeFileSync(syncPath, JSON.stringify(sync, null, 1) + '\n');
  }
}

main();
