// Kopfdateien (Cyberfaces) png<Nr>.iff aus dem 2K14-Mod-Ordner. Nur lokal gelesen und geschrieben, nie im Repo.
// Aufbau (16.12. an zwei KMTS-Köpfen geprüft): .iff mit zwei ZLIB-Blöcken. Block 0 = Beschreibung (Skelett, Blendshapes,
// Texturköpfe), Block 1 = Daten (Modell, Texturen). Die Gesichtstextur (face_color, 512×512 DXT5 mit allen Mips bis 1×1)
// sind die letzten 349.552 Byte von Block 1. Nach den Blöcken folgt ein Anhang (Metadaten), der unverändert bleibt.
// Kopf: u32 LE @0 Magic, u32 BE @4 Datenbeginn, u32 BE @8 Ende der Blöcke = Beginn des Anhangs, u32 @0x10 Blockanzahl,
// Tabelle ab 0x14 + u32 − 1, je Block 32 Byte (+16 Rohgröße, +20 Offset, +24 Länge). ZLIB-Block: "ZLIB", u32 BE Rohgröße,
// u32 BE Länge samt 16-Byte-Kopf, 4 Byte 0, dann zlib-Strom.
import { decodeDxt5, encodePortrait, CDF_PIXELS, PORTRAIT_SIZE, DXT5_BYTES } from './portraits';
import { IFF_MAGIC } from './logos';

export const FACE_SIZE = PORTRAIT_SIZE; // 512
export const FACE_BYTES = CDF_PIXELS;   // 349.552 (DXT5 512² mit Mips)

async function pipe(data: Uint8Array, s: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(s)).arrayBuffer());
}

interface Layout { dv: DataView; table: number; count: number }
function layout(b: Uint8Array): Layout {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(0, true) !== IFF_MAGIC) throw new Error('Keine 2K-.iff-Datei');
  const count = dv.getUint32(0x10, true), table = 0x14 + dv.getUint32(0x14, true) - 1;
  if (count < 2) throw new Error('Keine Kopfdatei (zu wenige Blöcke)');
  return { dv, table, count };
}
const isZlib = (b: Uint8Array, o: number) => b[o] === 0x5a && b[o + 1] === 0x4c && b[o + 2] === 0x49 && b[o + 3] === 0x42;

async function lastBlock(b: Uint8Array) {
  const { dv, table, count } = layout(b);
  const e = table + 32 * (count - 1);
  const off = dv.getUint32(e + 20, true), len = dv.getUint32(e + 24, true);
  if (!isZlib(b, off)) throw new Error('Datenblock ist nicht gepackt');
  const data = await pipe(b.subarray(off + 16, off + len), new DecompressionStream('deflate'));
  if (data.length < FACE_BYTES) throw new Error('Datenblock zu klein für eine Gesichtstextur');
  return { e, off, len, data };
}

/** Gesichtstextur eines Kopfes als 512×512 RGBA */
export async function readHeadFace(b: Uint8Array): Promise<Uint8ClampedArray> {
  const { data } = await lastBlock(b);
  const at = data.length - FACE_BYTES;
  return decodeDxt5(data.subarray(at, at + DXT5_BYTES), FACE_SIZE, FACE_SIZE);
}

/** Neue Kopfdatei: Kopie von b mit ersetzter Gesichtstextur (512×512 RGBA). Modell und alle anderen Teile bleiben.
 *  Der Alphakanal der Textur ist im Original belegt (Mittel ~166, vermutlich Glanz): beim Ändern nur RGB ersetzen. */
export async function writeHeadFace(b: Uint8Array, rgba: Uint8ClampedArray): Promise<Uint8Array> {
  const { e, off, len, data } = await lastBlock(b);
  const { dv } = layout(b);
  const end = dv.getUint32(8, false);
  if (end !== off + len) throw new Error('Unerwarteter Aufbau: Datenblock ist nicht der letzte');
  const next = data.slice(); next.set(encodePortrait(rgba), data.length - FACE_BYTES);
  const z = await pipe(next, new CompressionStream('deflate'));
  const blk = new Uint8Array(16 + z.length); blk.set(b.subarray(off, off + 16)); blk.set(z, 16);
  const bv = new DataView(blk.buffer); bv.setUint32(4, next.length, false); bv.setUint32(8, blk.length, false);
  const out = new Uint8Array(off + blk.length + (b.length - end));
  out.set(b.subarray(0, off)); out.set(blk, off); out.set(b.subarray(end), off + blk.length);
  const ov = new DataView(out.buffer);
  ov.setUint32(8, off + blk.length, false);
  ov.setUint32(e + 24, blk.length, true);
  return out;
}
