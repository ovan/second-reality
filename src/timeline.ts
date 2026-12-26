import type { Part } from './core/runner';
import { city } from './parts/city';
import { coman } from './parts/coman';
import { cube } from './parts/cube';
import { dots } from './parts/dots';
import { forest } from './parts/forest';
import { glenz } from './parts/glenz';
import { jelly } from './parts/jelly';
import { lensPart } from './parts/lens';
import { panic } from './parts/panic';
import { plasma } from './parts/plasma';
import { techno } from './parts/techno';
import { title } from './parts/title';
import { tunnel } from './parts/tunnel';
import { water } from './parts/water';

// The parts in demo order, with the MUSIC1 position each one starts from when
// it is the first to play. In sequence they start when the previous part ends.
//  - Title: ends the intro, which has its own music; MUSIC1 starts after it.
//    Until the intro is ported it plays over the start of MUSIC1.
//  - Glenz: wipes the title away 19 rows before the marker at order 3.
//  - Tunnel: Glenz ends 15 rows before the "+++" marker at order 14.
//  - Techno: waits for the marker at order 19 (musplus -4, order 18 row 60).
//  - Panic: Techno holds its last picture until just before order 38.
//  - Forest: the loader starts it at the marker before order 42.
//  - Lens: starts when Forest has faded out, 4 rows before the next marker.
//  - Plasma: waits for the marker before order 62.
//  - Cube: starts 13 rows after the marker before order 68.
//  - Dots: starts when the cube ends, 4 rows before the marker at order 76.
//  - Water: waits for the marker before order 88.
//  - Coman: waits for the marker before order 93.
//  - Jelly: comes in 7 rows before the marker at order 97.
//  - City: starts the second song when the jelly picture is done.
interface TimelineEntry {
  id: string;
  part: Part;
  order: number;
  row: number;
  /** The song it plays to, if not the first one. */
  song?: string;
}

/** The ending has the second half of MUSIC0. */
export const SONGS = ['music1', 'ending'];
export const TIMELINE: TimelineEntry[] = [
  { id: 'title', part: title, order: 0, row: 0 },
  { id: 'glenz', part: glenz, order: 2, row: 44 },
  { id: 'tunnel', part: tunnel, order: 13, row: 49 },
  { id: 'techno', part: techno, order: 18, row: 56 },
  { id: 'panic', part: panic, order: 37, row: 56 },
  { id: 'forest', part: forest, order: 42, row: 0 },
  { id: 'lens', part: lensPart, order: 45, row: 60 },
  { id: 'plasma', part: plasma, order: 62, row: 0 },
  { id: 'cube', part: cube, order: 68, row: 12 },
  { id: 'dots', part: dots, order: 75, row: 60 },
  { id: 'water', part: water, order: 88, row: 0 },
  { id: 'coman', part: coman, order: 92, row: 62 },
  { id: 'jelly', part: jelly, order: 96, row: 57 },
  { id: 'city', part: city, order: 18, row: 0, song: 'ending' },
];
