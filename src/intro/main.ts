import './style.css';
import { element } from '../explain/figures';
import { CHAPTERS, type Chapter, type Scene } from './chapters';

const main = document.getElementById('chapter') as HTMLElement;
const nav = document.getElementById('chapters') as HTMLElement;

const END = 'demo';
/** Where to see each kind of trick: [what changes, how to tell, parts]. */
const KINDS: [string, string, [string, string][]][] = [
  ['The memory', 'Pixels are drawn, copied or wiped. The slow way, so look for how little of it is done.', [['Tunnel', 'tunnel'], ['Vector balls', 'dots'], ['City flight', 'city']]],
  ['The window', 'Everything moves together, or the screen is in two parts. Hardly any work at all.', [['Opening titles', 'alku'], ['Jelly picture', 'jelly'], ['Credits', 'credits']]],
  ['The palette', 'Colors change everywhere at once, while every shape stays put.', [['Title picture', 'title'], ['Techno', 'techno'], ['Glenz', 'glenz']]],
];

const link = (text: string, href: string, className = '') => {
  const a = element('a', className, text) as HTMLAnchorElement;
  a.href = href;
  return a;
};
const partLinks = (parts: [string, string][]) => parts.map(([name, id]) => link(name, `./index.html?part=${id}`));

for (const { id, name } of CHAPTERS) nav.append(link(name, `#${id}`));
nav.append(link('In the demo', `#${END}`));

let scene: Scene | null = null;

function steps(at: number): HTMLElement {
  const el = element('p', 'steps');
  if (at > 0) el.append(link('Back', `#${CHAPTERS[at - 1].id}`, 'plain'));
  if (at < CHAPTERS.length) {
    const next = CHAPTERS[at + 1];
    el.append(link(`Next: ${next ? next.title : 'In the demo'}`, `#${next ? next.id : END}`, 'plain next'));
  }
  return el;
}

async function open(chapter: Chapter, at: number): Promise<void> {
  const built = await chapter.build();
  if (current() !== chapter.id) return; // another one was picked meanwhile
  const words = element('section', 'words');
  words.append(element('h1', '', chapter.title), element('p', '', chapter.text));
  const side = element('div', 'side');
  const pictures = element('section', 'pictures');
  const source = element('div', 'source');
  source.append(built.source);
  const screen = element('div', 'result');
  screen.append(built.screen);
  pictures.append(source, screen);
  const controls = element('section', 'controls');
  controls.append(element('p', 'task', chapter.task), ...built.controls);
  const foot = element('footer', '');
  const seen = element('p', 'seen');
  if (chapter.seen.length) seen.append('In the demo:', ...partLinks(chapter.seen));
  foot.append(seen, steps(at));
  side.append(words, controls);
  const body = element('div', 'body');
  body.append(side, pictures);
  main.replaceChildren(body, foot);
  scene = built;
}

function openEnd(): void {
  const words = element('section', 'words');
  words.append(
    element('h1', '', 'Memory, window or palette?'),
    element('p', '', 'Those are the three things a part of the demo can change. When an effect looks impossible, ask which of them it is. Most parts combine two or three, and pausing the demo shows you how.'),
  );
  const kinds = element('section', 'kinds');
  for (const [name, text, parts] of KINDS) {
    const kind = element('div', '');
    const seen = element('p', 'seen');
    seen.append(...partLinks(parts));
    kind.append(element('h2', '', name), element('p', '', text), seen);
    kinds.append(kind);
  }
  const foot = element('footer', '');
  const next = steps(CHAPTERS.length);
  next.append(link('Watch the demo', './index.html', 'plain next'));
  foot.append(element('p', 'seen'), next);
  main.replaceChildren(words, kinds, foot);
}

const current = () => location.hash.slice(1) || CHAPTERS[0].id;

function route(): void {
  scene = null;
  const id = current();
  nav.querySelectorAll('a').forEach((a) => {
    if (a.hash === `#${id}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const at = CHAPTERS.findIndex((c) => c.id === id);
  scrollTo(0, 0);
  if (id === END) openEnd();
  else open(CHAPTERS[Math.max(at, 0)], Math.max(at, 0)).catch((e) => {
    console.error(e);
    main.replaceChildren(element('p', '', `This chapter could not be loaded: ${e instanceof Error ? e.message : e}`));
  });
}
addEventListener('hashchange', route);
route();

function loop(time: number): void {
  requestAnimationFrame(loop);
  scene?.frame?.(time / 1000);
}
requestAnimationFrame(loop);
