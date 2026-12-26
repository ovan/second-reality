import type { FilmProbe } from '../parts/boom';
import type { ComanProbe } from '../parts/coman';
import type { CreditsProbe } from '../parts/credits';
import type { CubeProbe } from '../parts/cube';
import type { DotsProbe } from '../parts/dots';
import type { GlenzProbe } from '../parts/glenz';
import type { GreetingsProbe } from '../parts/greetings';
import type { JellyProbe } from '../parts/jelly';
import type { LensProbe, RotoProbe } from '../parts/lens';
import type { PlasmaProbe } from '../parts/plasma';
import type { PackedRows } from '../parts/techno/data';
import type { SceneProbe } from '../visu/show';
import type { Music } from './music';
import { FRAME_RATE } from './vga';

/** Order * 256 + row. */
const SYNC_POINTS = [0x200, 0x300, 0x32f, 0x42f, 0x52f, 0x62f, 0x72f, 0x82f, 0x900, 0xd00];

/** Text scrolled through address tables: the flat text, the three tables, the one drawn last, a column to follow. */
export interface ScrollProbe {
  text: Uint8Array;
  pos: Uint16Array[];
  third: number;
  column: number;
}

/** Part internals that the explanation views draw. Never read by parts. */
export interface Probe {
  tunnel: { x: Int16Array; color: Uint8Array; trackZ: number; trackDots: Uint16Array } | null;
  /** Edge pixels of the current shape, 320x200. */
  edges: Uint8Array | null;
  /** Plane holding this frame's image, and the age step between planes. */
  newestPlane: number;
  echoFrames: number;
  /** The picture, and how far the two edges are on each line (x * 64). */
  curtain: { back: Uint8Array; left: Int16Array; right: Int16Array } | null;
  lens: LensProbe | null;
  roto: RotoProbe | null;
  plasma: PlasmaProbe | null;
  cube: CubeProbe | null;
  forest: ScrollProbe | null;
  water: ScrollProbe | null;
  dots: DotsProbe | null;
  glenz: GlenzProbe | null;
  coman: ComanProbe | null;
  jelly: JellyProbe | null;
  scene: SceneProbe | null;
  film: FilmProbe | null;
  packed: PackedRows | null;
  credits: CreditsProbe | null;
  greetings: GreetingsProbe | null;
}

// The "Demo Interrupt Server" API (reference/SecondReality/DIS/DIS.H) that
// every original part used for timing. Keeping the same calls lets the parts
// be ported nearly line by line.
export class Dis {
  /**
   * Music frame counter (_np_zframe), settable by parts. It counts the music
   * player's ticks, not video frames: tempo * 0.4 per second, 52 Hz in MUSIC1.
   */
  private mframe = 0;
  exitRequested = false;
  /**
   * While seeking, how many more frames are run after this one before the frame
   * that will be seen; otherwise 0. A part may skip drawing frames that leave
   * no trace by then.
   */
  replaying = 0;

  // Not in the original: what the explanation panel follows.
  phase = '';
  readonly probe: Probe = {
    tunnel: null, edges: null, newestPlane: 0, echoFrames: 8, forest: null, curtain: null, lens: null, roto: null,
    plasma: null, cube: null, water: null, dots: null, glenz: null, coman: null, jelly: null,
    scene: null, film: null, packed: null, credits: null, greetings: null,
  };

  constructor(private readonly music: Music) {}

  /** Called by the runner once per 70 Hz frame. */
  frame(): void {
    this.mframe += this.music.tickRate / FRAME_RATE;
  }

  /** Copies the timing state and returns a function that puts it back. */
  save(): () => void {
    const { mframe, phase } = this;
    return () => {
      this.mframe = mframe;
      this.phase = phase;
    };
  }

  /** Announces which phase of a part is running (ids are in explain/notes.ts). */
  mark(phase: string): void {
    this.phase = phase;
  }

  /** dis_partstart(): clears the exit key, so Esc skips one part at a time. */
  partstart(): void {
    this.exitRequested = false;
  }

  exit(): boolean {
    return this.exitRequested;
  }

  musrow(): number {
    return this.music.row;
  }

  musorder(): number {
    return this.music.order;
  }

  /**
   * Rows relative to the nearest "+++" order marker, -32..31: counts up to 0
   * at the end of the pattern before a marker, and on from 0 in the pattern
   * after it (muscode_6 in DIS/DISINT.ASM).
   */
  musplus(): number {
    const row = this.music.row;
    let z = this.music.zplus;
    if (z === 3) z = row > 32 ? 1 : 2;
    if (z === 1) return Math.max(row - 64, -32);
    if (z === 2) return row < 32 ? row : -32;
    return -32;
  }

  /**
   * dis_sync(): how many of ten positions in the intro's music have been passed
   * (ordersync1 in DIS/DISINT.ASM). They are the cues of the opening titles.
   */
  sync(): number {
    const now = this.music.order * 256 + this.music.row;
    return SYNC_POINTS.filter((p) => now > p).length;
  }

  getmframe(): number {
    return Math.floor(this.mframe);
  }

  setmframe(frame: number): void {
    this.mframe = frame;
  }
}
