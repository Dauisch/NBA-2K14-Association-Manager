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

// ---------- Schreiben: eigene Bilder als 2K-Porträt (DXT5 mit allen Mip-Stufen) ----------
/** Bytes eines Eintrags ohne Kopf: 512² … 1² als DXT5 (349.552 Byte) */
export const CDF_PIXELS = CDF_STRIDE - CDF_HEADER;

function encodeBlock(px: Uint8ClampedArray | Uint8Array, w: number, h: number, bx: number, by: number, out: Uint8Array, o: number) {
  const r = new Float32Array(16), g = new Float32Array(16), b = new Float32Array(16), a = new Uint8Array(16);
  for (let p = 0; p < 16; p++) {
    const x = Math.min(bx + (p & 3), w - 1), y = Math.min(by + (p >> 2), h - 1), d = (y * w + x) * 4;
    r[p] = px[d]; g[p] = px[d + 1]; b[p] = px[d + 2]; a[p] = px[d + 3];
  }
  // Alpha: 8 Stufen zwischen Min und Max
  let amin = 255, amax = 0; for (let p = 0; p < 16; p++) { if (a[p] < amin) amin = a[p]; if (a[p] > amax) amax = a[p]; }
  out[o] = amax; out[o + 1] = amin;
  const pal = [amax, amin]; if (amax > amin) for (let k = 1; k < 7; k++) pal.push(((7 - k) * amax + k * amin) / 7 | 0); else for (let k = 0; k < 6; k++) pal.push(amax);
  let lo = 0, hi = 0;
  for (let p = 0; p < 16; p++) {
    let bi = 0, bd = 1e9; for (let k = 0; k < 8; k++) { const dd = Math.abs(pal[k] - a[p]); if (dd < bd) { bd = dd; bi = k; } }
    if (p < 8) lo |= bi << (3 * p); else hi |= bi << (3 * (p - 8));
  }
  out[o + 2] = lo & 255; out[o + 3] = (lo >> 8) & 255; out[o + 4] = (lo >> 16) & 255;
  out[o + 5] = hi & 255; out[o + 6] = (hi >> 8) & 255; out[o + 7] = (hi >> 16) & 255;
  // Farbe: Endpunkte entlang der Hauptachse (Bounding Box, Diagonale nach Kovarianz ausgerichtet)
  let mr = 0, mg = 0, mb = 0; for (let p = 0; p < 16; p++) { mr += r[p]; mg += g[p]; mb += b[p]; } mr /= 16; mg /= 16; mb /= 16;
  let crg = 0, crb = 0, cgb = 0; for (let p = 0; p < 16; p++) { crg += (r[p] - mr) * (g[p] - mg); crb += (r[p] - mr) * (b[p] - mb); cgb += (g[p] - mg) * (b[p] - mb); }
  let ar = 1, ag = crg < 0 ? -1 : 1, ab = crb < 0 ? -1 : 1; if (cgb < 0 && crg >= 0 && crb >= 0) ab = -1;
  let tmin = 1e9, tmax = -1e9, pmin = 0, pmax = 0;
  for (let p = 0; p < 16; p++) { const t = (r[p] - mr) * ar + (g[p] - mg) * ag + (b[p] - mb) * ab; if (t < tmin) { tmin = t; pmin = p; } if (t > tmax) { tmax = t; pmax = p; } }
  const q = (R: number, G: number, B: number) => (Math.round(R * 31 / 255) << 11) | (Math.round(G * 63 / 255) << 5) | Math.round(B * 31 / 255);
  let c0 = q(r[pmax], g[pmax], b[pmax]), c1 = q(r[pmin], g[pmin], b[pmin]);
  if (c0 < c1) { const t = c0; c0 = c1; c1 = t; }
  const ex = (c: number) => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31];
  const e0 = ex(c0), e1 = ex(c1);
  const cols = c0 === c1 ? [e0, e0, e0, e0] : [e0, e1, e0.map((v, i) => (2 * v + e1[i]) / 3), e0.map((v, i) => (v + 2 * e1[i]) / 3)];
  let bits = 0;
  for (let p = 0; p < 16; p++) {
    let bi = 0, bd = 1e9;
    for (let k = 0; k < 4; k++) { const c = cols[k], dd = (c[0] - r[p]) ** 2 + (c[1] - g[p]) ** 2 + (c[2] - b[p]) ** 2; if (dd < bd) { bd = dd; bi = k; } }
    bits |= bi << (2 * p);
  }
  out[o + 8] = c0 & 255; out[o + 9] = c0 >> 8; out[o + 10] = c1 & 255; out[o + 11] = c1 >> 8;
  out[o + 12] = bits & 255; out[o + 13] = (bits >>> 8) & 255; out[o + 14] = (bits >>> 16) & 255; out[o + 15] = (bits >>> 24) & 255;
}

/** RGBA → DXT5 (BC3) */
export function encodeDxt5(px: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(Math.max(1, Math.ceil(w / 4)) * Math.max(1, Math.ceil(h / 4)) * 16);
  let o = 0;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4, o += 16) encodeBlock(px, w, h, bx, by, out, o);
  return out;
}

/** Halbe Größe, Farbe nach Alpha gewichtet (kein dunkler Rand an transparenten Kanten) */
function halve(px: Uint8ClampedArray, w: number): Uint8ClampedArray {
  const n = w / 2, out = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const d = ((2 * y + dy) * w + 2 * x + dx) * 4, al = px[d + 3] + 1; r += px[d] * al; g += px[d + 1] * al; b += px[d + 2] * al; a += al; }
    const d = (y * n + x) * 4; out[d] = r / a; out[d + 1] = g / a; out[d + 2] = b / a; out[d + 3] = a / 4 - 1;
  }
  return out;
}

/** 512×512 RGBA → Pixelteil eines portrait.cdf-Eintrags (alle Mip-Stufen bis 1×1) */
export function encodePortrait(rgba: Uint8ClampedArray): Uint8Array {
  if (rgba.length !== PORTRAIT_SIZE * PORTRAIT_SIZE * 4) throw new Error('Porträt muss 512×512 sein');
  const out = new Uint8Array(CDF_PIXELS);
  let o = 0, cur = rgba, w = PORTRAIT_SIZE;
  while (true) {
    const part = encodeDxt5(cur, w, w); out.set(part, o); o += part.length;
    if (w === 1) break;
    cur = halve(cur, w); w /= 2;
  }
  if (o !== CDF_PIXELS) throw new Error(`Mip-Größe ${o} statt ${CDF_PIXELS}`);
  return out;
}

/** Schwarzen Hintergrund (vom Rand aus zusammenhängend) transparent machen, weiche Kante */
export function blackToAlpha(px: Uint8ClampedArray, w: number, h: number, hard = 16, soft = 48): Uint8ClampedArray {
  const out = new Uint8ClampedArray(px);
  const seen = new Uint8Array(w * h), stack: number[] = [];
  const dark = (i: number) => Math.max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
  for (let x = 0; x < w; x++) { stack.push(x, (h - 1) * w + x); }
  for (let y = 0; y < h; y++) { stack.push(y * w, y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop()!;
    if (seen[i]) continue; seen[i] = 1;
    const v = dark(i);
    if (v >= soft) continue;
    const al = v <= hard ? 0 : Math.round(255 * (v - hard) / (soft - hard));
    out[i * 4 + 3] = Math.min(out[i * 4 + 3], al);
    if (v > hard) continue; // nur über echten Hintergrund weiterlaufen
    const x = i % w, y = (i - x) / w;
    if (x > 0) stack.push(i - 1); if (x < w - 1) stack.push(i + 1); if (y > 0) stack.push(i - w); if (y < h - 1) stack.push(i + w);
  }
  return out;
}
