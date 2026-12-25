# Blender sources

Everything here runs outside the site build. The site ships only the files these scripts write to `public/assets`.

## The flight deck (`flight-deck/`, `pilot/`, `pack-cockpit.ts`)

- `flight-deck/deck.py` models the cockpit in code: shell, windows, panels, levers, seats and their panel art. `mats.py` holds the procedural materials (leather creases, sheepskin, worn plastic, quilted vinyl), `scene.py` the low sun and test renders. `bake.py RES SAMPLES` bakes colour and light, keeping only what the page's camera can ever see; `denoise.py` cleans the light and writes the pictures. No real aircraft, airline or maker is copied.
- `flight-deck/probe.py` renders what the captain's seat sees and prints it as nine numbers a colour, which `src/film/flightdeck.ts` uses to light him.
- `pilot/` builds the captain. The head starts from the MakeHuman base mesh and expression targets (`MHDATA` points at that data folder) and is fitted to five photos of Anshul at once, one camera per photo (`fit3.py`). `sculpt.py` then makes clear by hand what five photos blur (chin, lips, brow bone, eyes, ears) and holds the calm closed smile; `grey.py` renders the bare shape, to judge it before any paint. `skin.py` takes the light out of those photos and paints an evenly lit skin, short hair and beard, plus relief and roughness, so the page lights him itself; `ao.py` adds how much of the room each bit of the head can see. The photos are private and **not** in this repository; without them the fitting and skin steps cannot be re-run.
- Order for the captain: `photo/prep.py`, `photo/paint.py`, `photo/sprep.py`, `photo/spaint.py`, `photo/raw.py`, `photo/side.py`, `fit1.py`, `fit2.py`, `fit3.py`, `tex.py` (also `tex.py side`), `ao.py`, `skin.py`, then `sim.py` (the jacket is a cloth simulation, hands on the controls) and `sim_turned.py` (the same cloth with the chair turned; the page fades from one to the other), `brows.py` (draws his brows hair by hair on the outline the scan shows), `rest.py` (lays his hands on armrest and thigh, and prints the values `finish.py` holds), `export.py` (bakes its folds with `cloth.py`) and `packcloth.py OUT.webp`. `turn.py` renders a turntable, `shape.py` lays the grey head over each photo.
- The head he wears now is his own 3D scan, a single sculpted piece with no moving parts. `scan.py` loads it (set `BUST` to the folder with `bust.glb` and `bust_color.png`; the scan is private and not in this repository) and draws it from the front and both sides, and `lm.py` marks his features on those views. `wrap.py` lays the moving head over the scan, `hmass.py` finds the hair and ears, `newhead.py` puts working lids, sealed lips, the blink and the closed smile on it and trims the beard to the jaw, `sbake.py` carries the scan's colours over, `piece.py` combs and trims the scan's own hair and keeps it with the ears as one light mesh, `groom.py` evens the skin and cleans the beard's edges, `locks.py` adds loose strands that follow the hair in the scan, and `busthead.py` sets it all on the rig for `export.py`.
- Order for the scanned head: `fit3.py` first (its head is what `wrap.py` starts from, saved as `H0.pkl`), then `scan.py`, `lm.py`, `wrap.py`, `hmass.py`, `newhead.py`, `sbake.py`, `piece.py`, `groom.py`, `locks.py`, `export.py`, `packcloth.py OUT.webp`.
- `pack-cockpit.ts IN.glb OUT.glb` quantises and gzips a model for the web.

Needs Python 3.11 with `bpy` 5.0.1, `numpy`, `scipy`, `opencv-python` and `mediapipe`, plus MediaPipe's `face_landmarker.task` in `pilot/photo/`.

## Licences

- MakeHuman base mesh, targets, rig and weights: CC0 1.0 (the MakeHuman program's own code, AGPL, is not used or shipped).
- JetBrains Mono, used for the lettering on the panels: SIL Open Font License 1.1.
