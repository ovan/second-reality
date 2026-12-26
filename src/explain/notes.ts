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
  'alku.titles': {
    title: 'Letters that start out invisible',
    still: 1250, // the first title is fully faded in
    line: 'The text is there before you see it.',
    text: 'A pixel has eight bits here: six for the picture and two for the text, three shades of soft edges. The landscape is in memory from the start, but its 64 colors are all black. The titles are drawn while their shades are black too, so nothing shows. Then only the palette changes: the letters fade in and out, and later the landscape does.',
    music: 'Titles just after orders 2 and 3, and at order 3, row 48',
    cue: (row) => row === 1 || row === 48,
    views: [{ kind: 'textbits' }],
  },
  'alku.scroll': {
    title: 'A window sliding over a wide picture',
    still: 300,
    line: 'Nothing moves but the window.',
    text: 'Video memory holds a picture wider than the screen, twice, side by side. Moving the start address shows another part of it: whole bytes move it by 4 pixels, and a second register does the rest. New columns are added just out of sight. The view jumps between the two copies with every step.',
    music: 'Starts at order 4, row 48',
    cue: (row) => row === 48,
    views: [{ kind: 'memory', title: 'Video memory: two copies, visible part outlined', stride: 176, rows: 372, aspect: '704 / 420' }],
  },
  'alku.credits': {
    title: 'Standing still by moving',
    still: 160, // the first credit is fully faded in
    line: 'Amber: all that has to change.',
    text: 'The picture under the text slides, so to stay in place on screen the text has to move in memory. Redrawing it would be slow. But when text moves by two pixels only its edges change, so those are listed once and flipped on every step. It happens in the copy that is not on screen.',
    music: 'Each credit waits for row 48 of the order before',
    cue: (row) => row === 48,
    views: [{ kind: 'textedges' }, { kind: 'textbits' }],
  },
  'ships.background': {
    title: 'Real 3D in front of a picture',
    still: 1000, // the ships only come 12 seconds later
    line: 'The horizon is copied back every frame.',
    text: 'The ships are the first real 3D in the demo, drawn by the engine that later flies through the city. Every frame starts with a fresh copy of the horizon, and the ships are painted on top. They share one palette: 192 colors for the ships, the last 64 for the horizon.',
    music: 'The ships come at order 11, row 47',
    cue: (row) => row === 47,
    views: [{ kind: 'outlines' }, { kind: 'spectrum' }],
  },
  'boom.film': {
    title: 'A film of changes',
    still: 60,
    line: 'Amber: pixels stored for this picture.',
    text: 'The explosion was calculated in advance and is played like a film: 40 pictures in under three seconds. Each is stored as runs of pixels to skip and runs of one color to draw. Two pages take turns, so each picture is compared with the one before the last. The palette adds the flash and the fade to white.',
    music: 'Starts at order 13, row 1',
    cue: (row) => row === 1,
    views: [{ kind: 'film' }],
  },
  'title.fade': {
    title: 'Fading in from white',
    line: 'The picture is complete from the start.',
    text: 'All 128,000 pixels are drawn while every color is white, so nothing can be seen. Then each color moves a 128th of the way to its real value per frame. The screen shows nothing but palette changes; the pixels are never touched again.',
    music: 'Ends the intro. The next song starts after it',
    views: [{ kind: 'spectrum' }],
  },
  'glenz.floor': {
    title: 'A floor out of one flat picture',
    still: 75, // the title has to be wiped away first
    line: 'It only gets taller and shorter.',
    text: 'The checkered floor is one picture, already drawn in perspective. To make it swing down, fewer or more of its lines are spread over a taller or shorter area. The front side, 8 lines high, is copied below it unchanged. Before that, black closes in on the title from above and below.',
    music: 'Starts 19 rows before a marker',
    cue: (row) => row === 45,
    views: [{ kind: 'floor' }],
  },
  'glenz.bounce': {
    title: 'Squashed by the floor',
    still: 165,
    line: 'Lower means wider, like jelly.',
    text: 'The shape is a cube with a point on every side. When it sinks into the floor it gets lower and wider by the same amount, and a spring pulls it back into shape, a little less each time. Corners that would go through the floor are simply moved up to it.',
    music: 'Starts 333 ticks after the floor',
    views: [{ kind: 'wire' }],
  },
  'glenz.faces': {
    title: 'Glass without mixing colors',
    still: 245, // it bounces out of view before that
    line: 'Front and back use different bits.',
    text: 'A pixel is one byte. Front sides use its upper four bits, so each has 16 colors of its own; back sides use bit 2. Where they overlap, both are simply in the same byte, and the palette holds the mixed color for every combination. How large a side looks sets its brightness.',
    music: 'No cues while it turns',
    views: [{ kind: 'glass' }, { kind: 'spectrum' }],
  },
  'glenz.two': {
    title: 'A second shape in the same byte',
    line: 'The red one lives in the low bits.',
    text: 'The red shape takes the three lowest bits: bit 0 for front sides, bits 1 and 2 for the back. That gives it eight shades of red, and each side of the first shape has its own tinted copy of them. Two see-through shapes turn, and not one pixel is ever read back or blended.',
    music: 'No cues while they turn',
    views: [{ kind: 'glass' }, { kind: 'spectrum' }],
  },
  'glenz.edges': {
    title: 'Only the edges are drawn',
    line: 'Amber: pixels written in this frame.',
    text: 'No side is ever filled. The edges on each screen line are sorted, and walking along them gives the color between every two. The list is then compared with the last frame, and only the strips that differ are written. Large areas that stay the same cost nothing.',
    music: 'Ends 15 rows before a marker',
    cue: (row) => row === 49,
    views: [{ kind: 'changed' }],
  },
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
  'dots.balls': {
    title: '512 balls, eight pixels each',
    still: 330, // the first balls have reached the floor
    line: 'Every ball is the same tiny stamp.',
    text: 'There is no ball shape to calculate. The position is turned and divided by the distance, and a stamp of 8 pixels is put there. The stamp comes in 16 shades, and the distance picks one, so balls further back are darker. The amber frame marks the ball under the magnifier.',
    music: 'Starts 4 rows before a marker',
    cue: (row) => row === 60,
    views: [{ kind: 'ball' }],
  },
  'dots.bounce': {
    title: 'Falling is two additions',
    line: 'Follow the amber ball and its speed.',
    text: 'Every frame gravity is added to the speed, and the speed to the height. At the floor the speed is turned around and shrinks to 13/16, so each bounce is lower than the last. One ball per frame is sent off again; all the others are left to fall.',
    music: 'No cues while they bounce',
    views: [{ kind: 'bounce' }],
  },
  'dots.shadow': {
    title: 'Shadows make the floor',
    line: 'Two dark pixels under every ball.',
    text: 'The floor is only a gradient. What turns it into a floor is the shadow: two pixels straight below each ball, where the ground is at that distance. It takes one division and says how high the ball is. The amber lines join some balls to their shadows.',
    music: 'No cues while they spin',
    views: [{ kind: 'shadows' }],
  },
  'dots.erase': {
    title: 'Each ball cleans up after itself',
    line: 'Only these pixels change.',
    text: 'The balls are drawn on the picture you are looking at, with no second page. Before a ball is drawn, the few background pixels it covered a frame ago are put back. The balls take turns in shuffled order, so on a slow computer the flicker is spread out instead of sweeping across.',
    music: 'Fades to white, or ends 3 rows before a marker',
    views: [{ kind: 'touched' }],
  },
  'water.scene': {
    title: 'The mirrors were calculated long before',
    still: 200,
    line: 'Only the amber pixels will ever change.',
    text: 'The balls and the water were calculated beforehand by a ray tracer and are one still picture here. The tracer was also used to find out which pixels show, or reflect, the strip where something will scroll past. Those are the only ones that are drawn again.',
    music: 'Starts at a marker',
    cue: (row) => row === 0,
    views: [{ kind: 'reach' }],
  },
  'water.scroll': {
    title: 'One column, seen in many places',
    still: 700, // the sword has to come in first
    line: 'Follow the amber column.',
    text: 'It works like the text on the mountain: a table lists where each pixel of a flat picture appears on screen. Here one pixel can be seen directly and again in the mirror balls, so its list is longer. Color 0 is see-through and leaves the picture as it is.',
    music: 'Starts on row 16, ends 11 rows before a marker',
    cue: (row) => row === 16 || row === 53,
    views: [{ kind: 'reflect' }],
  },
  'coman.rays': {
    title: 'A landscape in two tables',
    line: 'The camera sees between the amber lines.',
    text: 'The ground is two tables of heights added together. Because they are read in slightly different directions, the hills keep changing shape as you fly. For every screen column a ray walks away from the camera over this map; the map here is the ground around it, bright for high.',
    music: 'Starts at a marker',
    cue: (row) => row === 0,
    still: 330,
    views: [{ kind: 'map' }],
  },
  'coman.column': {
    title: 'One ray for each column',
    line: 'Amber: ground that this column shows.',
    text: 'The ray starts at the bottom of the screen and walks to the horizon. Where the ground rises above it, pixels are stacked on the column until the ray looks over the top. Ground that stays below the ray is hidden and costs nothing. After 64 steps it takes double strides, since far hills are small.',
    music: 'No cues while it flies',
    views: [{ kind: 'ray' }],
  },
  'coman.color': {
    title: 'The height is the color',
    line: 'Violet is low, light blue is high.',
    text: 'There is no light and no texture. The height of the ground, a little less further away, is the color number, and the palette turns that into violet valleys and light blue tops. The screen has only 160 columns, drawn two pixels wide, and a new picture is ready every other frame.',
    music: 'Sinks from 30 rows before a marker',
    cue: (row) => row === 34,
    views: [
      { kind: 'palette', title: 'Colors from low ground to high', entries: [58, 62, 66, 70, 74, 78, 82, 86, 90, 94, 98, 102, 106, 110, 114] },
      { kind: 'map' },
    ],
  },
  'jelly.scroll': {
    title: 'In from below, without drawing',
    still: 45,
    line: 'The window moves, the picture waits.',
    text: 'The whole picture is already in memory, above the part you see. Moving the start address up brings it in, a little faster every frame until it slams into place.',
    music: 'Starts 7 rows before a marker',
    cue: (row) => row === 57,
    views: [{ kind: 'memory', title: 'Video memory, visible part outlined', stride: 80, rows: 800, aspect: '1 / 1' }],
  },
  'jelly.lines': {
    title: 'Jelly from two springs',
    still: 40,
    line: 'Squash it and it bulges.',
    text: 'Only the top and bottom edge move, like two weights joined by a spring. Every line between them shows whichever picture line fits, so the picture stretches and squashes with them. When it is squashed the lines get wider toward the middle, which is what makes it look like jelly.',
    music: 'Starts on row 4 after a marker',
    cue: (row) => row === 4,
    views: [{ kind: 'jelly' }],
  },
  'city.path': {
    title: 'A flight played from a recording',
    still: 420, // the white has to open first
    line: 'Only the changes are stored.',
    text: 'The flight was made in a 3D program and saved as changes: for every picture, how far each object and the camera moved and turned. Most changes fit in one byte, and what stands still takes none. The whole flight of 1,800 pictures is 77 KB. The graph shows the bytes read for each picture.',
    music: 'A new song starts, the flight at order 19',
    views: [{ kind: 'recording' }],
  },
  'city.scene': {
    title: 'Painted from far to near',
    line: 'Near things simply cover far ones.',
    text: 'Nothing works out what hides what. The objects are sorted by distance and painted starting with the furthest, so nearer ones cover them. Inside an object the sides have an order too, worked out in advance for eight directions. The pictures show the painting a third at a time.',
    music: 'No cues while it flies',
    views: [{ kind: 'painting' }],
  },
  'city.project': {
    title: 'Dividing by distance',
    line: 'Twice as far away, half the size.',
    text: 'Every corner is turned and moved to where it is as seen from the camera. Then its position across and up is divided by its distance, and that is its place on the screen. The map shows the same objects from above, with the camera at the bottom and what it sees between the lines.',
    music: 'No cues while it flies',
    views: [{ kind: 'above' }],
  },
  'city.sides': {
    title: 'Half of it is never drawn',
    line: 'Gray sides face away and are skipped.',
    text: 'Every side has a direction stored with it. If that points away from the camera, the side is on the back of a building and is left out before any of its pixels are drawn. The test is three multiplications. Sides that cross the edge of the screen are cut off there first.',
    music: 'No cues while it flies',
    views: [{ kind: 'outlines' }],
  },
  'city.light': {
    title: 'Light is one more direction',
    line: 'Facing the light means brighter.',
    text: 'The more a side faces the light, the higher its number in a row of up to 32 shades of its color. Flat sides get one shade. On the trees and the spaceship each corner has its own, and the filler blends between them, which makes a few flat pieces look round.',
    music: 'Ends when the recording does',
    views: [{ kind: 'shades' }, { kind: 'spectrum' }],
  },
  'endlogo.rows': {
    title: 'Pictures packed row by row',
    still: 300, // faded in
    line: 'Amber: one color, stored once.',
    text: 'A byte with its top bit clear is one pixel. With the bit set it is a count, and the next byte is the color to repeat. So a row of 320 pixels in one color takes 6 bytes. This picture shrinks from 125 KB to 45. Each row says how many bytes it has, so any row can be found by skipping the ones before.',
    music: 'Fades out 15 rows before a marker',
    cue: (row) => row === 49,
    views: [{ kind: 'packed' }],
  },
  'credits.split': {
    title: 'Two places in memory, one screen',
    still: 14, // on the way in
    line: 'The names rise, but nothing moves in memory.',
    text: 'The picture and the names are drawn once, in different places in video memory. The VGA can start over from address 0 at any line of the screen, so the picture is above that line and the names are below. Raising the line by one makes the names rise by one. No pixel is copied.',
    music: 'No cues; 21 screens of five seconds',
    views: [{ kind: 'halves' }],
  },
  'credits.slide': {
    title: 'In slowing down, out speeding up',
    still: 14,
    line: 'One number moves the picture and the names.',
    text: 'On the way in, the distance left shrinks by a thirteenth every frame: fast at first, then ever slower. On the way out the speed grows by the same amount each frame, like something falling. The start address moves the picture 4 pixels at a time, and panning does the rest. Panning is off below the split, or the names would shake.',
    music: 'No cues; 21 screens of five seconds',
    views: [{ kind: 'ease' }, { kind: 'halves' }],
  },
  'credits.lines': {
    title: 'Half of every letter is missing',
    still: 150,
    line: 'Every other line of the names is off screen.',
    text: 'Rows in memory are 640 pixels long here, so that the picture has room to slide. But the function that draws a pixel counts 320 to a row. Every second line of a letter therefore lands 320 pixels to the right, where it is never seen. The picture allows for it by using every second line only. The names look a bit coarse instead.',
    music: 'No cues; 21 screens of five seconds',
    views: [{ kind: 'hiddenlines' }, { kind: 'halves' }],
  },
  'greetings.ring': {
    title: 'Endless text in a small memory',
    still: 1100, // the text has filled the screen
    line: 'Every new line is written twice.',
    text: 'The screen is 640 by 400 now, and moves up one line at a time. Memory holds only two screens, so the text goes around in a ring of 401 lines. Each new line is written to both copies. Whatever the window covers is then in one piece, and when it reaches the end it can jump back without anyone noticing.',
    music: 'No cues; the song runs out and loops',
    views: [{ kind: 'ring' }],
  },
  'greetings.planes': {
    title: 'One line of letters at a time',
    still: 206, // halfway through a line of letters
    line: 'Two planes make three shades of gray.',
    text: 'Each step draws just one line of the letters, 640 pixels in 80 bytes per plane. The rest is already on screen. A letter pixel is a number from 0 to 3: its lower bit goes to one plane and its upper bit to the other. The two darker shades smooth the edges. The published source has an older font; this is the one from the released program.',
    music: 'No cues; the song runs out and loops',
    views: [{ kind: 'scanline' }, { kind: 'ring' }],
  },
  'greetings.script': {
    title: 'A text file with two commands',
    line: 'A plain text file says what comes next.',
    text: 'The greetings come from a plain text file, so they could be edited without touching the program. A line that starts with [ and a number is a gap that many screen lines high, and % ends the demo. Neither is in the published source, which is older; they were found in the released program. A gap with one digit, like [8, reads the end of the line as the second digit and comes out as 42.',
    music: 'No cues; the song runs out and loops',
    views: [{ kind: 'script' }],
  },
  'greetings.loader': {
    title: 'One demo, nineteen programs',
    line: 'Each part you saw was a program of its own.',
    text: 'Several people wrote the parts, in C, assembler and Pascal. Each is a separate program, and a loader starts them one after another. The loader also plays the music and answers questions such as "which row are we on?", which is how the parts stay in time. They only have to agree on what is left on screen. Here every part is a function that runs until the next frame.',
    music: 'The loader fades the music when this ends',
    views: [{ kind: 'programs' }],
  },
};
