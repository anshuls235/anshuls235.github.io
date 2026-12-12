// Paints a whole-city ground picture (overview.jpg) from the streamed tiles, using
// the game's own ground painter at its far level of detail. The game lays it
// under the map so that past the tiles it has loaded the city still reads as
// streets, parks and rooftops instead of bare earth.
//
// Needs the Vite dev server running on DEV_URL (default http://127.0.0.1:5179/).
// Usage: node scripts/build-overview.mjs delhi bengaluru
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const DEV_URL = process.env.DEV_URL ?? "http://127.0.0.1:5179/";
const PX = Number(process.env.OVERVIEW_PX ?? 96); // pixels per tile
const cities = process.argv.slice(2);
if (!cities.length) throw new Error("Name at least one city: delhi, bengaluru");

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const page = await browser.newPage();
await page.goto(DEV_URL);
for (const id of cities) {
  const dataUrl = await page.evaluate(
    async ({ id, px }) => {
      const geom = await import("/src/sky/tile-geom.ts");
      const fmt = await import("/src/sky/tileformat.ts");
      const index = await (await fetch(`/assets/sky/${id}/index.json`)).json();
      const cols = index.maxTx - index.minTx + 1;
      const rows = index.maxTz - index.minTz + 1;
      const out = new OffscreenCanvas(cols * px, rows * px);
      const g = out.getContext("2d");
      const have = new Set(index.tiles);
      const missing = [];
      for (let tz = index.minTz; tz <= index.maxTz; tz++) {
        for (let tx = index.minTx; tx <= index.maxTx; tx++) {
          if (!have.has(`${tx},${tz}`)) {
            missing.push([tx, tz]);
            continue;
          }
          const res = await fetch(`/assets/sky/${id}/t_${tx}_${tz}.bin`);
          if (!res.ok) continue;
          const tile = fmt.decodeTile(await res.arrayBuffer(), index.tileSize);
          const painted = geom.paintTileGroundBitmaps(tile, id, index.tileSize, 2, null, 2);
          if (!painted) continue;
          g.drawImage(painted.groundBitmap, (tx - index.minTx) * px, (tz - index.minTz) * px, px, px);
        }
      }
      // A tile the map has no data for takes the bare ground colour of its neighbours.
      if (missing.length) {
        const [r, gr, b] = g.getImageData(Math.floor(px / 2), Math.floor(px / 2), 1, 1).data;
        g.fillStyle = `rgb(${r}, ${gr}, ${b})`;
        for (const [tx, tz] of missing) g.fillRect((tx - index.minTx) * px, (tz - index.minTz) * px, px, px);
      }
      const blob = await out.convertToBlob({ type: "image/jpeg", quality: 0.78 });
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    },
    { id, px: PX },
  );
  const file = `public/assets/sky/${id}/overview.jpg`;
  writeFileSync(file, Buffer.from(dataUrl, "base64"));
  console.log(`${id}: wrote ${file}`);
}
await browser.close();
