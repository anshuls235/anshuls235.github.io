# The captain, photoreal

The plan for making the captain in the cockpit scene look like a real person, while staying clearly Anshul. Only the captain changes: not the page, the other film chapters, the flight game or the data.

## 1. Audit of today's captain

![Today, laptop: back, turning, facing you](docs/avatar/before-desk.jpg)
![Today, phone: the same three shots](docs/avatar/before-phone.jpg)
![Today, close up, in a test page that uses the same code](docs/avatar/before-close.jpg)

| Part | Today | What it does to him |
|---|---|---|
| Skin | `MeshStandardMaterial` with a wrap-light hack; one 2048 px colour map that holds paint, brows and beard | Even, matt, orange. No light in the flesh, so shadows end in grey-brown and he reads as clay |
| Face map | The face takes about 45 % of the map's width; the rest is neck and empty | About 0.2 mm a texel at best, and brush strokes instead of skin |
| Eyes | A 256 px, 1.4 KB picture on a plain ball | Flat, no wet edge, no catch-light. The most doll-like part of him |
| Hair | One 12,000 triangle shell from the scan, plus 39,000 triangles of ribbons 2 to 4 mm wide | A hard outline. Reads as a cap |
| Beard and brows | Painted on the skin | No edge against the light; brows are two dark strokes |
| Ears | Part of the hair shell, with no thickness | Flat pink. They never glow although the sun is behind him |
| Expression | `smile`, `blinkL`, `blinkR` | Nothing moves between blinks |
| Light | Nine-number room light, the sun, one cabin lamp | Right idea, but the face has painted shade of its own, and nothing darkens under brow, nose and chin |
| Weight | `pilot.glb.gz` 1.82 MB, pictures 0.63 MB | |

What is good and stays: the face shape, nose, cut and proportions from the scan (approved Dec 25), the turn, the jacket, the hands, `PoseKeeper` and the limits on his head.

How big he is: about 190 px from chin to crown on a 1440 px laptop (380 px on a Retina one) and 270 px on a phone. So the order of what matters is: colour and falloff of the light, the outline of the hair, the eyes, then relief. Pores only show when someone zooms in, so they fade in.

## 2. What is taken from Nobody

[Nobody](https://github.com/EddizEge/nobody) (MIT, Ediz Ege Mercan) is WebGPU compute with 165,000 points and 197,000 hairs, for one head that fills the screen on a graphics card. Ours is a head a fifth of the screen high, in WebGL2, on phones. The ideas are used, the code is written fresh.

| Idea there | Here |
|---|---|
| Skin colour is melanin, blood and oxygen, through a two-layer model over 31 wavelengths | The same published absorption data, worked out in Python into a small table. The scan's colour is split per texel into melanin, blood and leftover shading; the shading is thrown away, which is also how the baked light is removed. The page mixes blood in and out live |
| Light spreads under the skin over several distances, red furthest | Laptop: his light is drawn into the skin's own map and blurred at three widths in millimetres, then mixed per colour. Phone: the same spread from one curvature-based formula, no extra passes |
| Ears shine red when lit from behind | A thickness map from the scan, and the sun behind him |
| Pores and creases in real millimetres | A cell pattern in head space, in mm, faded in by the size of a pixel on his skin |
| Two highlights: a narrow oily one and a wide one | The same, with a shine map (forehead, nose, lips) |
| Hair as strands, each knowing how much of a pixel it covers | About a thousand guide hairs traced on the scan. The page grows the rest between them: thin strands on a laptop, wider cards on a phone. A strand is never thinner than a pixel; it fades instead |
| Light in hair: a white glint, a coloured one, and light through | Two shifted highlights plus light through, for near-black hair |
| Eye as a ball joined to a cornea, rays bent before they meet the iris | The same, in one small shader, with an iris drawn from his eye colour, veins, limbus, wet edge and caruncle |
| A table of where the lids are, so the eye knows its shade | Eighteen points on the lids, read every frame |
| Eyes look 5 degrees off their own axis; saccades last 30 to 80 ms; the lid follows the eye; pupils follow light | The same published numbers, in `life.ts`, as plain functions of the clock |
| Muscles in FACS units; pressed skin loses its blood | Blend shapes per unit; blood and creases follow their weights |
| Three large studio lamps | Not taken as they are: he has to belong to the cockpit. The room's nine numbers, the sun, the lamp behind the seats as a real rectangle, and a soft rim |

Not taken: soft-body flesh, ray-traced bounce, water, ages, temporal anti-aliasing.

## 3. Budget

| | Laptop | Phone |
|---|---|---|
| New download, gzipped (all of it) | under 6 MB, aim for 4 | under 3 MB |
| First view of him | light maps, no wait | the same |
| Skin maps | 2048 | 1024 |
| Light under the skin | map and three blurs at 512 px | formula |
| Hair | strands | ribbons, one a guide |
| Extra drawing passes | 5 small ones | 1 small one |
| Drawing time | 60 a second on an M-series MacBook | smooth on a recent iPhone |

The build machine has no graphics card, so it can only compare old and new in software drawing. Real numbers need a real MacBook and iPhone; `?captain=full` and `?captain=light` force a tier for that.

## 4. Milestones

Each ends with the same three shots, laptop and phone, beside the ones above, at most five faults each with a number to fix, likeness in landmark distance, and frame time.

1. Skin shader
2. Eyes
3. His light matched to the cockpit
4. Maps baked again from the scan
5. Hair, beard, brows, lashes
6. Life and expressions
7. Weight, phones, tests, preview

## 5. Where it ended

![Before and after, the same laptop camera](docs/avatar/before-after.jpg)
![After, laptop](docs/avatar/after-desk.jpg)
![After, phone](docs/avatar/after-phone.jpg)

| | First captain | Now |
|---|---|---|
| Download for him, zipped, laptop / phone | 2.2 / 2.0 MB | 2.6 / 2.2 MB |
| Likeness: 468 face landmarks against his newest photo, from the photo's own camera, mean miss | not measured the same way | about 1.4 to 1.5 % of face width; brows 1.25 % (was 1.5) |
| One frame drawn in software, laptop / phone size | 1322 / 694 ms | about 1750 / 980 ms |

Software drawing only compares old with new. No real MacBook or iPhone has been measured yet.

Changed on the way: guide hairs are grown by rule to the cut in his newest photo (7,000 of them), not traced on the scan, because his hair is shorter now. The ribbons for phones carry several hairs each.

Second round, after he looked at the first preview: "my jawline is surely not this bad", the eyes, the side hair. The first captain's face had no jaw corner, so the scan's beard was taken off as shape (`jaw.py`), both sides averaged, and the moving face slid onto that (`carry.py`). The sides and back of the head and neck are one even net (`skull.py`) and the ears come whole from the scan. The fade, sideburn and beard edges were read as numbers off a side photo, unrolled round the head by bearing and height (`trim.py`). Eyes: iris a tenth smaller, whites two fifths darker, lids a little lower, flesh in the corners. Brows moved to the line they have in his photo.

Third round, after he looked on his phone: "this looks like a duck", "the ears are cut from the body", the neck, the nose; then "use this for my smile", with a photo of him laughing.

- Smile: 468 landmarks of that photo against the straight-faced one, both turned back to the head's own frame, give the move of his whole face (`smile.py`). The scan's lips were one skin; they are parted along the crease between them. Teeth, gum, tongue and the dark behind are built by rule (`mouth.py`, `mouth.ts`) and drawn only while the lips are open. `smilecheck.py` lays a picture of him beside the photo and hands what is still off to the next build; the lips end within about 2 mm of the photo.
- Ears: the scan has only their fronts. Each now has a back that runs round to the head, lies 13 degrees closer, and the side of the head gives way under its bowl.
- Neck: the dark patches were baked light blocked by the jacket's own stub of neck. The throat now runs on under his shirt.
- Nose: a round tip that hangs below the wings, a groove beside each wing, and small nostrils in place of the scan's smeared shadow.
- Brows start further apart and thin out at both ends; the beard stays dark in the sun; the chin draws in as he smiles.

Fourth round, after he looked again: "why the smile suddenly", "why is a patch of hair missing from the back of my head", "do you think eyes are matching now?", "jaw looks a bit broad".

- `tune.py` bends the space round the head just before packing, so skin, eyes, hair, beard and mouth move together: eyes 1.75 mm closer to the nose each side, lower face 5 mm longer at rest, jaw drawn in toward the chin, sides of the hair 2.5 mm wider. Sized against both front photos laid over the render in strips.
- Eyes: the shade under the brow's tail, below the eye and beside the root of the nose is set from how dark each spot is against his cheek in the photos.
- Fade: the two halves of the nape had different skin tones and hair that parted down the middle. Both sides now share one tone, hair falls straight there and runs across the join.
- Smile: it builds with the turn, eyes before mouth, and takes at least a second and a half however fast the page is scrolled.
- The sun's haze no longer washes out his beard, which draws the jaw.

Still not real: hair shows a fine grain on ordinary screens; the skin of his hands is one flat colour.

## 6. Private things

The scan and the photos never enter this repository, a preview or an outside service. Pictures here show only the drawn captain.
