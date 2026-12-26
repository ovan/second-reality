import { element } from '../explain/figures';

export interface Slider {
  el: HTMLElement;
  value: number;
}

export function slider(label: string, min: number, max: number, value: number, text: (v: number) => string, changed: () => void, step = 1): Slider {
  const el = element('label', 'slider');
  const input = document.createElement('input');
  Object.assign(input, { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value) });
  const output = element('output', '');
  const show = () => (output.textContent = text(input.valueAsNumber));
  input.addEventListener('input', () => {
    show();
    changed();
  });
  show();
  el.append(element('span', '', label), input, output);
  return {
    el,
    get value() {
      return input.valueAsNumber;
    },
    set value(v) {
      input.valueAsNumber = v;
      show();
    },
  };
}

/** One of several settings; the first is on to begin with. */
export function choice(name: string, options: string[], changed: (index: number) => void): HTMLElement {
  const el = element('fieldset', 'choice-row');
  el.append(element('legend', '', name));
  options.forEach((option, i) => {
    const label = element('label', '');
    const input = document.createElement('input');
    Object.assign(input, { type: 'radio', name, checked: i === 0 });
    input.addEventListener('change', () => changed(i));
    label.append(input, option);
    el.append(label);
  });
  return el;
}

export function button(label: string, pressed: () => void): HTMLButtonElement {
  const el = element('button', 'plain', label) as HTMLButtonElement;
  el.type = 'button';
  el.addEventListener('click', pressed);
  return el;
}

/** Follows a pointer dragged over an element, in the element's own 0..1 range. */
export function draggable(el: HTMLElement, moved: (dx: number, dy: number, x: number, y: number, first: boolean) => void): void {
  let last: { x: number; y: number } | null = null;
  const at = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  el.classList.add('drag');
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    last = at(e);
    moved(0, 0, last.x, last.y, true);
  });
  el.addEventListener('pointermove', (e) => {
    if (!last) return;
    const p = at(e);
    moved(p.x - last.x, p.y - last.y, p.x, p.y, false);
    last = p;
  });
  const end = () => (last = null);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
