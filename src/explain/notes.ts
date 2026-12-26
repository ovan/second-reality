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
  'lens.curtain': {
    title: 'Two pixels per line, moving fast',
    still: 32, // the picture is complete after 80 frames
    line: 'Two jagged edges uncover the picture.',
    text: 'Nothing slides here. On each line two points run outward from the middle and copy the picture pixels they pass over. The right point is faster near the bottom and the left one near the top, which gives the edges their slant.',
    music: 'Starts 4 rows before a marker',
    cue: (row) => row === 60,
    views: [{ kind: 'curtain' }],
  },
  'lens.table': {
    title: 'The lens is a list of addresses',
    line: 'Each glass pixel borrows a nearby one.',
    text: 'No optics are calculated while it runs. For every pixel inside the ball, a table says which nearby pixel of the picture to show instead. The checkerboard goes through the same table, so you can see how it bends things. The bounce was recorded in advance too.',
    music: 'Starts 20 rows before a marker',
    cue: (row) => row === 44,
    views: [{ kind: 'lens' }],
  },
  'lens.tint': {
    title: 'Glass made of spare colors',
    line: 'Same picture, three bluer palettes.',
    text: 'The picture uses only 64 of the 256 colors. The other 192 hold three copies of them with more and more blue added. Setting one or two bits in a pixel picks a copy, so the glass and its highlights stay see-through at no extra cost.',
    music: 'No cues while it bounces',
    views: [
      { kind: 'palette', title: 'Picture colors', entries: [4, 12, 20, 28, 36, 44, 52, 60] },
      { kind: 'palette', title: 'Glass: plus 64', entries: [68, 76, 84, 92, 100, 108, 116, 124] },
      { kind: 'palette', title: 'Highlight: plus 128', entries: [132, 140, 148, 156, 164, 172, 180, 188] },
      { kind: 'palette', title: 'Bright highlight: plus 192', entries: [196, 204, 212, 220, 228, 236, 244, 252] },
    ],
  },
  'lens.rotate': {
    title: 'Turning by walking at an angle',
    still: 230, // before that it looks between two faces
    line: 'The amber frame is what you see.',
    text: 'The picture never turns. The screen is read out of it along slanted lines: the direction of the walk rotates the image and the length of each step zooms it. The picture is 256 pixels wide and tall, so addresses wrap around and it repeats forever.',
    music: 'Runs a fixed 2,000 frames',
    views: [{ kind: 'walk', rows: false }],
  },
  'lens.row': {
    title: 'One row, used a hundred times',
    line: 'Every row takes the same steps.',
    text: 'All rows are parallel, so the 160 steps along a row are worked out once per frame. The original writes them straight into its own drawing code as constants, so each pixel is a single memory read. Pixels are also two wide and four lines tall, which leaves only 16,000 to draw.',
    music: 'Runs a fixed 2,000 frames',
    views: [{ kind: 'walk', rows: true }],
  },
  'lens.turned': {
    title: 'A spare copy lying on its side',
    line: 'It switches copies as it turns.',
    text: 'Walking down a picture jumps 256 bytes per pixel, which is hard on a small 1993 memory cache. So there is a second copy turned by 90 degrees, and each frame uses the one where the walk runs more along the rows than across them.',
    music: 'Fades to white over the last 128 frames',
    views: [{ kind: 'copies' }],
  },
  'plasma.waves': {
    title: 'Two waves, bent and added up',
    still: 200, // it fades in from white for 127 frames
    line: 'Every color is a sum of two waves.',
    text: 'Each pixel reads a sine table twice and adds the two values, and the sum is its color number. What makes it look like smoke is that another sine wave decides how far along to read. The waves are simple tables; only their starting points move from frame to frame.',
    music: 'Starts at a marker',
    cue: (row) => row === 0,
    views: [{ kind: 'waves' }],
  },
  'plasma.weave': {
    title: 'Two plasmas in one picture',
    line: 'Pause to see the checkerboard.',
    text: 'There are two plasmas here, drawn as the black and the white squares of a checkerboard. Every other frame the VGA shows the whole picture one line lower, so each spot on the glass alternates between the two, 70 times a second, and your eye mixes them. (While it plays, this page does the mixing for you.)',
    music: 'No cues until the first drop',
    views: [{ kind: 'weave' }],
  },
  'plasma.drop': {
    title: 'One register drops the picture',
    still: 40, // halfway down
    line: 'The picture itself never moves.',
    text: 'The VGA can split the screen: below a chosen line it starts over from the beginning of its memory. The plasma sits at that beginning and a blank area is shown above the line. Raising one number a little faster each frame makes the plasma fall like a stone.',
    music: 'Drops 8 rows before a new pattern',
    cue: (row) => row === 56,
    views: [{ kind: 'split' }],
  },
  'plasma.palette': {
    title: 'Same smoke, new colors',
    line: 'While it is gone, the palette changes.',
    text: 'All three color sets show the same kind of waves. While the picture is off the screen, the waves jump to new positions and the palette goes black, then a fraction of the new colors is added every frame until they are all there, 31 frames later.',
    music: 'Drops 8 rows before a new pattern',
    cue: (row) => row === 56,
    views: [{ kind: 'sets' }],
  },
  'cube.texture': {
    title: 'The plasma on it is a still image',
    still: 330, // it flies in from below first
    line: 'Sliding its lines makes it flow.',
    text: 'This plasma is not calculated like the last one. It is a small picture made once, and a table shifts each of its lines sideways by a sine wave. Every frame starts reading that table one step further along, so the wobble travels through the picture.',
    music: 'Starts 13 rows after a marker',
    cue: (row) => row === 13,
    views: [{ kind: 'wobble' }],
  },
  'cube.scan': {
    title: 'One line of a side, one of the picture',
    line: 'Amber on the cube, amber in the picture.',
    text: 'A side is filled one screen line at a time. The two ends of the line are followed along the edges, on screen and in the picture, and the steps between are even. Only every fourth pixel is looked up. Every other frame is drawn 2 pixels to the side, so your eye sees finer detail.',
    music: 'No cues while it turns',
    views: [{ kind: 'scan' }],
  },
  'cube.light': {
    title: 'Light without touching a pixel',
    line: 'Each pair of sides has its own colors.',
    text: 'Opposite sides share a set of 64 colors, and you never see both at once. The angle between a side and the light gives one number, and that set of colors is multiplied by it. Shading the whole cube costs at most 192 palette entries a frame.',
    music: 'No cues while it turns',
    views: [{ kind: 'light' }],
  },
  'cube.path': {
    title: 'A flight drawn from a few points',
    line: 'Smooth curves past a few set points.',
    text: 'The flight is a list of points, 64 frames apart, that give the position, the rotation and the light. In between, a table of weights blends the four nearest points into a smooth curve, called a spline. It passes near them, not through them. The dots are the points and amber is now.',
    music: 'Ends 4 rows before a marker',
    cue: (row) => row === 60,
    views: [{ kind: 'flight' }],
  },
};
