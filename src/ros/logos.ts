// Teamlogos aus dem 2K14-Mod-Ordner (logoNNN_wm.iff). Nur lokal gelesen, nie im Repo.
import { decodeDxt5 } from './portraits';

/** Datei-Nummer des Primärlogos je Teamkürzel (KMTS-Mod „NB4 2KI4 - 2K27“; nicht der 2K-Team-Index) */
export const LOGO_FILE: Record<string, number> = {
  PHI: 0, MIL: 1, WAS: 2, CHI: 3, CLE: 4, BOS: 5, LAC: 6, MEM: 8, ATL: 9, MIA: 10, NOP: 11, UTA: 12, SAC: 13, NYK: 14, LAL: 15,
  ORL: 16, DAL: 17, BKN: 18, DEN: 19, IND: 20, DET: 21, TOR: 22, HOU: 23, OKC: 24, SAS: 25, PHX: 26, MIN: 27, POR: 28, GSW: 29, CHA: 31,
};
export const logoFileName = (abbr: string) => LOGO_FILE[abbr] === undefined ? null : `logo${String(LOGO_FILE[abbr]).padStart(3, '0')}_wm.iff`;

export const IFF_MAGIC = 0xff3bef94;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(ds).arrayBuffer());
}

/** Blöcke einer .iff (Kopf + Blocktabelle, je Block evtl. „ZLIB“-gepackt) */
export async function iffBlocks(b: Uint8Array): Promise<Uint8Array[]> {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(0, true) !== IFF_MAGIC) throw new Error('Keine 2K-.iff-Datei');
  const n = dv.getUint32(0x10, true);
  const t = 0x14 + dv.getUint32(0x14, true) - 1;
  const out: Uint8Array[] = [];
  for (let i = 0; i < n; i++) {
    const e = t + 32 * i;
    const off = dv.getUint32(e + 20, true), len = dv.getUint32(e + 24, true);
    const raw = b.subarray(off, off + len);
    const zlib = raw[0] === 0x5a && raw[1] === 0x4c && raw[2] === 0x49 && raw[3] === 0x42; // "ZLIB"
    out.push(zlib ? await inflate(raw.subarray(16)) : raw);
  }
  return out;
}

export interface LogoImage { w: number; h: number; rgba: Uint8ClampedArray; colors: [string, string] | null }

const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');

/** Logo dekodieren, auf Wunsch eine kleinere Mip-Stufe (level 2 = 128×128 bei 512er-Logos). */
export async function decodeLogo(bytes: Uint8Array, level = 2): Promise<LogoImage> {
  const [head, px] = await iffBlocks(bytes);
  const hv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const dxt5 = String.fromCharCode(head[8], head[9], head[10], head[11]) === 'DXT5';
  const fmt = hv.getUint32(8, true);
  if (!dxt5 && fmt !== 21) throw new Error('Unbekanntes Texturformat');
  const W = hv.getUint16(0x68, true), H = hv.getUint16(0x6a, true);
  const size = (w: number, h: number) => dxt5 ? Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * 16 : w * h * 4;
  // Teamfarben stehen als Flecken in den Ecken der größten Stufe: (0,0) und (W−1,0)
  const top = dxt5 ? decodeDxt5(px.subarray(0, size(W, 4) ), W, 4) : bgra(px.subarray(0, W * 4 * 4), W, 4);
  const at = (x: number) => [top[x * 4], top[x * 4 + 1], top[x * 4 + 2], top[x * 4 + 3]];
  const a = at(0), b = at(W - 1);
  const colors: [string, string] | null = a[3] > 128 && b[3] > 128 ? [hex(a[0], a[1], a[2]), hex(b[0], b[1], b[2])] : null;
  let off = 0, w = W, h = H;
  for (let l = 0; l < level && w > 4 && off + size(w, h) + size(w >> 1, h >> 1) <= px.length; l++) { off += size(w, h); w >>= 1; h >>= 1; }
  const rgba = dxt5 ? decodeDxt5(px.subarray(off, off + size(w, h)), w, h) : bgra(px.subarray(off, off + size(w, h)), w, h);
  clearCorners(rgba, w, h);
  return { w, h, rgba, colors };
}

function bgra(src: Uint8Array, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { out[4 * i] = src[4 * i + 2]; out[4 * i + 1] = src[4 * i + 1]; out[4 * i + 2] = src[4 * i]; out[4 * i + 3] = src[4 * i + 3]; }
  return out;
}

/** Die Farbflecken in den vier Ecken entfernen (4×4 Pixel) */
export function clearCorners(px: Uint8ClampedArray, w: number, h: number) {
  const n = Math.min(4, w, h);
  for (const [x0, y0] of [[0, 0], [w - n, 0], [0, h - n], [w - n, h - n]])
    for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) px[(y * w + x) * 4 + 3] = 0;
}
