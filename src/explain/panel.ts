import type { Dis } from '../core/dis';
import type { Vga } from '../core/vga';
import { originalCode, ourCode, type Excerpt } from './code';
import { NOTES, type Note } from './notes';
import { createView, type View } from './views';

// The explanation side of the split screen. While the demo plays it shows a
// headline, one line and the live views; when paused it opens up with the full
// explanation and the original code next to ours.
export class Panel {
  private phase = '';
  private note: Note | null = null;
  private views: View[] = [];
  private readonly title = document.createElement('h1');
  private readonly line = document.createElement('p');
  private readonly text = document.createElement('p');
  private readonly figures = document.createElement('div');
  private readonly rows: HTMLElement[] = [];
  private readonly strip = document.createElement('div');
  private readonly cue = document.createElement('span');
  private readonly position = document.createElement('span');
  private readonly code = document.createElement('div');

  constructor(private readonly el: HTMLElement) {
    this.text.className = 'note';
    this.figures.className = 'figures';
    this.line.className = 'line';
    this.code.className = 'code';
    this.strip.className = 'strip';
    this.cue.className = 'cue-text';
    this.position.className = 'position';
    for (let i = 0; i < 64; i++) {
      const cell = document.createElement('i');
      this.rows.push(cell);
      this.strip.append(cell);
    }
    const line = document.createElement('div');
    line.className = 'music-line';
    line.append(this.cue, this.position);
    const music = document.createElement('div');
    music.className = 'music';
    music.append(line, this.strip);
    const body = document.createElement('div');
    body.className = 'body';
    body.append(this.figures, this.code);
    el.append(this.title, this.line, this.text, body, music);
  }

  get visible(): boolean {
    return !this.el.classList.contains('hidden');
  }

  toggle(visible = !this.visible): void {
    this.el.classList.toggle('hidden', !visible);
  }

  setDetailed(on: boolean): void {
    this.el.classList.toggle('detailed', on);
  }

  /**
   * Names each picture so the animation moves it to its new place (style.css).
   * Done right before animating, because views can replace their figures.
   */
  nameFigures(): void {
    this.figures.querySelectorAll<HTMLElement>('.fig').forEach((fig, i) => {
      fig.style.setProperty('view-transition-name', `figure-${i}`);
    });
  }

  update(vga: Vga, dis: Dis): void {
    if (!this.visible) return;
    if (dis.phase !== this.phase) this.show(dis.phase);
    for (const v of this.views) v.update(vga, dis);

    const row = dis.musrow();
    this.rows.forEach((cell, i) => {
      cell.className = (i === row ? 'now ' : '') + (this.note?.cue?.(i) ? 'cue' : '');
    });
    const plus = dis.musplus();
    this.position.textContent =
      plus < 0 && plus > -32 ? `marker in ${-plus} rows` : `order ${dis.musorder()}, row ${row}`;
  }

  private show(phase: string): void {
    this.phase = phase;
    this.note = NOTES[phase] ?? null;
    if (!this.note) return;
    this.title.textContent = this.note.title;
    this.text.textContent = this.note.text;
    this.cue.textContent = this.note.music;
    this.line.textContent = this.note.line;
    this.code.replaceChildren(
      ...codeBlock('Original, 1993', originalCode(phase)),
      ...codeBlock('This port', ourCode(phase)),
    );
    this.views = this.note.views.map(createView);
    this.figures.replaceChildren(...this.views.map((v) => v.el));
  }
}

function codeBlock(label: string, excerpt: Excerpt | null): HTMLElement[] {
  if (!excerpt) return [];
  const heading = document.createElement('h2');
  const file = document.createElement('span');
  file.textContent = excerpt.file;
  heading.append(label, file);
  const pre = document.createElement('pre');
  pre.textContent = excerpt.text;
  pre.tabIndex = 0; // scrollable from the keyboard
  return [heading, pre];
}
