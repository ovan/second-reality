import { Engine, locate, seenFrom, type Report, type Target } from './engine';
import type { Scene } from './scene';

/** What the explanation views of a 3D part draw. */
export interface SceneProbe {
  palette: Uint8Array;
  report: Report;
  /** The objects of the last picture, the furthest first. */
  objects: { name: string; middle: { x: number; y: number; z: number }; depth: number }[];
  /** Bytes read from the recording up to each picture. */
  bytes: number[];
  picture: number;
  pictures: number;
}

/** Draws all objects of a scene, given a rule for which distance to sort by. */
export function drawScene(
  engine: Engine,
  scene: Scene,
  target: Target,
  probe: SceneProbe,
  sortBy: (name: string, depth: number) => number = (_, depth) => depth,
): void {
  probe.report.drawn = [];
  probe.report.hidden = [];
  engine.report = probe.report;
  engine.setView(scene.fov);
  const visible = scene.objects.filter((o) => o.on).map((o) => {
    const seen = seenFrom(scene.camera, o.place);
    const middle = locate(o.shape, o.shape.orders[0].vertex, seen);
    const name = o.shape.name.slice(1, -1); // it is stored in quotes
    return { shape: o.shape, name, seen, middle, depth: sortBy(name, middle.z) };
  });
  // @code city.scene
  visible.sort((a, b) => b.depth - a.depth); // the furthest first
  visible.forEach((o, i) => engine.draw(o.shape, o.seen, target, i));
  // @end
  probe.objects = visible;
}
