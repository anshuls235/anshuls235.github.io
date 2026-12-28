"""Where things are. Run every script from an empty working folder; it keeps the baked arrays there.
BUST: the folder with his scan (bust.glb, scan_bust_color.png, scan_norm.png) and front photo (groomed.jpg). Private: none of it is in this repository, and nothing here writes a pixel of the photo to OUT.
FIRST: pilot.glb and face_full.png (deck/face.webp as a PNG) of the first captain, from commit 6e83a03. OUT: public/assets/film/captain/."""
import os
PRIVATE = os.environ.get('BUST', 'private').rstrip('/') + '/'; FIRST = os.environ.get('FIRST', 'first').rstrip('/') + '/'; OUT = os.environ.get('OUT', 'out').rstrip('/') + '/'
MARKS = os.environ.get('LANDMARKER', 'face_landmarker.task')
