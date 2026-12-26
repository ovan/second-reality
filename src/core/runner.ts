import type { Dis } from './dis';
import type { Music } from './music';
import { FRAME_RATE, type Vga } from './vga';

/**
 * A part is a generator: each `yield` is one dis_waitb(), i.e. "wait for the
 * next vertical retrace". The value sent back is the number of frames that
 * passed, which is always 1 here because the runner steps every frame.
 */
export type PartRun = Generator<void, void, number>;

export interface Part {
  name: string;
  load(): Promise<void>;
  /**
   * Sets up the screen the previous part would have left behind. Only called
   * when playback starts at this part; normally parts inherit the VGA as is.
   */
  prepare?(vga: Vga): void;
  run(dis: Dis, vga: Vga): PartRun;
}

interface Checkpoint {
  frame: number;
  index: number;
  restore: () => void;
}

/**
 * Steps a list of parts, one after another, in 70 Hz frames.
 *
 * Everything a part sees depends only on the frame number, so any frame can be
 * reached again by replaying. seek() replays from the start of the part, whose
 * screen is saved on entry; a whole part takes a fraction of a second.
 */
export class Runner {
  frame = 0;
  private parts: Part[] = [];
  private index = 0;
  private run: PartRun | null = null;
  private startTime = 0;
  private checkpoints: Checkpoint[] = [];
  /** Frames at which a part was skipped, so replays skip it there too. */
  private skips = new Set<number>();
  /** Where each phase announced with dis.mark() began, up to this frame. */
  private sections: { frame: number; phase: string }[] = [];

  constructor(
    private readonly music: Music,
    private readonly dis: Dis,
    private readonly vga: Vga,
  ) {}

  /** The part now playing, or null when the list has finished. */
  get part(): Part | null {
    return this.parts[this.index] ?? null;
  }

  /** The song time of the current frame. */
  get time(): number {
    return this.startTime + this.frame / FRAME_RATE;
  }

  start(parts: Part[], startTime: number): void {
    this.parts = parts;
    this.startTime = startTime;
    this.frame = 0;
    this.checkpoints = [];
    this.skips.clear();
    this.sections = [];
    this.dis.phase = '';
    this.music.setTime(startTime);
    parts[0]?.prepare?.(this.vga);
    this.enter(0);
  }

  /** Runs every frame due by a song time. */
  update(songTime: number): void {
    const due = Math.floor((songTime - this.startTime) * FRAME_RATE);
    while (this.frame < due && this.run) this.step();
  }

  /** Ends the current part on the next frame. */
  skipPart(): void {
    this.skips.add(this.frame + 1);
  }

  /** Goes to any frame, backward or forward, stopping short of the end. */
  seek(target: number): void {
    const frame = Math.max(target, 0);
    if (frame < this.frame) {
      for (const f of this.skips) if (f > frame) this.skips.delete(f);
      while (this.checkpoints.length > 1 && this.checkpoints.at(-1)!.frame > frame) this.checkpoints.pop();
      const from = this.checkpoints.pop()!;
      from.restore();
      this.frame = from.frame;
      this.sections = this.sections.filter((s) => s.frame < from.frame); // the replay adds the rest
      this.music.setTime(this.time);
      this.enter(from.index);
      if (this.frame > 0) this.runFrame(); // the part was entered during this frame
    }
    while (this.frame < frame && this.run) {
      this.dis.replaying = this.frame + 1 < frame;
      this.step();
    }
    this.dis.replaying = false;
    if (!this.run) this.seek(this.frame - 1);
  }

  /** Goes to the start of the next phase (1) or the previous one (-1). */
  seekSection(direction: 1 | -1): void {
    if (direction < 0) {
      const target = this.sections.at(-2) ?? this.sections[0];
      if (target) this.seek(target.frame);
      return;
    }
    const from = this.frame;
    const count = this.sections.length;
    while (this.run && this.sections.length === count) this.step();
    if (!this.run) this.seek(from); // already in the last one
  }

  private step(): void {
    this.frame++;
    this.music.setTime(this.time);
    this.dis.frame();
    if (this.skips.has(this.frame)) this.dis.exitRequested = true;
    this.runFrame();
  }

  /** Runs the part to its next frame. If it ends, the next one starts at once. */
  private runFrame(): void {
    while (this.run?.next(1).done) this.enter(this.index + 1);
    const { phase } = this.dis;
    if (this.run && phase && phase !== this.sections.at(-1)?.phase) this.sections.push({ frame: this.frame, phase });
  }

  private enter(index: number): void {
    const vga = this.vga.save();
    const dis = this.dis.save();
    this.checkpoints.push({ frame: this.frame, index, restore: () => (vga(), dis()) });
    this.index = index;
    this.dis.partstart();
    this.run = this.part?.run(this.dis, this.vga) ?? null;
  }
}
