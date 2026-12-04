# Orbital edition: preview branch

**Design.** Ink `#090e12` is the backdrop, mineral slate
`#263d44` defines the surfaces, and glacial teal `#70ffdf` marks primary
actions and wayfinding. The 70/25/5 balance is a visual guideline, not
a fixed pixel count; bone-white is a text neutral. Scroll opens the rings,
then settles in chapter headings, cards and project artwork. Moving elements
hold when scroll stops; reduced motion removes that choreography. The hero's
poster also follows the opening beats on devices without WebGL.

**Rendering.** One WebGL draw for the planet, its atmospheric limb, and
rings, with analytic intersections and derivative-based ring edges. The
page canvas redraws on changed scroll/interaction state, not an ambient
clock. It chooses density from the viewport and device limits; frame-time
variation never changes it. The CSS poster holds first paint and covers
unsupported or lost contexts. The city scene is static until Play. A flight
can choose quality while loading, not during flight.

**Content.** Existing Supabase fetch and validation, local snapshot, project
deep links, experience stops, skills explorer, map, notes, CV and game remain.
The day/night choice is stored locally; page colours do not follow it. The
portrait has responsive sources; the home-screen icons are exported at their
native dimensions.

## Run and check

1. `npm ci && npm run check`.
2. `npm run preview`, then run `npm run test:browser -- tests/browser/portfolio.spec.ts`.
3. With a checkout of the Scrolltide AI Studio skill, run its
   `scripts/scrollshot.mjs dist shots --reduced --stops 0,3,6,10,16,25,36,50,62,75,85,93,100`
   from this repository. Also capture each chapter at 1440 × 900 and
   390 × 844; check widths 320, 768, 1280 and 1920 for horizontal overflow.
4. On a physical Retina Mac with ProMotion, use current Safari and Chrome:
   with GPU acceleration enabled, validate both smooth and fast wheel/trackpad
   passes through the Earthrise, transition into About, and city launch. Repeat
   with reduced motion. Record physical display mode, OS and browser versions;
   watch the same ring edge and same text baseline in frame-by-frame capture.
   Linux Chromium device-scaled screenshots do not stand in for this step.
5. Run separate Lighthouse desktop and mobile performance audits from a clean
   profile against the production build or preview. Keep network or deployment
   discrepancies separate from software GPU emulation results.

Do not merge to `main` or dispatch GitHub Pages for a preview.
