import './style.css';
import { ChapterList, SECTIONS } from './chapters';
import { Dis } from './core/dis';
import { Music } from './core/music';
import { Presenter } from './core/presenter';
import { Runner } from './core/runner';
import { Vga } from './core/vga';
import { NOTES } from './explain/notes';
import { Panel } from './explain/panel';
import { drawLogo } from './logo';
import { SONGS, TIMELINE } from './timeline';

/** How far into a section a paused jump lands: 1.5 s, less than any section lasts. */
const DEFAULT_STILL = 105;

const params = new URLSearchParams(location.search);
/** Where the demo starts: a part ('techno') or a section in it ('techno.bars'). */
const START = [...TIMELINE.map((e) => e.id), ...SECTIONS].find((id) => id === params.get('part')) ?? TIMELINE[0].id;
const entryOf = (id: string) => TIMELINE.findIndex((e) => e.id === id.split('.')[0]);

const canvas = document.getElementById('screen') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLDivElement;
const landing = document.getElementById('landing') as HTMLDivElement;
const startButton = document.getElementById('start') as HTMLButtonElement;
const fullMode = document.querySelector('#mode [value=full]') as HTMLInputElement;
const quitButton = document.getElementById('quit') as HTMLButtonElement;
const chapterButton = document.getElementById('start-chapter') as HTMLButtonElement;
const status = document.getElementById('status') as HTMLParagraphElement;
const keys = document.getElementById('keys') as HTMLDivElement;
const spaceLabel = document.getElementById('space-label') as HTMLSpanElement;
const notesLabel = document.getElementById('notes-label') as HTMLSpanElement;
if (params.has('debug')) hud.classList.remove('hidden');

const presenter = new Presenter(canvas);
const vga = new Vga();
const panel = new Panel(document.getElementById('panel') as HTMLElement);

// Space starts the demo, pauses and resumes it, and replays it at the end.
// Left and right pause and go frame by frame; up and down jump between the
// explained sections, playing or paused. Pausing suspends the audio
// context, which also stops the song time that frames are run against.
let state: 'idle' | 'loading' | 'running' | 'ended' = 'idle';
let paused = false;
/** Frames still to step, and whether the audio must follow on resume. */
let pendingSteps = 0;
let stepped = false;
let player: { ctx: AudioContext; music: Music; dis: Dis; runner: Runner } | null = null;

/** Keeps the key legend in step with what the keys do right now. */
function updateKeys(): void {
  // Pausing opens the full explanation, but only beside a visible panel.
  const pause = panel.visible ? 'pause for details' : 'pause';
  spaceLabel.textContent = state === 'ended' ? 'replay' : paused ? 'play' : pause;
  notesLabel.textContent = panel.visible ? 'hide notes' : 'show notes';
  keys.classList.toggle('ended', state === 'ended');
  document.body.classList.toggle('paused', paused || state === 'ended');
}

updateKeys();

/** Opens or closes the detailed explanation, animated where supported. */
function setDetailed(on: boolean): void {
  const apply = () => {
    panel.setDetailed(on);
    presenter.fit();
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!panel.visible || still || !document.startViewTransition) return apply();
  panel.nameFigures();
  // Rejects when a quick second press cuts the animation short, which is fine.
  document.startViewTransition(apply).ready.catch(() => {});
}

function setPaused(value: boolean): void {
  if (!player || paused === value) return;
  paused = value;
  updateKeys();
  setDetailed(paused);
  if (paused) {
    void player.ctx.suspend();
  } else {
    if (stepped) player.music.seek(player.runner.time);
    stepped = false;
    pendingSteps = 0;
    void player.ctx.resume();
  }
}

// F shows only the demo, filling the screen. Explanations stay hidden there,
// also when paused, and come back afterwards if they were on before.
let watching = false;
let panelBefore = true;

function setWatching(on: boolean): void {
  if (on === watching) return;
  watching = on;
  if (on) panelBefore = panel.visible;
  panel.toggle(on ? false : panelBefore);
  updateKeys();
  document.body.classList.toggle('watching', on);
  document.getElementById('watch-label')!.textContent = on ? 'exit' : 'full screen';
  if (on) {
    showKeys();
    // If the browser refuses, the demo still fills the window.
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else if (document.fullscreenElement) {
    void document.exitFullscreen();
  }
}

// Esc and the browser's own controls leave full screen without a key event.
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) setWatching(false);
});

let hideKeys = 0;
function showKeys(): void {
  document.body.classList.add('active');
  clearTimeout(hideKeys);
  hideKeys = window.setTimeout(() => document.body.classList.remove('active'), 2500);
}
addEventListener('pointermove', showKeys);
addEventListener('pointerdown', showKeys);

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  showKeys();
  if (e.code === 'Space') {
    // On the start page a focused button or link keeps its own use of Space.
    if (state !== 'running' && (e.target as HTMLElement).closest('button, a')) return;
    e.preventDefault(); // no page scroll, no button activation
    if (e.repeat) return;
    if (state === 'running') setPaused(!paused);
    else launch();
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && state === 'running') {
    e.preventDefault();
    setPaused(true);
    pendingSteps += e.key === 'ArrowLeft' ? -1 : 1;
  } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && state === 'running') {
    e.preventDefault();
    if (!e.repeat) jumpSection(e.key === 'ArrowUp' ? 1 : -1);
  } else if (e.key === 'Escape' && state === 'running' && !paused) {
    player?.runner.skipPart();
  } else if (e.key === 'c' || e.key === 'C') {
    openChapters();
  } else if (e.key === 'd' || e.key === 'D') {
    hud.classList.toggle('hidden');
  } else if ((e.key === 'f' || e.key === 'F') && !e.repeat) {
    if (state === 'running') return setWatching(!watching);
    fullMode.checked = true;
    launch();
  } else if ((e.key === 'q' || e.key === 'Q') && !watching) {
    quit();
  } else if ((e.key === 'i' || e.key === 'I') && (state === 'idle' || state === 'ended')) {
    document.getElementById('intro')!.click();
  } else if ((e.key === 'e' || e.key === 'E') && state === 'running') {
    panel.toggle();
    updateKeys();
  }
});

function jumpSection(direction: 1 | -1): void {
  if (!player) return;
  const { runner, dis } = player;
  // Playback may have started in the middle: what came before is still reachable.
  const earlier = SECTIONS[SECTIONS.indexOf(dis.phase) - 1];
  if (direction < 0 && runner.inFirstSection && earlier) return jumpTo(earlier);
  const from = runner.frame;
  runner.seekSection(direction);
  if (runner.frame !== from) landed();
}

/** Goes to a part or section while playing or paused. */
function jumpTo(id: string): void {
  if (!player) return;
  // Paused, a part shows its first section, since it may open on black.
  startAt(paused ? (SECTIONS.find((s) => s === id || s.startsWith(`${id}.`)) ?? id) : id);
  landed();
}

/** Makes picture and sound follow a jump. */
function landed(): void {
  const { runner, music, dis } = player!;
  pendingSteps = 0;
  if (paused) {
    // Many sections open on black or a white flash; show the effect instead.
    runner.seek(runner.frame + (NOTES[dis.phase]?.still ?? DEFAULT_STILL));
    stepped = true;
  } else {
    music.seek(runner.time);
  }
}

// The list holds the demo still while it is open, by stopping the clock it runs on.
const chapters = new ChapterList(
  (id) => {
    if (state !== 'running') return launch(id);
    jumpTo(id);
    if (!paused) void player?.ctx.resume();
  },
  () => {
    if (state === 'running' && !paused) void player?.ctx.resume();
  },
);

function openChapters(): void {
  if (state === 'loading') return;
  if (state !== 'running') return chapters.show('', 'Start page');
  void player?.ctx.suspend();
  chapters.show(player?.dis.phase ?? '', 'Back to the demo');
}
chapterButton.addEventListener('click', openChapters);

const startsFrom = START === TIMELINE[0].id ? '' : `Starts from: ${[TIMELINE[entryOf(START)].part.name, NOTES[START]?.title].filter(Boolean).join(', ')}`;
status.textContent = startsFrom;
void drawLogo(document.getElementById('logo') as HTMLCanvasElement);

startButton.addEventListener('click', () => launch());
quitButton.addEventListener('click', quit);

/** Starts the demo the way the start page is set to: with notes, or alone in full screen. */
function launch(from = START): void {
  if (state === 'loading' || state === 'running') return;
  const full = fullMode.checked;
  (document.activeElement as HTMLElement | null)?.blur()
  // Before anything is loaded: browsers allow full screen only right after a key or click.
  setWatching(full);
  panel.toggle(!full);
  panelBefore = true;
  updateKeys();
  void play(from);
}

/** Runs the demo up to the start of a part or section. The audio has to follow. */
function startAt(id: string): void {
  const { music, runner } = player!;
  const first = entryOf(id);
  const entry = TIMELINE[first];
  const given = (name: 'order' | 'row') => Number((id === START && params.get(name)) || entry[name]);
  music.select(entry.song);
  runner.start(TIMELINE.slice(first).map((e) => e.part), music.timeOf(given('order'), given('row')));
  if (id !== entry.id) runner.seekPhase(id);
}

/** Leaves the demo for the start page. */
function quit(): void {
  if (state !== 'running') return;
  setWatching(false);
  paused = false;
  stepped = false;
  pendingSteps = 0;
  panel.setDetailed(false);
  showLanding('idle');
}

function showLanding(next: 'idle' | 'ended'): void {
  state = next;
  player?.music.stop();
  status.textContent = startsFrom;
  landing.classList.add('again');
  landing.classList.remove('hidden');
  updateKeys();
}

async function play(from: string): Promise<void> {
  state = 'loading';
  status.textContent = 'Loading...';
  try {
    if (!player) {
      const ctx = new AudioContext();
      const [music] = await Promise.all([Music.create(ctx), ...TIMELINE.map((e) => e.part.load())]);
      for (const song of SONGS) await music.load(song);
      const dis = new Dis(music);
      player = { ctx, music, dis, runner: new Runner(music, dis, vga) };
      requestAnimationFrame(loop);
    }
    void player.ctx.resume(); // suspended if the demo was left while paused
    startAt(from);
    player.music.play(player.runner.time);
  } catch (e) {
    console.error(e);
    state = 'idle';
    setWatching(false);
    status.textContent = `Could not start: ${e instanceof Error ? e.message : e}`;
    return;
  }
  landing.classList.add('hidden');
  state = 'running';
  updateKeys();
}

let fps = 0;
let fpsFrames = 0;
let fpsTime = performance.now();

function loop(): void {
  requestAnimationFrame(loop);
  if (!player || state === 'loading') return;
  const { music, dis, runner } = player;
  if (paused) {
    // Key repeats that arrive during a slow replay are taken in one go.
    if (pendingSteps) {
      runner.seek(runner.frame + pendingSteps);
      pendingSteps = 0;
      stepped = true;
    }
  } else if (state === 'running') {
    const now = music.now();
    if (now !== null) runner.update(now);
    if (music.outdated) music.seek(runner.time);
    if (!runner.part) showLanding('ended');
  }
  presenter.present(vga, !paused);
  panel.update(vga, dis);

  fpsFrames++;
  const now = performance.now();
  if (now - fpsTime >= 1000) {
    fps = Math.round((fpsFrames * 1000) / (now - fpsTime));
    fpsFrames = 0;
    fpsTime = now;
  }
  if (!hud.classList.contains('hidden')) {
    hud.textContent =
      `frame    ${runner.frame}\n` +
      `part     ${runner.part?.name ?? '(ended)'}\n` +
      `order    ${music.order}  row ${music.row}\n` +
      `musplus  ${dis.musplus()}\n` +
      `mframe   ${dis.getmframe()}\n` +
      `mode     ${vga.mode} ${vga.width}x${vga.height}\n` +
      `fps      ${fps}${paused ? '  (paused)' : ''}`;
  }
}
