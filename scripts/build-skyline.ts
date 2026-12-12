// The far skyline: every building of 20 m or more in the city as an oriented
// box, in one small file. The game draws these beyond the streamed tiles (and
// in any tile not loaded yet), so the city reaches the horizon.
//
//   node --import tsx scripts/build-skyline.ts dubai
//
// Format (little endian): "SKY1", uint32 count, then per building:
//   float32 cx, cz, angle; uint16 width*10, depth*10, height*10; uint8 style, tint; int16 tx, tz
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { decodeTile } from "../src/sky/tileformat";
import { orientedBox } from "../src/sky/tile-geom";

const id = process.argv[2] ?? "dubai";
const dir = `public/assets/sky/${id}/`;
const index = JSON.parse(readFileSync(dir + "index.json", "utf8"));
const MIN = 20;
const rows: number[][] = [];
for (const f of readdirSync(dir).filter((f) => /^t_-?\d+_-?\d+\.bin$/.test(f))) {
  const buf = readFileSync(dir + f);
  const tile = decodeTile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, index.tileSize);
  for (const b of tile.buildings) {
    if (b.height < MIN || b.ring.length < 6) continue;
    const box = orientedBox(b.ring);
    const [x0, z0, x1, z1, x2, z2] = box;
    const w = Math.hypot(x1 - x0, z1 - z0);
    const d = Math.hypot(x2 - x1, z2 - z1);
    if (w < 2 || d < 2) continue;
    const cx = (box[0] + box[4]) / 2;
    const cz = (box[1] + box[5]) / 2;
    const angle = Math.atan2(z1 - z0, x1 - x0);
    rows.push([cx, cz, angle, w, d, b.height, b.style & 3, b.tint & 7, tile.tx, tile.tz]);
  }
}
const STRIDE = 24;
const out = new DataView(new ArrayBuffer(8 + rows.length * STRIDE));
out.setUint8(0, 83); out.setUint8(1, 75); out.setUint8(2, 89); out.setUint8(3, 49);
out.setUint32(4, rows.length, true);
rows.forEach((r, i) => {
  const o = 8 + i * STRIDE;
  out.setFloat32(o, r[0], true);
  out.setFloat32(o + 4, r[1], true);
  out.setFloat32(o + 8, r[2], true);
  out.setUint16(o + 12, Math.min(65535, Math.round(r[3] * 10)), true);
  out.setUint16(o + 14, Math.min(65535, Math.round(r[4] * 10)), true);
  out.setUint16(o + 16, Math.min(65535, Math.round(r[5] * 10)), true);
  out.setUint8(o + 18, r[6]);
  out.setUint8(o + 19, r[7]);
  out.setInt16(o + 20, r[8], true);
  out.setInt16(o + 22, r[9], true);
});
writeFileSync(dir + "skyline.bin", new Uint8Array(out.buffer));
console.log(`${dir}skyline.bin: ${rows.length} buildings, ${(out.byteLength / 1024).toFixed(0)} KB`);
