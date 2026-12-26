// The two code excerpts for a phase. Ours is cut out of the running source at
// build time, between "// @code <id>" and "// @end", so it cannot go stale.

import alkuSource from '../parts/alku/index.ts?raw';
import boomSource from '../parts/boom/index.ts?raw';
import citySource from '../parts/city/index.ts?raw';
import comanSource from '../parts/coman/index.ts?raw';
import creditsSource from '../parts/credits/index.ts?raw';
import cubeSource from '../parts/cube/index.ts?raw';
import dotsSource from '../parts/dots/index.ts?raw';
import endlogoSource from '../parts/endlogo/index.ts?raw';
import forestSource from '../parts/forest/index.ts?raw';
import glenzSource from '../parts/glenz/index.ts?raw';
import greetingsSource from '../parts/greetings/index.ts?raw';
import jellySource from '../parts/jelly/index.ts?raw';
import lensSource from '../parts/lens/index.ts?raw';
import panicSource from '../parts/panic/index.ts?raw';
import plasmaSource from '../parts/plasma/index.ts?raw';
import copperSource from '../parts/plasma/copper.ts?raw';
import pictureSource from '../parts/techno/data.ts?raw';
import technoSource from '../parts/techno/index.ts?raw';
import titleSource from '../parts/title/index.ts?raw';
import tunnelSource from '../parts/tunnel/index.ts?raw';
import waterSource from '../parts/water/index.ts?raw';
import runnerSource from '../core/runner.ts?raw';
import engineSource from '../visu/engine.ts?raw';
import sceneSource from '../visu/scene.ts?raw';
import showSource from '../visu/show.ts?raw';
import shipsSource from '../parts/ships/index.ts?raw';
import original from './original.json';

export interface Excerpt {
  file: string;
  text: string;
}

/** Part id to its source files. */
const OURS: Record<string, [string, string][]> = {
  title: [['src/parts/title/index.ts', titleSource]],
  glenz: [['src/parts/glenz/index.ts', glenzSource]],
  tunnel: [['src/parts/tunnel/index.ts', tunnelSource]],
  techno: [['src/parts/techno/index.ts', technoSource]],
  panic: [['src/parts/panic/index.ts', panicSource]],
  lens: [['src/parts/lens/index.ts', lensSource]],
  plasma: [
    ['src/parts/plasma/index.ts', plasmaSource],
    ['src/parts/plasma/copper.ts', copperSource],
  ],
  cube: [['src/parts/cube/index.ts', cubeSource]],
  dots: [['src/parts/dots/index.ts', dotsSource]],
  water: [['src/parts/water/index.ts', waterSource]],
  coman: [['src/parts/coman/index.ts', comanSource]],
  city: [
    ['src/parts/city/index.ts', citySource],
    ['src/visu/engine.ts', engineSource],
    ['src/visu/scene.ts', sceneSource],
    ['src/visu/show.ts', showSource],
  ],
  alku: [['src/parts/alku/index.ts', alkuSource]],
  ships: [['src/parts/ships/index.ts', shipsSource]],
  boom: [['src/parts/boom/index.ts', boomSource]],
  jelly: [['src/parts/jelly/index.ts', jellySource]],
  forest: [['src/parts/forest/index.ts', forestSource]],
  endlogo: [
    ['src/parts/endlogo/index.ts', endlogoSource],
    ['src/parts/techno/data.ts', pictureSource],
  ],
  credits: [['src/parts/credits/index.ts', creditsSource]],
  greetings: [
    ['src/parts/greetings/index.ts', greetingsSource],
    ['src/core/runner.ts', runnerSource],
  ],
};

export function originalCode(phase: string): Excerpt | null {
  return (original as Record<string, Excerpt>)[phase] ?? null;
}

export function ourCode(phase: string): Excerpt | null {
  const found = (OURS[phase.split('.')[0]] ?? [])
    .map(([file, source]) => ({ file, blocks: cutBlocks(source, phase) }))
    .filter((f) => f.blocks.length);
  if (!found.length) return null;
  const files = found.map((f, i) => (i ? f.file.split('/').at(-1) : f.file));
  return { file: files.join(', '), text: found.flatMap((f) => f.blocks).join('\n\n') };
}

function cutBlocks(source: string, phase: string): string[] {
  const blocks: string[] = [];
  let block: string[] | null = null;
  for (const line of source.split('\n')) {
    const mark = line.match(/^\s*\/\/ @(code|end)\s*(\S*)/);
    if (mark) {
      if (block) blocks.push(dedent(block));
      block = mark[1] === 'code' && mark[2] === phase ? [] : null;
    } else if (block && !/dis\.mark|probe\.|trackZ/.test(line)) {
      block.push(line); // bookkeeping for the explanation views is left out
    }
  }
  return blocks;
}

function dedent(lines: string[]): string {
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.search(/\S/)));
  return lines.map((l) => l.slice(indent)).join('\n');
}
