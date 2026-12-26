#!/usr/bin/env node
// Writes when each row of a song plays, so the music position is a plain
// function of time. That makes the demo repeatable: frame N always sees the
// same order and row, which frame stepping and seeking rely on.
//
// Usage: node tools/music-timeline.mjs <in.s3m> <out.rows.json> [<first order> [<loops>]]
// The first order is added to the order numbers, for a song cut out of another.
// Loops is how often a song that jumps back at its end is played again.
// Output: { "duration": seconds, "rows": [[seconds, order, row], ...] }

import fs from 'node:fs';
import libopenmpt from '../node_modules/chiptune3/libopenmpt.worklet.js';

const [input, output, firstOrder = '0', loops = '0'] = process.argv.slice(2);
const RATE = 48000;
const BLOCK = 48; // 1 ms resolution

const lib = await libopenmpt();
const file = fs.readFileSync(input);
const ptr = lib._malloc(file.length);
lib.HEAPU8.set(file, ptr);
const mod = lib._openmpt_module_create_from_memory(ptr, file.length, 0, 0, 0);
if (!mod) throw new Error(`${input}: libopenmpt could not load it`);
lib._openmpt_module_set_repeat_count(mod, Number(loops));

const buf = lib._malloc(BLOCK * 4);
const rows = [];
let samples = 0;
let last = '';
for (;;) {
  const n = lib._openmpt_module_read_float_mono(mod, RATE, BLOCK, buf);
  if (!n) break;
  const order = lib._openmpt_module_get_current_order(mod);
  const row = lib._openmpt_module_get_current_row(mod);
  const key = `${order}:${row}`;
  if (key !== last) rows.push([Number((samples / RATE).toFixed(3)), order + Number(firstOrder), row]);
  last = key;
  samples += n;
}
fs.writeFileSync(output, JSON.stringify({ duration: Number((samples / RATE).toFixed(3)), rows }));
console.log(`${output}: ${rows.length} rows, ${(samples / RATE).toFixed(1)} s`);
