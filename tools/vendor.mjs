#!/usr/bin/env node
// Copies the chiptune3 player (libopenmpt in an AudioWorklet) into public/vendor.
// The worklet loads its sibling files by relative URL, so it is served as
// static files rather than bundled.
import fs from 'node:fs';
import path from 'node:path';

const from = path.resolve('node_modules/chiptune3');
const to = path.resolve('public/vendor/chiptune3');
fs.mkdirSync(to, { recursive: true });
for (const f of ['chiptune3.js', 'chiptune3.worklet.js', 'libopenmpt.worklet.js', 'LICENSE']) {
  fs.copyFileSync(path.join(from, f), path.join(to, f));
}
console.log('vendor: chiptune3 copied to public/vendor/chiptune3');
