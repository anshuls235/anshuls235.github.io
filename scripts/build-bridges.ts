// The city's road bridges as one network, from its built tiles: decks stitched
// across tile edges, ramps down the streets that lead onto them, one height
// for every point. The game draws each tile's share from this file.
//
//   node --import tsx scripts/build-bridges.ts dubai
//
// Run after the tiles are built (build-cities.ts runs it for you).
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { decodeTile } from "../src/sky/tileformat";
import { encodeBridgeNet, stitchBridges, type BridgeTileIn } from "../src/sky/bridgenet";

export function buildBridgeFile(id: string) {
  const dir = `public/assets/sky/${id}/`;
  const index = JSON.parse(readFileSync(dir + "index.json", "utf8"));
  const tiles: BridgeTileIn[] = [];
  for (const f of readdirSync(dir).filter((f) => /^t_-?\d+_-?\d+\.bin$/.test(f))) {
    const buf = readFileSync(dir + f);
    const tile = decodeTile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, index.tileSize);
    tiles.push({ tx: tile.tx, tz: tile.tz, roads: tile.roads, rails: tile.rails });
  }
  const net = stitchBridges(tiles, index.tileSize);
  const bytes = encodeBridgeNet(net);
  writeFileSync(dir + "bridges.bin", bytes);
  let up = 0;
  for (let i = 0; i < net.lift.length; i++) if (net.lift[i] > 3) up++;
  console.log(`${id}: ${net.kind.length} bridge lines, ${net.x.length} points (${up} standing over 3 m), ${(bytes.length / 1024).toFixed(0)} KB`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const id of process.argv.slice(2).length ? process.argv.slice(2) : ["dubai", "delhi", "bengaluru"]) buildBridgeFile(id);
}
