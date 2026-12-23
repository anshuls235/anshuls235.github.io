# Blender sources

Everything here runs outside the site build. The site ships only the files these scripts write to `public/assets`.

## The flight deck (`flight-deck/`, `pilot/`, `pack-cockpit.ts`)

- `flight-deck/deck.py` models the cockpit in code: shell, windows, panels, levers, seats and their panel art. `mats.py` holds the procedural materials (leather creases, sheepskin, worn plastic, quilted vinyl), `scene.py` the low sun and test renders. `bake.py RES SAMPLES` bakes colour and light, keeping only what the page's camera can ever see; `denoise.py` cleans the light and writes the pictures. No real aircraft, airline or maker is copied.
- `pilot/` builds the captain. The head starts from the MakeHuman base mesh and expression targets (`MHDATA` points at that data folder), is fitted to Anshul's own portrait (`profile.jpg`), and carries a painted texture. The smile is fitted the same way to a private photo that is **not** in this repository; without it, `smile.py` and `tex.py smile` cannot be re-run.
- Order for the captain: `photo/prep.py`, `photo/paint.py`, `fit1.py`, `fit2.py`, `tex.py`, `fill.py`, then `photo/sprep.py`, `photo/spaint.py`, `smile.py`, `tex.py smile`, `fill.py smile`, then `sim.py` (the jacket is a cloth simulation), `export.py` (bakes its folds with `cloth.py`) and `packcloth.py OUT.webp`.
- `pack-cockpit.ts IN.glb OUT.glb` quantises and gzips a model for the web.

Needs Python 3.11 with `bpy` 5.0.1, `numpy`, `scipy`, `opencv-python` and `mediapipe`, plus MediaPipe's `face_landmarker.task` in `pilot/photo/`.

## Licences

- MakeHuman base mesh, targets, rig and weights: CC0 1.0 (the MakeHuman program's own code, AGPL, is not used or shipped).
- JetBrains Mono, used for the lettering on the panels: SIL Open Font License 1.1.
