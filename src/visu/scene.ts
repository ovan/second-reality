// Scenes for the 3D engine: the object files and the recorded animation.
// Ported from reference/SecondReality/VISU/VISU.C (vis_loadobject) and the
// animation reader in VISU/C/U2E.C.

/** Rotation (1.0 = 16384), by rows, and position. */
export interface Matrix {
  m: number[];
  x: number;
  y: number;
  z: number;
}

export interface Shape {
  name: string;
  /** Corners: x, y, z of each. */
  vertices: Int32Array;
  /** The normal of each corner, for smooth shading. */
  vertexNormals: Int16Array;
  /** Directions of sides, then of corners: x, y, z of each. */
  normals: Int16Array;
  /** Side records, found by byte offset. */
  polygons: DataView;
  /**
   * Orders to draw the sides in, worked out in advance for looking from
   * different directions, each with the corner to recognize it by. The first is
   * unsorted, with a corner in the middle of the object.
   */
  orders: { vertex: number; polygons: number[] }[];
}

export interface SceneObject {
  shape: Shape;
  /** Where the animation has put it. */
  place: Matrix;
  on: boolean;
}

const zero = (): Matrix => ({ m: new Array(9).fill(0), x: 0, y: 0, z: 0 });

function readShape(view: DataView): Shape {
  const shape = { name: '', orders: [] as Shape['orders'] } as Shape;
  const text = (at: number, n: number) => String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + at, n));
  for (let at = 0; ; ) {
    const type = text(at, 4);
    if (type === 'END ') return shape;
    const length = view.getInt32(at + 4, true);
    const d = at + 8;
    const word = (i: number) => view.getInt16(d + i * 2, true);
    if (type === 'NAME') {
      shape.name = text(d, length).split('\0')[0];
    } else if (type === 'VERT') {
      const n = word(0);
      shape.vertices = Int32Array.from({ length: n * 3 }, (_, i) =>
        view.getInt32(d + 4 + Math.floor(i / 3) * 16 + (i % 3) * 4, true));
      shape.vertexNormals = Int16Array.from({ length: n }, (_, i) => view.getInt16(d + 4 + i * 16 + 12, true));
    } else if (type === 'NORM') {
      shape.normals = Int16Array.from({ length: word(0) * 3 }, (_, i) => word(2 + Math.floor(i / 3) * 4 + (i % 3)));
    } else if (type === 'POLY') {
      shape.polygons = new DataView(view.buffer, view.byteOffset + d, length);
    } else if (type.startsWith('ORD')) {
      const polygons: number[] = [];
      for (let i = 2; word(i) !== 0; i++) polygons.push(word(i) & 0xffff);
      const order = { vertex: word(1), polygons };
      if (type[3] === '0') shape.orders[0] = order;
      else shape.orders[Math.max(1, shape.orders.length)] = order;
    }
    at = d + length;
  }
}

/** The files of a scene, which stay the same while it plays. */
export class SceneData {
  /** 256 colors. */
  readonly palette: Uint8Array;
  readonly shapes: Shape[] = [];
  readonly animation: Uint8Array;

  constructor(main: ArrayBuffer, objects: ArrayBuffer, animation: ArrayBuffer) {
    this.palette = new Uint8Array(main, 16, 768);
    this.animation = new Uint8Array(animation);
    const files: Shape[] = [];
    for (let at = 0; at < objects.byteLength; ) {
      const length = new DataView(objects).getInt32(at, true);
      files.push(readShape(new DataView(objects, at + 4, length)));
      at += 4 + length;
    }
    // Object 0 is the camera. Some of the others share a file.
    const view = new DataView(main);
    const list = view.getInt32(4, true);
    const count = view.getInt16(list, true);
    for (let i = 1; i < count; i++) this.shapes.push(files[view.getInt16(list + i * 2, true) - 1]);
  }
}

/** A scene while it plays: reads the animation one frame at a time. */
export class Scene {
  readonly camera = zero();
  /** All objects but the camera. */
  readonly objects: SceneObject[];
  /** Field of view, 65536 for a full turn. */
  fov = 0;
  /** Bytes read so far. */
  at = 0;
  ended = false;

  constructor(private readonly data: SceneData) {
    this.objects = data.shapes.map((shape) => ({ shape, place: zero(), on: false }));
  }

  /** Applies the changes of one frame. */
  step(): void {
    const s = this.data.animation;
    let num = 0;
    for (;;) {
      let a = s[this.at++];
      if (a === 0xff) {
        a = s[this.at++];
        if (a <= 0x7f) {
          this.fov = a << 8;
          return;
        }
        if (a === 0xff) {
          this.ended = true;
          return;
        }
      }
      // Which object, and whether it appears or disappears.
      if ((a & 0xc0) === 0xc0) {
        num = (a & 0x3f) << 4;
        a = s[this.at++];
      }
      num = (num & 0xff0) | (a & 0xf);
      const object = this.objects[num - 1]; // none for the camera, number 0
      if (object && (a & 0xc0) === 0x80) object.on = true;
      if (object && (a & 0xc0) === 0x40) object.on = false;

      // Flags say which values changed, and how many bytes each change takes.
      let flags = 0;
      for (let i = 0; i < (a >> 4 & 3); i++) flags |= s[this.at++] << (8 * i);
      const r = object?.place ?? this.camera;
      // @code city.path
      r.x += this.change(flags);
      r.y += this.change(flags >> 2);
      r.z += this.change(flags >> 4);
      const size = flags & 0x40 ? 2 : 1;
      for (let i = 0; i < 9; i++) if (flags & (0x80 << i)) r.m[i] += this.change(size);
      // @end
    }
  }

  /** lsget: a signed number of 0, 1, 2 or 4 bytes. */
  private change(size: number): number {
    const s = this.data.animation;
    const bytes = [0, 1, 2, 4][size & 3];
    let value = 0;
    for (let i = 0; i < bytes; i++) value |= s[this.at++] << (8 * i);
    const unused = 32 - bytes * 8;
    return bytes ? (value << unused) >> unused : 0;
  }
}
