import type { Part } from './core/runner';
import { alku } from './parts/alku';
import { boom } from './parts/boom';
import { city } from './parts/city';
import { coman } from './parts/coman';
import { credits } from './parts/credits';
import { cube } from './parts/cube';
import { dots } from './parts/dots';
import { endlogo } from './parts/endlogo';
import { forest } from './parts/forest';
import { glenz } from './parts/glenz';
import { greetings } from './parts/greetings';
import { jelly } from './parts/jelly';
import { lensPart } from './parts/lens';
import { panic } from './parts/panic';
import { plasma } from './parts/plasma';
import { ships } from './parts/ships';
import { techno } from './parts/techno';
import { title } from './parts/title';
import { tunnel } from './parts/tunnel';
import { water } from './parts/water';

// The parts in demo order, with the music position each one starts from when
// it is the first to play. In sequence they start when the previous part ends.
//  - Titles, ships and explosion: the intro, to the first half of MUSIC0.
//  - Title picture: follows the explosion, which ends in order 13.
//  - Glenz: starts MUSIC1, and wipes the title away 19 rows before the marker
//    at order 3.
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
//  - End logo: follows the city, and fades out 15 rows before the marker at
//    order 27.
//  - Credits, greetings: play on from there without cues. The song runs out
//    during the greetings and goes back to order 33.
interface TimelineEntry {
  id: string;
  part: Part;
  order: number;
  row: number;
  song: string;
}

/** The intro plays to the first half of MUSIC0, the ending to the second. */
export const SONGS = ['music0', 'music1', 'ending'];
export const TIMELINE: TimelineEntry[] = [
  { id: 'alku', part: alku, order: 0, row: 0, song: 'music0' },
  { id: 'ships', part: ships, order: 11, row: 40, song: 'music0' },
  { id: 'boom', part: boom, order: 13, row: 0, song: 'music0' },
  { id: 'title', part: title, order: 13, row: 20, song: 'music0' },
  { id: 'glenz', part: glenz, order: 2, row: 44, song: 'music1' },
  { id: 'tunnel', part: tunnel, order: 13, row: 49, song: 'music1' },
  { id: 'techno', part: techno, order: 18, row: 56, song: 'music1' },
  { id: 'panic', part: panic, order: 37, row: 56, song: 'music1' },
  { id: 'forest', part: forest, order: 42, row: 0, song: 'music1' },
  { id: 'lens', part: lensPart, order: 45, row: 60, song: 'music1' },
  { id: 'plasma', part: plasma, order: 62, row: 0, song: 'music1' },
  { id: 'cube', part: cube, order: 68, row: 12, song: 'music1' },
  { id: 'dots', part: dots, order: 75, row: 60, song: 'music1' },
  { id: 'water', part: water, order: 88, row: 0, song: 'music1' },
  { id: 'coman', part: coman, order: 92, row: 62, song: 'music1' },
  { id: 'jelly', part: jelly, order: 96, row: 57, song: 'music1' },
  { id: 'city', part: city, order: 18, row: 0, song: 'ending' },
  { id: 'endlogo', part: endlogo, order: 25, row: 38, song: 'ending' },
  { id: 'credits', part: credits, order: 26, row: 56, song: 'ending' },
  { id: 'greetings', part: greetings, order: 43, row: 61, song: 'ending' },
];
