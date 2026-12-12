// Packs the Blender export for the browser: quantized attributes
// (KHR_mesh_quantization, which three's GLTFLoader reads with no decoder, so
// nothing needs WebAssembly under the site's content security policy).
// UVs are in metres (read by the landmark shader), stored as whole decimetres
// in 16-bit integers: the shader multiplies them back by 0.1.
//
//   node --import tsx scripts/blender/pack-landmarks.ts raw.glb public/assets/sky/dubai/landmarks.glb
import { NodeIO } from "@gltf-transform/core";
import { KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, prune, quantize, weld } from "@gltf-transform/functions";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("usage: pack-landmarks <raw.glb> <out.glb>");

const io = new NodeIO().registerExtensions([KHRMeshQuantization]);
const doc = await io.read(input);
await doc.transform(
  weld(),
  dedup(),
  quantize({ pattern: /^(POSITION|NORMAL|COLOR_0)$/, quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8 }),
  prune({ keepAttributes: true }),
);
for (const mesh of doc.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    const uv = prim.getAttribute("TEXCOORD_0");
    if (!uv) continue;
    const src = uv.getArray()!;
    const dm = new Int16Array(src.length);
    for (let i = 0; i < src.length; i++) dm[i] = Math.max(-32767, Math.min(32767, Math.round(src[i] * 10)));
    uv.setArray(dm).setNormalized(false);
  }
}
await io.write(output, doc);
let verts = 0;
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) verts += prim.getAttribute("POSITION")!.getCount();
console.log("vertices", verts);
const { statSync } = await import("node:fs");
console.log(`${output}: ${(statSync(output).size / 1024).toFixed(0)} KB`);
