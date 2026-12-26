// The explanation for each phase of the demo. Parts announce phases with
// dis.mark(id). `line` is all there is time to read while the demo plays, so
// it says what to look at. `text` is the full explanation, shown when paused.

import type { ViewSpec } from './views';

export interface Note {
  title: string;
  /** Frames into the phase that show it best when jumping there paused. */
  still?: number;
  line: string;
  text: string;
  /** What this phase takes from the music. */
  music: string;
  /** Rows of the 64-row pattern that trigger something, marked on the strip. */
  cue?: (row: number) => boolean;
  views: ViewSpec[];
}

const everyEighth = (row: number) => (row & 7) === 7;
const TUNNEL_VIEWS: ViewSpec[] = [{ kind: 'queue' }, { kind: 'track' }];
const LEVELS: ViewSpec = {
  kind: 'palette',
  title: 'Color by number of overlapping images',
  entries: [0, 1, 3, 7, 15],
  labels: ['0', '1', '2', '3', '4'],
};

export const NOTES: Record<string, Note> = {
  'tunnel.queue': {
    title: 'A tunnel is a queue of circles',
    line: 'Follow the amber circle.',
    text: 'A new circle joins the far end every frame and the rest move one step closer. Only its center is calculated, from a few sine waves. Follow the amber circle in both pictures.',
    music: 'Runs a fixed 1,060 frames, no cues',
    views: TUNNEL_VIEWS,
  },
  'tunnel.dots': {
    title: 'No 3D math while it runs',
    line: 'Every size was worked out in advance.',
    text: 'All 138 circle sizes were calculated in advance, so depth is a table lookup. The screen is never cleared either: each dot erases its own old position, which touches far fewer than the 64,000 pixels on screen.',
    music: 'Ends just before the next marker',
    views: TUNNEL_VIEWS,
  },
  'techno.rings': {
    title: 'The picture never changes',
    line: 'Only the colors move.',
    text: 'These rings are a still image. Only the palette moves: the one lit color steps from ring to ring, so the rings seem to travel.',
    music: 'Starts 4 rows before a marker',
    cue: (row) => row === 60,
    views: [
      { kind: 'palette', title: 'The 8 ring colors', entries: [0, 1, 2, 3, 4, 5, 6, 7] },
      { kind: 'layers', layers: [{ label: 'Image in memory (planes 0 to 2)', mask: 7 }] },
    ],
  },
  'techno.interference': {
    title: 'Two ring images, one screen',
    line: 'New colors appear where they cross.',
    text: 'Video memory has four one-bit layers, called planes. One ring image fills three of them and a second sits in the fourth. Where they cross, the combined bits pick a different color.',
    music: 'Colors start cycling on row 0 or 4 of 8',
    cue: (row) => (row & 3) === 0,
    views: [
      { kind: 'layers', layers: [{ label: 'Planes 0 to 2', mask: 7 }, { label: 'Plane 3', mask: 8 }] },
      { kind: 'memory', title: 'Video memory, visible part outlined', stride: 80, rows: 400, aspect: '4 / 3' },
    ],
  },
  'techno.wobble': {
    title: 'Scrolling without moving pixels',
    line: 'Only the amber window moves.',
    text: 'The big image stays put and the VGA is told to start reading from a new address each frame. Only plane 3 is redrawn, now with every line shifted by a sine wave that keeps growing.',
    music: 'Ends at music tick 925',
    views: [
      { kind: 'memory', title: 'Video memory, visible part outlined', stride: 80, rows: 400, aspect: '4 / 3' },
      { kind: 'layers', layers: [{ label: 'Planes 0 to 2', mask: 7 }, { label: 'Plane 3, wobbling', mask: 8 }] },
    ],
  },
  'techno.columns': {
    title: 'Four beats, four columns',
    line: 'Each drop waits for the music.',
    text: 'The code waits for a music row, not for a time, so each column drops exactly on the beat. It falls faster by clearing one more line each frame than the frame before.',
    music: 'A column falls on every 8th row',
    cue: everyEighth,
    views: [{ kind: 'palette', title: 'The flash is a palette fade', entries: [0, 15], labels: ['cleared', 'filled'] }],
  },
  'techno.bars': {
    title: 'Echoes for free',
    line: 'Old frames stay visible.',
    text: 'Each frame draws one new one-bit image, into one plane. The other three still hold older frames, so four moments show at once. More overlap means a brighter color.',
    music: 'Flashes on every 8th row',
    cue: everyEighth,
    views: [{ kind: 'echo' }, LEVELS],
  },
  'techno.bars2': {
    title: 'Filling shapes with a light switch',
    line: 'Each edge flips the ink on or off.',
    text: 'Only the edges are drawn. Then each line is scanned from left to right, and every edge pixel flips the ink on or off. The crossing bars are older frames, still showing in the other planes.',
    music: 'Flashes on every 8th row',
    cue: everyEighth,
    views: [{ kind: 'edges' }, LEVELS],
  },
  'techno.bars3': {
    title: 'A screen twice as wide',
    line: 'Half of the memory stays empty.',
    text: 'Memory now holds four pages, each two screens wide with an empty left half. The bars are always drawn in the right half. At the end the visible window slides left, and they drift out of view.',
    music: 'Flashes on every 8th row',
    cue: everyEighth,
    views: [{ kind: 'pages', stride: 80, size: 0x4000, count: 4 }],
  },
  'techno.troll': {
    title: 'The picture is already there',
    line: 'The window slides over to it.',
    text: 'It is loaded out of sight, in the right half of memory. The slide only moves the visible window, and the shake at the end is a fading sine wave on that same position.',
    music: 'Slides in after order 35, row 48',
    cue: (row) => row === 48,
    views: [{ kind: 'memory', title: 'Video memory, visible part outlined', stride: 160, rows: 400, aspect: '8 / 3' }],
  },
  'panic.collapse': {
    title: 'Switching off the monitor',
    still: 0, // the collapse is over quickly
    line: 'Pause and step back to catch it.',
    text: 'A new program starts, but it loads no image. It squashes the one left in memory, first by making the VGA skip lines, then by copying fewer and fewer of them. The collapse takes a fifth of a second, so step through it with the arrow keys.',
    music: 'Holds until the next marker',
    views: [{ kind: 'memory', title: 'Video memory, visible part outlined', stride: 160, rows: 400, aspect: '8 / 3' }],
  },
  'forest.scroll': {
    title: 'Another way to scroll',
    still: 200, // the hill is black for the first second
    line: 'Follow the amber column down the hill.',
    text: 'The text scrolls in a small flat image. A table made beforehand with a ray tracer lists the screen pixels that each text pixel lands on, so bending it over the hill is only copying. Pixels behind the leaves are not in the table, which is why the text passes behind them.',
    music: 'Starts at a marker',
    views: [{ kind: 'bend' }],
  },
  'forest.tint': {
    title: 'See-through letters by adding 128',
    line: 'The hill shows through the text.',
    text: 'A letter pixel is the hill color number plus 128 and a little more for the bevel. The palette holds a second, violet copy of the hill colors 128 places up, so the hill still shows through. It also lets the hill and text fade in after the leaves: only their colors start out black.',
    music: 'No cues while it scrolls',
    views: [
      { kind: 'palette', title: 'Hill colors', entries: [2, 6, 10, 14, 18, 22, 26, 30] },
      { kind: 'palette', title: 'The same colors plus 128', entries: [130, 134, 138, 142, 146, 150, 154, 158] },
    ],
  },
  'forest.thirds': {
    title: 'A third of the text at a time',
    line: 'Three sets of stripes take turns.',
    text: 'Drawing all 15,592 text pixels every frame would be a lot of work for a 1993 PC, so they are split into three sets of stripes and each frame draws one. The text moves one column after the third set, about 23 times a second. Step through frames to see the sets take turns.',
    music: 'Fades out 11 rows before a marker',
    cue: (row) => row === 53,
    views: [{ kind: 'thirds' }],
  },
};
