// Plays the whole timeline without a browser and checks that
//  - every explained section starts at the music position in cues.json
//  - any frame reached by seeking is identical to the same frame in playback
//  - section jumps land on section starts
//
// Usage: node tests/replay.mjs [--update]   (--update rewrites cues.json)

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createServer } from 'vite';

const root = new URL('..', import.meta.url);
const cuesFile = new URL('cues.json', import.meta.url);
globalThis.fetch = async (url) => new Response(fs.readFileSync(new URL(`public${url}`, root)));

const vite = await createServer({
  root: root.pathname,
  server: { middlewareMode: true, ws: false, watch: null },
  appType: 'custom',
  logLevel: 'error',
});
try {
  const load = (file) => vite.ssrLoadModule(file);
  const { Dis } = await load('/src/core/dis.ts');
  const { Vga } = await load('/src/core/vga.ts');
  const { Runner } = await load('/src/core/runner.ts');
  const { Music } = await load('/src/core/music.ts');
  const { TIMELINE, SONGS } = await load('/src/timeline.ts');
  const { NOTES } = await load('/src/explain/notes.ts');
  const { originalCode, ourCode } = await load('/src/explain/code.ts');

  const music = new Music({ currentTime: 0 }, { onProgress() {}, onError() {} });
  for (const song of SONGS) await music.load(song);
  const parts = TIMELINE.map((e) => e.part);
  await Promise.all(parts.map((p) => p.load()));
  const vga = new Vga();
  const dis = new Dis(music);
  const runner = new Runner(music, dis, vga);
  const state = () => {
    const h = createHash('sha256');
    for (const m of [...vga.planes, vga.linear, vga.dac]) h.update(m);
    const { mode, width, height, rowLines, rowBytes, start, pan, split } = vga;
    const rest = [runner.time, mode, width, height, rowLines, rowBytes, start, pan, split, music.order, music.row, dis.getmframe(), dis.phase, runner.part?.name];
    return h.update(JSON.stringify(rest)).digest('hex');
  };

  music.select(TIMELINE[0].song);

  // Normal playback, one frame at a time.
  const t0 = music.timeOf(TIMELINE[0].order, TIMELINE[0].row);
  runner.start(parts, t0);
  const states = [state()];
  const cues = {};
  const starts = [];
  const times = {};
  let phase = '';
  let song = TIMELINE[0].song + ' ';
  let slowest = 0;
  while (true) {
    const before = performance.now();
    runner.update(runner.time + 1.5 / 70);
    slowest = Math.max(slowest, performance.now() - before);
    if (!runner.part) break;
    states.push(state());
    if (dis.phase !== phase) {
      phase = dis.phase;
      starts.push(runner.frame);
      times[phase] = runner.time;
      if (runner.part.music) song = `${runner.part.music.song} `;
      cues[phase] = `${song}${music.order}:${music.row}`;
    }
  }
  cues.end = `${song}${music.order}:${music.row}`;
  console.log(`${states.length} frames, ${(states.length / 70).toFixed(0)} s, slowest ${slowest.toFixed(1)} ms`);
  if (process.argv.includes('--update')) fs.writeFileSync(cuesFile, `${JSON.stringify(cues, null, 2)}\n`);
  assert.deepEqual(cues, JSON.parse(fs.readFileSync(cuesFile, 'utf8')), 'section cues');
  console.log('cues ok');

  for (const id of Object.keys(cues).filter((c) => c !== 'end')) {
    assert(NOTES[id], `${id} has no note`);
    assert(originalCode(id)?.text, `${id} has no original code`);
    assert(ourCode(id)?.text, `${id} has no code of ours`);
  }

  // Seeks: section edges, then stepping back, then random jumps.
  let worst = 0;
  const seek = (frame) => {
    const before = performance.now();
    runner.seek(frame);
    worst = Math.max(worst, performance.now() - before);
    assert.equal(runner.frame, frame);
    assert.equal(state(), states[frame], `frame ${frame} differs after a seek`);
  };
  const last = states.length - 1;
  runner.seek(last + 1000);
  assert.equal(runner.frame, last, 'seeking past the end stops at the last frame');
  for (const s of starts) for (const f of [s + 1, s, s - 1]) seek(f);
  for (const s of starts) for (let f = s + 8; f > s; f--) seek(f);
  // The ends of parts, where what replays leave out would show up.
  for (const s of [...starts.slice(1), last + 1]) for (const f of [s - 1, s - 5, s - 40]) seek(f);
  let seed = 7;
  for (let i = 0; i < 80; i++) seek((seed = (seed * 48271) % 2147483647) % states.length);
  console.log(`seeks ok, slowest ${worst.toFixed(0)} ms`);

  seek(0);
  const up = starts.map(() => (runner.seekSection(1), runner.frame));
  assert.deepEqual(up, starts);
  runner.seekSection(1);
  assert.equal(runner.frame, starts.at(-1), 'up in the last section stays');
  const down = starts.slice(1).map(() => (runner.seekSection(-1), runner.frame));
  assert.deepEqual(down, starts.slice(0, -1).reverse());
  console.log('section jumps ok');

  // Chapters: each section reached straight from the start of its part, after
  // whatever played before, at the same music (give or take two rows).
  assert.deepEqual(Object.keys(NOTES), Object.keys(cues).filter((c) => c !== 'end'), 'notes are in demo order');
  let longest = 0;
  const off = [];
  for (const id of Object.keys(NOTES).reverse()) {
    const first = TIMELINE.findIndex((e) => id.startsWith(`${e.id}.`));
    const before = performance.now();
    music.select(TIMELINE[first].song);
    const begin = () => runner.start(parts.slice(first), music.timeOf(TIMELINE[first].order, TIMELINE[first].row));
    begin();
    runner.seekPhase(id);
    longest = Math.max(longest, performance.now() - before);
    assert.equal(dis.phase, id, `${id} is not reached`);
    const late = runner.time - times[id];
    if (Math.abs(late) > 0.12) off.push(`${id} ${late.toFixed(2)} s`);
    const reached = state();
    music.select(TIMELINE[first].song);
    begin();
    runner.seekPhase(id);
    assert.equal(state(), reached, `${id} depends on what played before`);
  }
  assert.deepEqual(off, [], 'sections that start at another time than in playback');
  console.log(`chapters ok, slowest ${longest.toFixed(0)} ms`);
} finally {
  await vite.close();
}
