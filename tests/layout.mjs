// Opens the demo in headless Chrome, visits every explained section, paused
// and playing, at two window sizes, and checks that the panel never overflows.
//
// The demo is divided between three browsers that run at the same time.
//
// Usage: node tests/layout.mjs [folder for screenshots]

import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from './browser.mjs';

const SIZES = [[1440, 900], [1280, 720]];
const shots = process.argv[2];

const vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 5290 }, logLevel: 'error' });
await vite.listen();
const url = vite.resolvedUrls.local[0];
let failures = 0;
const fail = (text) => { failures++; console.log(`FAIL ${text}`); };

const cues = JSON.parse(fs.readFileSync(new URL('cues.json', import.meta.url), 'utf8'));
const sections = Object.keys(cues).filter((c) => c !== 'end');
const partOf = (section) => section.split('.')[0];
/** Three runs of sections, each from the start of a part to the start of another. */
const runs = [0, 1, 2].map((i) => {
  const first = (k) => {
    let n = Math.round((sections.length * k) / 3);
    while (n > 0 && n < sections.length && partOf(sections[n]) === partOf(sections[n - 1])) n++;
    return n;
  };
  return { from: first(i), to: first(i + 1) };
});

async function visit({ from, to }) {
  const { send, js, press, resize, shoot, close } = await openBrowser(fail);
  try {
    const space = () => press(' ', 'Space', 32, ' ');
    const up = () => press('ArrowUp', 'ArrowUp', 38);
    const panel = async () => JSON.parse(await js(`(() => {
      const p = document.getElementById('panel');
      // Whether the legend covers the picture or leaves its side of the window.
      const overlap = () => {
        const [keys, screen, stage] = ['keys', 'screen', 'stage'].map((id) => document.getElementById(id).getBoundingClientRect());
        const items = [...document.querySelectorAll('#keys > *')].map((e) => e.getBoundingClientRect());
        return keys.top < screen.bottom || items.some((r) => r.left < stage.left || r.right > stage.right);
      };
      const sideways = [...p.querySelectorAll('pre')].map((e) => e.scrollWidth - e.clientWidth);
      return JSON.stringify({ title: p.querySelector('h1').textContent, detailed: p.classList.contains('detailed'),
        down: p.scrollHeight - p.clientHeight, sideways: Math.max(0, ...sideways),
        keys: overlap(),
        figures: p.querySelector('.figures').scrollHeight - p.querySelector('.figures').clientHeight });
    })()`));

    await resize(SIZES[0]);
    await send('Page.navigate', { url: `${url}?part=${partOf(sections[from])}` });
    await sleep(1200);
    await space();
    for (let i = 0; i < 100 && !(await panel()).title; i++) await sleep(100);
    await space();
    await sleep(500);

    // Without the notes the picture fills the window, down to the legend.
    await space();
    await press('e', 'KeyE', 69, 'e');
    for (const size of SIZES) {
      await resize(size);
      await sleep(80);
      if ((await panel()).keys) fail(`notes hidden, ${size.join('x')}: the legend covers the picture`);
      if (shots && !from) await shoot(path.join(shots, `hidden-${size[1]}.png`));
    }
    await resize(SIZES[0]);
    await press('e', 'KeyE', 69, 'e');
    await space();
    await sleep(500);

    let title = '';
    for (let n = from; n < to; n++) {
      let now = await panel();
      if (now.title === title) fail(`${sections[n]}: Up did not get there from ${title}`);
      title = now.title;
      const check = async (mode) => {
        for (const size of SIZES) {
          await resize(size);
          await sleep(80);
          now = await panel();
          const at = `${title}, ${mode}, ${size.join('x')}`;
          if (now.detailed !== (mode === 'paused')) fail(`${at}: wrong layout`);
          if (now.keys) fail(`${at}: the legend does not fit`);
          if (now.down > 0 || now.sideways > 0 || now.figures > 0) fail(`${at}: overflows by ${now.down} down, ${now.sideways} sideways, figures ${now.figures}`);
          if (shots) {
            await shoot(path.join(shots, `${String(n).padStart(2, '0')}-${mode}-${size[1]}.png`));
          }
        }
        await resize(SIZES[0]);
      };
      await check('paused');
      await space();
      await sleep(450);
      await check('playing');
      await space();
      await sleep(450);
      console.log(`checked: ${title}`);
      // A short section may have ended while it played; then this is the next one.
      if ((await panel()).title !== title) continue;
      await up();
      await sleep(350);
    }
  } catch (e) {
    fail(e.stack);
  } finally {
    await close();
  }
}

await Promise.all(runs.map(visit));
await vite.close();
console.log(failures ? `${failures} failures` : 'layout ok');
process.exit(failures ? 1 : 0);
