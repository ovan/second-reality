// Music playback: libopenmpt (via chiptune3) in an AudioWorklet.
//
// The demo syncs to the order and row. Those are looked up from the song time
// in a table (tools/music-timeline.mjs) rather than reported by the worklet,
// so a given frame always sees the same music position. now() says what time
// the audio has reached.

import { FRAME_RATE } from './vga';

interface ChiptunePlayer {
  gain: GainNode;
  onInitialized(handler: () => void): void;
  onProgress(handler: (p: { pos: number; order: number; pattern: number; row: number }) => void): void;
  onError(handler: (e: unknown) => void): void;
  play(buffer: ArrayBuffer): void;
  stop(): void;
  setOrderRow(order: number, row: number): void;
}

/** Sync data written by tools/convert-music.mjs. */
export interface SyncTable {
  initialTempo: number;
  /** Order in the original file that this song starts with. */
  firstOrder: number;
  orders: number[];
  orderZplus: { order: number; pattern: number; zplus: number }[];
}

interface Song {
  firstOrder: number;
  data: ArrayBuffer;
  /** [seconds, order, row] for every row, in playing order. */
  rows: [number, number, number][];
  tickRate: number;
  zplusByOrder: Map<number, number>;
}

export class Music {
  order = 0;
  row = 0;
  private readonly songs = new Map<string, Song>();
  /** The song that order and row refer to. The audio follows on seek(). */
  private song: Song | null = null;
  private audible: Song | null = null;
  private seekTime = 0;
  /** How much later than the player's own clock says: it starts over when a song loops. */
  private lap = 0;
  private stopping = 0;
  /** Audio context time of the last seek. */
  private seekedAt = 0;
  /** Song time minus audio context time, or null until the audio is running. */
  private offset: number | null = null;

  private constructor(
    readonly ctx: AudioContext,
    private readonly player: ChiptunePlayer,
  ) {
    player.onProgress((p) => {
      // Skip reports from before a seek: the audio cannot be behind the target,
      // nor further past it than the time since.
      const pos = p.pos + this.lap;
      const past = pos - this.seekTime;
      if (this.offset === null && (past < -0.05 || past > ctx.currentTime - this.seekedAt + 0.05)) return;
      // Messages only ever arrive late, so the largest offset is the best one.
      this.offset = Math.max(this.offset ?? -Infinity, pos - ctx.currentTime);
    });
    player.onError((e) => console.error('music error', e));
  }

  static async create(ctx: AudioContext): Promise<Music> {
    const url = `${import.meta.env.BASE_URL}vendor/chiptune3/chiptune3.js`;
    const mod = await import(/* @vite-ignore */ new URL(url, location.href).href);
    const player: ChiptunePlayer = new mod.ChiptuneJsPlayer({ context: ctx, repeatCount: -1 });
    await new Promise<void>((resolve) => player.onInitialized(resolve));
    player.gain.connect(ctx.destination);
    return new Music(ctx, player);
  }

  /** Loads a song, e.g. 'music1', and selects it if it is the first. */
  async load(name: string): Promise<void> {
    const base = `${import.meta.env.BASE_URL}music/${name}`;
    const get = async (url: string) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r;
    };
    const [data, sync, timeline] = await Promise.all([
      get(`${base}.s3m`).then((r) => r.arrayBuffer()),
      get(`${base}.sync.json`).then((r) => r.json() as Promise<SyncTable>),
      get(`${base}.rows.json`).then((r) => r.json() as Promise<{ rows: Song['rows'] }>),
    ]);
    const song: Song = {
      data,
      firstOrder: sync.firstOrder,
      rows: timeline.rows,
      tickRate: sync.initialTempo * 0.4,
      zplusByOrder: new Map(sync.orderZplus.map((o) => [o.order, o.zplus])),
    };
    this.songs.set(name, song);
    this.song ??= song;
  }

  /** Changes to another loaded song. */
  select(name: string): void {
    const song = this.songs.get(name);
    if (!song) throw new Error(`music: ${name} is not loaded`);
    this.song = song;
  }

  /** Remembers the selected song and returns a function that puts it back. */
  save(): () => void {
    const { song } = this;
    return () => {
      this.song = song;
    };
  }

  /** Whether the audio still plays another song than the selected one. */
  get outdated(): boolean {
    return this.audible !== this.song;
  }

  /** Player ticks per second. Neither song has tempo commands, so it is constant. */
  get tickRate(): number {
    return this.song?.tickRate ?? 50;
  }

  /** The song time at which an order and row plays. */
  timeOf(order: number, row: number): number {
    const found = this.song?.rows.find((r) => r[1] === order && r[2] === row);
    if (!found) throw new Error(`no order ${order}, row ${row} in this song`);
    return found[0];
  }

  /** Sets order and row to what plays at a song time. Does not touch the audio. */
  setTime(seconds: number): void {
    const [, order, row] = this.rowAt(seconds);
    this.order = order;
    this.row = row;
  }

  /** Starts the audio of the selected song at a song time. */
  play(seconds: number): void {
    this.audible = null;
    this.seek(seconds);
  }

  /**
   * Moves the audio to the row nearest a song time (rows are 58 ms apart), and
   * to the selected song if that has changed.
   */
  seek(seconds: number): void {
    if (!this.song) throw new Error('music: load() first');
    clearTimeout(this.stopping);
    this.player.gain.gain.cancelScheduledValues(0).setValueAtTime(1, this.ctx.currentTime);
    if (this.outdated) this.player.play(this.song.data);
    this.audible = this.song;
    const [time, order, row] = this.rowAt(seconds + 0.029);
    this.seekTime = time;
    this.lap = time - this.timeOf(order, row);
    this.seekedAt = this.ctx.currentTime;
    this.offset = null;
    this.player.setOrderRow(order - this.song.firstOrder, row);
  }

  /** The song time the audio has reached, or null if it has not started yet. */
  now(): number | null {
    return this.offset === null ? null : this.ctx.currentTime + this.offset;
  }

  private rowAt(seconds: number): [number, number, number] {
    const rows = this.song?.rows ?? [[0, 0, 0]];
    let lo = 0;
    let hi = rows.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (rows[mid][0] <= seconds) lo = mid;
      else hi = mid - 1;
    }
    return rows[lo];
  }

  /** Fades out in 64 frames, as the loader does (fademusic in MAIN/U2.ASM). */
  stop(): void {
    const { gain } = this.player.gain;
    const seconds = 64 / FRAME_RATE;
    gain.setValueAtTime(1, this.ctx.currentTime);
    gain.linearRampToValueAtTime(0, this.ctx.currentTime + seconds);
    clearTimeout(this.stopping);
    this.stopping = window.setTimeout(() => this.player.stop(), seconds * 1000 + 50);
  }

  /**
   * The STMIK player's _np_zplus for the current order: bit 1 when a "+++"
   * marker precedes this order in the order list, bit 0 when one follows it.
   */
  get zplus(): number {
    return this.song?.zplusByOrder.get(this.order) ?? 0;
  }
}
