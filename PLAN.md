# Plan: how the demo was built

All steps are done: 20 of the 22 parts play, the other two were left out on
purpose (see the end). Everything set to MUSIC1 came first, then the intro and
ending, which share a 3D engine and need a second song.

| Step | Parts (original folder) | What it teaches |
|---|---|---|
| 1. Carry on from Panic | Mountain scroller (FOREST), Lens and Rotozoomer (LENS) | Precalculated pixel maps, stepping through a texture at an angle |
| 2. Plasma | Plasma, Plasma cube (PLZPART) | Sums of sine waves, changing the display mid-frame, texture mapping |
| 3. Second half of MUSIC1 | Mini vector balls (DOTS), Mirror ball scroller (WATER), 3D sine field (COMAN), Jelly picture (JPLOGO) | Particle physics, faked ray tracing with lookup tables, voxel landscape |
| 4. Back to the start of MUSIC1 | Title picture (BEG), Glenz (GLENZ) | Polygon filling, transparency through palette bits |
| 5. 3D engine and ending flight | Vector Part II (VISU, U2E) | Matrices, clipping, sorting, shading, camera paths |
| 6. Intro | Opening titles (ALKU), spaceships (VISU, U2A), explosion (PAM) | Reusing the engine, delta-compressed animation |
| 7. Ending | End logo (END), credits (CREDITS), greetings scroller (ENDSCRL) | Smooth scrolling in high resolution |

Milestones: after step 3 the tunnel to the end of MUSIC1 plays in one go;
after step 4 all of MUSIC1; after step 7 the whole demo.

## Shared work, done when a step first needs it

- Step 1: timing, replay and layout checks in the project (done); jumps
  stay quick by not drawing frames that are only replayed (`dis.replaying`).
- Step 2: VGA settings that change partway down the screen (done: the split
  screen, `Vga.split`, is all the plasma needed).
- Step 5: a second song (done: a part can start one, `Part.music`). MUSIC0 holds several pieces in one file: the intro
  starts at order 0, the ending at order 18.
- Step 7: 640-pixel-wide screens (done: `Vga.width`), and a song that loops:
  the greetings are longer than what is left of MUSIC0.

## A part is done when

- it starts and ends on the original's music cues
- stepping and section jumps match normal playback exactly
- it has explainer notes, live pictures, and code side by side
- it has been watched with sound, and committed

Left out for now: the setup screen (START) and the hidden starfield (DDSTARS).
