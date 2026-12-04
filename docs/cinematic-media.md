# The WebGL stage, chapter by chapter

Every moving picture on the site is drawn live in the browser with WebGL and custom GLSL. The site ships no generated images, no video and no stock photography; the earlier Higgsfield films and project covers were retired with this rebuild, and their sources remain only in the owner's Higgsfield library.

## How the stage works

`src/gl/stage.ts` keeps one fixed canvas behind the page. Each chapter's layer is anchored to the rectangle of its section, so the 3D scene scrolls, pins and fades with the HTML it belongs to. Colours are authored in display space (`hex()` in `src/gl/types.ts`) and the frame goes through bloom and a finishing pass (`src/gl/post.ts`: grain, vignette, and chromatic aberration that grows with scroll speed).

Quality adapts to the frame rate across four tiers (device pixel ratio 0.75, 1, 1.5 and 2; bloom off on the lowest). `?tier=N` pins a tier and `?gldebug` shows the meter. The stage pauses when the tab is hidden, when the city game covers the screen, and holds a still frame under reduced motion.

## Chapters

- **Prologue** (`hero.ts`): a night planet with city lights, an instanced particle ring and a paper plane in orbit. It follows the pointer, recedes as the frosted about card slides over it, and returns for the contact chapter. In the light theme it becomes a paper globe.
- **Journey** (`journey.ts`): a tilted dotted map of the region built from `public/assets/gl/land.bin`, with light pillars at Bengaluru, Delhi NCR and Dubai. Scrolling the boarding passes draws each leg and flies the plane along it.
- **Skills** (`model.ts`): a constellation with one hub per topic, skills in orbit, and edges between skills that shipped in the same project. Drag to turn, hover to read; the topic buttons and detail panel work without WebGL.
- **Work** (`gallery.ts`): a plane sits behind each project card in the pinned horizontal gallery and paints a procedural picture of that kind of system. Hover ripples it and splits its colour; scroll speed bends the planes.
- **The city game** (`src/sky/`): the paper-plane glider over OpenStreetMap data for Bengaluru, Delhi and Dubai, with rings, thermals, boost, a timer and day/night. It loads only as it approaches and has its own renderer.

## Colour

Warm paper and ink by day, near-black by night, with one gold accent for small text (`--gold-text`) chosen to pass WCAG AA in both themes.
