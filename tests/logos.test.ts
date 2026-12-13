import { describe, it, expect } from 'vitest';
import { decodeLogo, IFF_MAGIC, logoFileName } from '../src/ros/logos';

/** Künstliche logo.iff: BGRA 16×16 ohne Mips, beide Blöcke ZLIB-gepackt */
async function deflate(d: Uint8Array) { return new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); }

async function fakeIff(): Promise<Uint8Array> {
  const head = new Uint8Array(240), hv = new DataView(head.buffer);
  hv.setUint32(8, 21, true); hv.setUint16(0x68, 16, true); hv.setUint16(0x6a, 16, true);
  const px = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < 256; i++) px.set([30, 20, 10, 255], 4 * i); // B, G, R, A
  px.set([3, 2, 1, 255], 0); px.set([6, 5, 4, 255], 15 * 4); // Farbflecken oben links/rechts
  const pack = async (d: Uint8Array) => { const z = await deflate(d), b = new Uint8Array(16 + z.length), v = new DataView(b.buffer); b.set([0x5a, 0x4c, 0x49, 0x42]); v.setUint32(4, d.length); v.setUint32(8, b.length); b.set(z, 16); return b; };
  const blocks = [await pack(head), await pack(px)];
  const T = 0x40, start = T + 64;
  const out = new Uint8Array(start + blocks[0].length + blocks[1].length), dv = new DataView(out.buffer);
  dv.setUint32(0, IFF_MAGIC, true); dv.setUint32(0x10, 2, true); dv.setUint32(0x14, T - 0x14 + 1, true);
  let off = start;
  blocks.forEach((b, i) => { dv.setUint32(T + 32 * i + 20, off, true); dv.setUint32(T + 32 * i + 24, b.length, true); out.set(b, off); off += b.length; });
  return out;
}

describe('Teamlogos', () => {
  it('Dateiname über das Kürzel', () => {
    expect(logoFileName('PHI')).toBe('logo000_wm.iff');
    expect(logoFileName('CHA')).toBe('logo031_wm.iff');
    expect(logoFileName('XXX')).toBeNull();
  });
  it('BGRA-Logo: Farben aus den Ecken, Ecken danach transparent', async () => {
    const img = await decodeLogo(await fakeIff(), 2);
    expect(img.w).toBe(16);
    expect(img.colors).toEqual(['#010203', '#040506']);
    expect([...img.rgba.slice(0, 4)]).toEqual([1, 2, 3, 0]);
    expect([...img.rgba.slice(4 * (6 * 16 + 6), 4 * (6 * 16 + 6) + 4)]).toEqual([10, 20, 30, 255]);
  });
});
