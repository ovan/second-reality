# Second Reality in the browser

A port of Future Crew's Second Reality (1993) to the browser, written to stay
close to the original code (released into the public domain in 2013).

**Watch it: https://ovan.github.io/second-reality/**

## Why

Second Reality won the PC demo competition at Assembly '93. I first saw it a year
later, at Assembly '94. I was 12, and a friend had dragged me along for company.
It inspired me thoroughly, and is no small part of why I got into the demoscene
and programming, went on to study computer science, and made building software my
career.

I wanted to finally learn how the magic worked: how this was done when computers
were slow, 3D graphics cards were not yet in ordinary PCs, and there were
certainly no LLMs. Claude wrote the code of this port. The explanations that run
beside the demo are there because I wanted to understand it.

This is an homage to a wonderful piece of engineering and art that had a huge
influence on my life. Thank you, Future Crew.

## Run

    npm install
    npm run dev          # http://localhost:5173

The start page starts the demo (`Space`) with notes beside it or alone in full
screen (`F` goes straight there), or from a chapter (`C`). It also leads to "How VGA
graphics work", an interactive introduction (`I`, or `/intro.html`). It returns when the demo ends.

The demo plays in full, about 16 minutes, in twenty parts: `alku`, `ships`, `boom`, `title`, `glenz`,
`tunnel`, `techno`, `panic`, `forest`, `lens`, `plasma`, `cube`, `dots`,
`water`, `coman`, `jelly`, `city`, `endlogo`, `credits`, `greetings`. Only the
setup screen and the hidden starfield are left out. `PLAN.md` says how it was built.

URL options: `?part=techno` or `?part=techno.bars` (start from that part or section; the
chapter list has these links), `?order=18&row=56` (where
the music starts), `?debug` (shows the overlay).
Keys: `Space` pauses, resumes and replays, `←` and `→` step one frame (hold to
scrub), `↑` and `↓` jump to the next and previous explained section, `C` opens the chapter list, `F` shows only the demo in full screen, `E` toggles the explanations, `Q` goes back to the start page, `D` the overlay, `Esc` skips to the next part.

## Layout

- `src/core/vga.ts`: a model of the VGA the parts wrote to (4 bitplanes, start
  address, line offset, pel panning, split screen, 6-bit DAC); modes planar16
  (320 or 640 wide), Mode X, 13h.
- `src/core/runner.ts`: parts are generators, each `yield` is one
  `dis_waitb()`; the runner steps them at 70 Hz against the song time.
- `src/core/dis.ts`: the DIS sync calls (`musrow`, `musplus`, `getmframe`...).
- `src/core/music.ts`: libopenmpt (chiptune3) in an AudioWorklet.
- `src/visu/`: the 3D engine and the reader for its scenes.
- `src/parts/<name>/`: one folder per part. Parts share the VGA, so one can
  pick up the picture the previous one left (Panic does). The order and music
  cues are in `src/timeline.ts`.
- `src/explain/`: the right side of the split screen. Parts call `dis.mark(id)`
  when a phase starts; `notes.ts` has the text and picks live views for it, and
  `views.ts` draws them from the VGA state. While playing, a note is one line;
  paused, it opens up with the full text and the code. Our code excerpts are cut
  from the source between `// @code <id>` and `// @end`.
- `intro.html`, `src/intro/`: the introduction. Each chapter in `chapters.ts` has
  its own `Vga`, the same model the demo runs on, and controls that change it.
- A frame depends only on its number (music position comes from a row table), so
  `Runner.seek()` can reach any frame by replaying the part. Parts whose frames
  leave no trace skip drawing while `dis.replaying` says more frames follow.
- `tools/`: asset extraction from `reference/SecondReality` (`npm run assets`).
- `tests/`: `npm test` replays the timeline and checks section cues, seeking,
  section jumps and chapters (`node tests/replay.mjs --update` accepts new cues);
  `npm run test:layout` checks the panel and
  `npm run test:intro` the start page, the chapter list and the introduction, in headless Chrome.

## Credits and licenses

The code of this port is in the public domain, like the original (`LICENSE`).

Second Reality is by Future Crew: Psi, Trug and Wildfire (code), Marvel and
Pixel (graphics), Purple Motion and Skaven (music), Abyss and Gore (additional
design). This port is unofficial. The music player is chiptune3 with libopenmpt.
`public/licenses.txt` has the details, and is linked from the start page.

## Notes

- The original music files store pattern data XOR-obfuscated
  (`stored = plain ^ ((i * 4 ^ i) & 0xFF)` at offset i in each pattern block);
  `tools/convert-music.mjs` writes standard S3M files plus a sync table.
- The released programs (`MAIN/DATA/*.EXE`) differ from the published source in
  places: `tools/pklite.mjs` unpacks them, and the credits' texts and the
  greetings' font are taken from there.
- `musplus` comes from the "+++" (0xFE) markers in the order list, not from a
  pattern command.
- `reference/` (ignored by git) holds the original source and, for comparison
  only, covalichou/second-reality-js, which has no license: read it, don't
  copy from it.
