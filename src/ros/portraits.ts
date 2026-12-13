// Spielerporträts aus dem 2K14-Mod-Ordner (portrait.iff = Verzeichnis, portrait.cdf = Bilder).
// Die Bilder werden nur lokal gelesen und angezeigt, nie hochgeladen oder ins Repo gelegt.
import { crc32 } from './codec';

/** Größe eines Eintrags in portrait.cdf; Bild ab Byte 240, DXT5 512×512 (größte Mip-Stufe zuerst) */
export const CDF_STRIDE = 349792;
export const CDF_HEADER = 240;
export const PORTRAIT_SIZE = 512;
export const DXT5_BYTES = (PORTRAIT_SIZE / 4) * (PORTRAIT_SIZE / 4) * 16; // 262144

/** Schlüssel eines Porträts: CRC32 der Porträt-Nummer als Text, mindestens 4 Stellen („0303“, „19959“). */
export function portraitKey(id: number): number {
  const s = String(id).padStart(4, '0');
  return crc32(new Uint8Array([...s].map(c => c.charCodeAt(0)))) >>> 0;
}

/** portrait.iff lesen: Schlüssel → Platz in portrait.cdf. */
export function parsePortraitIndex(iff: Uint8Array): Map<number, number> {
  const dv = new DataView(iff.buffer, iff.byteOffset, iff.byteLength);
  const n = dv.getUint32(0x18, true);
  const start = 0x68 + dv.getUint32(0x68, true) - 1;
  if (!n || n > 100000 || start + n * 20 > iff.length) throw new Error('portrait.iff hat ein unbekanntes Format');
  const m = new Map<number, number>();
  for (let i = 0; i < n; i++) m.set(dv.getUint32(start + 20 * i, true) >>> 0, i);
  return m;
}

/** DXT5 (BC3) → RGBA */
export function decodeDxt5(src: Uint8Array, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const col = new Uint8Array(16), al = new Uint8Array(8);
  let o = 0;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4, o += 16) {
    const a0 = src[o], a1 = src[o + 1];
    al[0] = a0; al[1] = a1;
    if (a0 > a1) for (let k = 1; k < 7; k++) al[k + 1] = ((7 - k) * a0 + k * a1) / 7 | 0;
    else { for (let k = 1; k < 5; k++) al[k + 1] = ((5 - k) * a0 + k * a1) / 5 | 0; al[6] = 0; al[7] = 255; }
    // 48 Bit Alpha-Indizes (Little Endian)
    const aLo = src[o + 2] | src[o + 3] << 8 | src[o + 4] << 16, aHi = src[o + 5] | src[o + 6] << 8 | src[o + 7] << 16;
    const c0 = src[o + 8] | src[o + 9] << 8, c1 = src[o + 10] | src[o + 11] << 8;
    const rgb = (c: number, i: number) => { col[i * 4] = ((c >> 11) & 31) * 255 / 31; col[i * 4 + 1] = ((c >> 5) & 63) * 255 / 63; col[i * 4 + 2] = (c & 31) * 255 / 31; };
    rgb(c0, 0); rgb(c1, 1);
    for (let k = 0; k < 3; k++) { col[8 + k] = (2 * col[k] + col[4 + k]) / 3; col[12 + k] = (col[k] + 2 * col[4 + k]) / 3; }
    const bits = (src[o + 12] | src[o + 13] << 8 | src[o + 14] << 16 | src[o + 15] << 24) >>> 0;
    for (let p = 0; p < 16; p++) {
      const x = bx + (p & 3), y = by + (p >> 2);
      if (x >= w || y >= h) continue;
      const ci = (bits >>> (2 * p)) & 3;
      const ai = p < 8 ? (aLo >> (3 * p)) & 7 : (aHi >> (3 * (p - 8))) & 7;
      const d = (y * w + x) * 4;
      out[d] = col[ci * 4]; out[d + 1] = col[ci * 4 + 1]; out[d + 2] = col[ci * 4 + 2]; out[d + 3] = al[ai];
    }
  }
  return out;
}

/** Rohbild (RGBA 512×512) eines Eintrags aus der portrait.cdf; liest nur diesen Ausschnitt der Datei. */
export async function readPortraitRgba(cdf: Blob, index: number): Promise<Uint8ClampedArray> {
  const from = index * CDF_STRIDE + CDF_HEADER;
  const buf = new Uint8Array(await cdf.slice(from, from + DXT5_BYTES).arrayBuffer());
  if (buf.length < DXT5_BYTES) throw new Error('Porträt außerhalb der Datei');
  return decodeDxt5(buf, PORTRAIT_SIZE, PORTRAIT_SIZE);
}
