// The chapter list: every part of the demo and the explained sections in it.
// Each is a link too, so it can be shared or opened in another tab.

import { element } from './explain/figures';
import { NOTES } from './explain/notes';
import { drawPicture } from './intro/art';
import { drawLogo } from './logo';
import { TIMELINE } from './timeline';

/** Every explained section in demo order, as 'part.section'. */
export const SECTIONS = Object.keys(NOTES);

/** The credits picture of each part. The greetings have none: they show their font. */
const PICTURES: Record<string, number> = {
  alku: 0, ships: 1, boom: 2, title: 3, glenz: 4, tunnel: 5, techno: 6, panic: 8, forest: 9, lens: 10,
  plasma: 12, cube: 13, dots: 14, water: 15, coman: 16, jelly: 17, city: 18, endlogo: 19, credits: 20,
};

export class ChapterList {
  private readonly dialog = document.getElementById('chapters') as HTMLDialogElement;
  private readonly links: HTMLAnchorElement[] = [];
  private pictured = false;

  /** Calls chosen(id) with a part or section, and closed() when none was picked. */
  constructor(chosen: (id: string) => void, closed: () => void) {
    const { dialog, links } = this;
    const list = dialog.querySelector('ol')!;
    for (const { id, part } of TIMELINE) {
      const item = element('li', '');
      const picture = document.createElement('canvas');
      picture.dataset.part = id;
      const names = element('div', '');
      const link = (text: string, target: string, className: string) => {
        const a = element('a', className, text) as HTMLAnchorElement;
        a.href = `?part=${target}`;
        a.dataset.id = target;
        links.push(a);
        names.append(a);
      };
      link(part.name, id, 'part');
      for (const s of SECTIONS) if (s.startsWith(`${id}.`)) link(NOTES[s].title, s, '');
      item.append(picture, names);
      list.append(item);
    }

    let choice: string | undefined;
    dialog.addEventListener('close', () => {
      const id = choice;
      choice = undefined;
      if (id) chosen(id);
      else closed();
    });
    dialog.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const id = target.closest('a')?.dataset.id ?? target.closest('li')?.querySelector('canvas')?.dataset.part;
      if (target.closest('button')) dialog.close();
      if (!id || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      choice = id;
      dialog.close();
    });
    dialog.addEventListener('keydown', (e) => {
      e.stopPropagation(); // the demo has other uses for these keys
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const at = links.indexOf(document.activeElement as HTMLAnchorElement);
      const parts = links.filter((a) => a.className === 'part');
      const go = (a: HTMLAnchorElement | undefined) => {
        e.preventDefault();
        a?.focus();
      };
      if (e.key === 'ArrowDown') go(links[at + 1]);
      else if (e.key === 'ArrowUp') go(links[at - 1]);
      else if (e.key === 'ArrowRight') go(parts.find((a) => links.indexOf(a) > at));
      else if (e.key === 'ArrowLeft') go(parts.filter((a) => links.indexOf(a) < at).at(-1));
      else if (e.code === 'Space' && at >= 0) {
        e.preventDefault();
        links[at].click();
      } else if (e.key === 'c' || e.key === 'C') dialog.close();
    });
  }

  /** Opens the list at the part or section that is playing, if any. `back` says where closing it leads. */
  show(current: string, back: string): void {
    if (!this.pictured) {
      this.pictured = true;
      this.dialog.querySelectorAll('canvas').forEach((canvas) => {
        const picture = PICTURES[canvas.dataset.part!];
        void (picture === undefined ? drawLogo(canvas) : drawPicture(canvas, picture));
      });
    }
    for (const a of this.links) {
      if (a.dataset.id === current) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
    document.getElementById('back-label')!.textContent = back;
    this.dialog.showModal();
    (this.links.find((a) => a.dataset.id === current) ?? this.links[0]).focus();
  }
}
