// Reads captain.bin: a line of JSON, then plain number arrays stored column by
// column (scripts/blender/pilot/pack_captain.py writes it). No decoder is needed, so
// nothing asks for WebAssembly under the site's content security policy.
type Entry = { n: number; c: number; t: "i8" | "i16" | "u8" | "u16" | "u32"; at: number; k?: number; o?: number[]; d?: 1 };
const KIND = { i8: Int8Array, i16: Int16Array, u8: Uint8Array, u16: Uint16Array, u32: Uint32Array };

export class Pack {
  readonly meta: Record<string, unknown>;
  private arrays: Record<string, Entry>;
  private base: number;
  constructor(private buf: ArrayBuffer) {
    const size = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size))) as Record<string, unknown>;
    this.arrays = head.arrays as Record<string, Entry>; this.meta = head; this.base = 4 + size;
  }
  has(name: string) { return name in this.arrays; }
  count(name: string) { return this.arrays[name].n; }
  /** Whole numbers, row by row again. */
  whole(name: string) {
    const e = this.arrays[name], K = KIND[e.t], bytes = K.BYTES_PER_ELEMENT * e.n * e.c, src = new K(this.buf.slice(this.base + e.at, this.base + e.at + bytes)), out = new K(e.n * e.c);
    for (let c = 0; c < e.c; c++) for (let i = 0, p = c * e.n, q = c; i < e.n; i++, p++, q += e.c) out[q] = e.d && i ? out[q - e.c] + src[p] : src[p]; // differences wrap round, as they did when written
    return out;
  }
  real(name: string): Float32Array {
    const e = this.arrays[name], w = this.whole(name), k = e.k ?? 1, o = e.o, out = new Float32Array(w.length);
    for (let i = 0; i < w.length; i++) out[i] = w[i] * k + (o ? o[i % e.c] : 0);
    return out;
  }
}

/** Fetch a file that sits beside its own .gz, and unzip it with the browser's own tools where it has them. */
export async function unzipped(url: string): Promise<ArrayBuffer> {
  if ("DecompressionStream" in window) {
    try {
      const res = await fetch(url + ".gz");
      if (res.ok) {
        const raw = await res.arrayBuffer(), head = new Uint8Array(raw, 0, 2);
        // A host may already have unzipped it on the way.
        return head[0] === 0x1f && head[1] === 0x8b ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : raw;
      }
    } catch { /* the plain file, then */ }
  }
  const res = await fetch(url); if (!res.ok) throw new Error(url);
  return res.arrayBuffer();
}
