// Packs the flight deck and the pilot for the browser: quantized attributes
// (no decoder, so nothing needs WebAssembly under the site's content security
// policy), then gzip. The page unzips them with the browser's own
// DecompressionStream and falls back to the plain file.
//
//   node --import tsx scripts/blender/pack-cockpit.ts raw.glb public/assets/film/deck/deck.glb
import { NodeIO } from "@gltf-transform/core";
import { KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, prune, quantize, resample, weld } from "@gltf-transform/functions";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("usage: pack-cockpit <raw.glb> <out.glb>");
const io = new NodeIO().registerExtensions([KHRMeshQuantization]);
const doc = await io.read(input);
await doc.transform(
  weld(),
  dedup(),
  resample({ tolerance: 0.0005 }),
  quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeColor: 12, quantizeTexcoord: 13, quantizeWeight: 8 }),
  prune({ keepAttributes: true, keepLeaves: true }),
);
let verts = 0, tris = 0;
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) { verts += prim.getAttribute("POSITION")!.getCount(); tris += prim.getIndices()!.getCount() / 3; }
await io.write(output, doc);
writeFileSync(output + ".gz", gzipSync(readFileSync(output), { level: 9 }));
console.log(output, { verts, tris, kb: Math.round(statSync(output).size / 1024), gz: Math.round(statSync(output + ".gz").size / 1024) });
