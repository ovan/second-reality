// Headless Chrome for the tests, driven over its debugging protocol.
// Set CHROME to the browser's path if it is not in the usual macOS place.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Opens an empty page. Calls failed(text) for exceptions on it. */
export async function openBrowser(failed) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-layout-'));
  const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  const close = async () => {
    chrome.kill();
    await new Promise((r) => (chrome.exitCode !== null || chrome.signalCode ? r() : chrome.once('exit', r)));
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); // made above
    } catch (e) {
      console.log(`could not remove ${profile}: ${e.code}`); // Chrome's helpers may still be writing
    }
  };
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
      else if (m.method === 'Runtime.exceptionThrown') failed(`exception: ${m.params.exceptionDetails.exception?.description}`);
    };
    const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
    const press = async (key, code, vk, text) => {
      const k = { key, code, windowsVirtualKeyCode: vk };
      await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...k });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
    };
    const resize = ([width, height]) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const shoot = async (file) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    };
    await send('Runtime.enable');
    await send('Page.enable');
    return { send, js, press, resize, shoot, close };
  } catch (e) {
    await close();
    throw e;
  }
}
