// Opens the demo in headless Chrome, visits every explained section, paused
// and playing, at two window sizes, and checks that the panel never overflows.
//
// The demo is divided between three browsers that run at the same time.
//
// Usage: node tests/layout.mjs [folder for screenshots]
// Set CHROME to the browser's path if it is not in the usual macOS place.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';

const SIZES = [[1440, 900], [1280, 720]];
const shots = process.argv[2];
const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-layout-'));
  const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  try {
    let port;
    for (let i = 0; i < 60 && !port; i++) {
      await sleep(200);
      try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {}
    }
    if (!port) throw new Error('Chrome did not start');
    const pages = await (await fetch(`http://localhost:${port}/json`)).json();
    const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const waiting = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) waiting.get(m.id)(m.result ?? m.error);
      else if (m.method === 'Runtime.exceptionThrown') fail(`exception: ${m.params.exceptionDetails.exception?.description}`);
    };
    const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
    const press = async (key, code, vk, text) => {
      const k = { key, code, windowsVirtualKeyCode: vk };
      await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...k });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
    };
    const space = () => press(' ', 'Space', 32, ' ');
    const up = () => press('ArrowUp', 'ArrowUp', 38);
    const resize = ([width, height]) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const panel = async () => JSON.parse(await js(`(() => {
      const p = document.getElementById('panel');
      const sideways = [...p.querySelectorAll('pre')].map((e) => e.scrollWidth - e.clientWidth);
      return JSON.stringify({ title: p.querySelector('h1').textContent, detailed: p.classList.contains('detailed'),
        down: p.scrollHeight - p.clientHeight, sideways: Math.max(0, ...sideways),
        figures: p.querySelector('.figures').scrollHeight - p.querySelector('.figures').clientHeight });
    })()`));

    await send('Runtime.enable');
    await send('Page.enable');
    await resize(SIZES[0]);
    await send('Page.navigate', { url: `${url}?part=${partOf(sections[from])}` });
    await sleep(1200);
    await space();
    for (let i = 0; i < 100 && !(await panel()).title; i++) await sleep(100);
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
          if (now.down > 0 || now.sideways > 0 || now.figures > 0) fail(`${at}: overflows by ${now.down} down, ${now.sideways} sideways, figures ${now.figures}`);
          if (shots) {
            const { data } = await send('Page.captureScreenshot', { format: 'png' });
            fs.writeFileSync(path.join(shots, `${String(n).padStart(2, '0')}-${mode}-${size[1]}.png`), Buffer.from(data, 'base64'));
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
    chrome.kill();
    await new Promise((r) => (chrome.exitCode !== null || chrome.signalCode ? r() : chrome.once('exit', r)));
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); // made above
    } catch (e) {
      console.log(`could not remove ${profile}: ${e.code}`); // Chrome's helpers may still be writing
    }
  }
}

await Promise.all(runs.map(visit));
await vite.close();
console.log(failures ? `${failures} failures` : 'layout ok');
process.exit(failures ? 1 : 0);
