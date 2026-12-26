// Opens the start page and every chapter of the introduction in headless
// Chrome at three window sizes, uses their controls, and checks that nothing
// breaks, overflows, or leaves the screen unchanged.
//
// Usage: node tests/intro.mjs [folder for screenshots]

import path from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from './browser.mjs';

const SIZES = [[1440, 900], [1280, 720], [390, 844]];
const shots = process.argv[2];
let failures = 0;
const fail = (text) => { failures++; console.log(`FAIL ${text}`); };

const vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 5291 }, logLevel: 'error' });
await vite.listen();
const url = vite.resolvedUrls.local[0];
const { send, js, press, resize, shoot, close } = await openBrowser(fail);
try {
  const check = async (name) => {
    for (const size of SIZES) {
      await resize(size);
      await sleep(120);
      const [w, h] = await js('[document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]');
      if (w > 0) fail(`${name}, ${size.join('x')}: ${w} pixels too wide`);
      if (h > 0 && size[0] > 1000) fail(`${name}, ${size.join('x')}: ${h} pixels too high`);
      if (shots) await shoot(path.join(shots, `${name}-${size[0]}.png`));
    }
    await resize(SIZES[0]);
  };

  await send('Page.navigate', { url });
  await sleep(1500);
  await check('start');
  const listed = () => js("document.getElementById('chapters').open && document.querySelectorAll('#chapters a').length");
  await press('c', 'KeyC', 67, 'c');
  await sleep(500);
  if (!(await listed())) fail('C does not open the chapter list');
  await check('chapters');
  for (const size of SIZES.slice(0, 2)) {
    await resize(size);
    const down = await js("(() => { const c = document.getElementById('chapters'); return c.scrollHeight - c.clientHeight; })()");
    if (down > 0) fail(`chapters, ${size.join('x')}: ${down} pixels too high`);
  }
  await resize(SIZES[0]);
  await press('c', 'KeyC', 67, 'c');
  await sleep(100);
  if (await listed()) fail('C does not close the chapter list');
  await press('i', 'KeyI', 73, 'i');
  await sleep(1200);
  if (!(await js('location.pathname')).endsWith('intro.html')) fail('I does not open the introduction');

  const ids = await js("[...document.querySelectorAll('#chapters a')].map((a) => a.hash.slice(1))");
  const screen = () => js("(() => { const c = document.querySelector('.result canvas'); return c && c.toDataURL() + document.querySelector('.readout')?.textContent; })()");
  for (const id of ids) {
    await js(`void (location.hash = '${id}')`);
    await sleep(700);
    await check(id);
    if (id === 'demo') continue;
    // Using the controls has to change the screen.
    const count = await js("document.querySelectorAll('.controls input').length");
    if (!count) fail(`${id}: no controls`);
    let changed = 0;
    for (let n = 0; n < count; n++) {
      const before = await screen();
      await js(`(() => {
        const i = document.querySelectorAll('.controls input')[${n}];
        if (i.type === 'radio') return i.click();
        i.valueAsNumber = +i.min + (+i.max - +i.min) * (i.valueAsNumber > (+i.max + +i.min) / 2 ? 0.4 : 0.8);
        i.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      // An animated chapter may take a moment to get to its next picture.
      let same = true;
      for (let i = 0; i < 10 && same; i++) {
        await sleep(60);
        same = (await screen()) === before;
      }
      if (!same) changed++;
    }
    if (!changed) fail(`${id}: the controls do nothing`);
    if (shots) await shoot(path.join(shots, `${id}-used.png`));
    // A button is off until dragging gives it something to undo.
    const button = "document.querySelector('.controls button')";
    const undo = await js(`!!${button}`);
    const undone = await screen();
    if (undo && !(await js(`${button}.disabled`))) fail(`${id}: the button is on with nothing to undo`);
    // Drag across every picture that can be dragged.
    const spots = await js("[...document.querySelectorAll('.drag')].map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })");
    for (const [x, y] of spots) {
      const before = await screen();
      const mouse = (type, dx) => send('Input.dispatchMouseEvent', { type, x: x + dx, y: y + dx, button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mousePressed', 0);
      await mouse('mouseMoved', -30);
      await mouse('mouseReleased', -30);
      await sleep(60);
      if ((await screen()) === before) fail(`${id}: dragging at ${Math.round(x)},${Math.round(y)} does nothing`);
    }
    if (undo) {
      await js(`${button}.click()`);
      await sleep(60);
      if ((await screen()) !== undone) fail(`${id}: the button does not undo the dragging`);
      if (!(await js(`${button}.disabled`))) fail(`${id}: the button stays on after undoing`);
    }
    console.log(`checked: ${id}, ${changed} of ${count} controls changed the screen, ${spots.length} to drag`);
  }
} catch (e) {
  fail(e.stack);
} finally {
  await close();
  await vite.close();
}
console.log(failures ? `${failures} failures` : 'introduction ok');
process.exit(failures ? 1 : 0);
