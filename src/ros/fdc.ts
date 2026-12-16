// NBA 2K14 Draft-Klasse (.FDC) lesen und Gedraftete in eine .ROS schreiben.
// Format (16.12. an den KMTS-Klassen 2027–2030 entschlüsselt): 77.472 Bytes, CRC32 (zlib) über Byte 4..Ende
// an Byte 0 (Big Endian), Magic f5 0b 03 69 an Byte 4, Dateigröße an Byte 12 (BE). Ab Byte 20 folgen
// 80 Datensätze à 968 Byte, Little Endian. Der vordere Teil eines Datensatzes hat dieselben Bit-Positionen
// wie der Spieler-Datensatz der .ROS, nur als 64-Bit-Wörter (LE, Bitfelder ab dem niedrigsten Bit):
// Wert = (Wort an Byte 8·⌊o/64⌋ >> (o mod 64)) & Maske. Danach weicht das Layout ab; Ratings (42 Byte),
// Tendenzen (58 Byte) und die Namen (UTF-16 LE, nullterminiert) liegen byteweise an festen Stellen.
// Keine Spielerdaten im Repo: Namen kommen nur aus der Datei des Nutzers.
import {
  crc32, readBits, writeBits, recordBit, readPlayer, playerCount, readTeams, readFreeAgents,
  setRatings, ratingShown, readString, releasePlayer, writeFreeAgents, PF, SEC, type RosFile,
} from './codec';

export const FDC_MAGIC = 0xf50b0369;
export const FDC_HEAD = 20;
export const FDC_REC = 968;
const AT = { ratings: 388, tendencies: 430, names: 588 } as const;
/** Tendenzen liegen in der .ROS direkt hinter den 42 Ratings bis zum Datensatzende (58 Byte). */
const ROS_TENDENCIES = 2844 + 42 * 8;
const TENDENCIES = 58;

export interface FdcProspect {
  /** Datensatz in der Datei */
  index: number;
  firstName: string;
  lastName: string;
  heightCm: number;
  weightLb: number;
  /** 0–4 = PG..C, pos2 = zweite Position */
  pos: number;
  pos2: number;
  /** Alter zum Draft. Die Datei speichert das Geburtsjahr relativ (9–12 bei den KMTS-Klassen);
   *  angenommen: Alter = Wert + 9 (Top-Talente 19, College-Senioren 21). Ungeprüft. */
  age: number;
  birthMonth: number;
  birthDay: number;
  /** Porträt-Nummer (PortrID) wie in der .ROS */
  portrait: number;
  /** 42 Ratings als ganze Werte 25–99 (Reihenfolge RATING_KEYS) */
  ratings: number[];
}

const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Feld im vorderen Teil eines Datensatzes, mit Bit-Position wie in der .ROS. */
function rosField(b: Uint8Array, rec: number, o: number, w: number): number {
  const at = rec + 8 * Math.floor(o / 64);
  const q = dv(b).getBigUint64(at, true);
  return Number((q >> BigInt(o % 64)) & ((1n << BigInt(w)) - 1n));
}

function readName(b: Uint8Array, at: number, end: number): [string, number] {
  let s = '';
  const d = dv(b);
  while (at + 1 < end) {
    const c = d.getUint16(at, true); at += 2;
    if (!c) break;
    s += String.fromCharCode(c);
  }
  return [s, at];
}

export function fdcCount(b: Uint8Array) { return Math.floor((b.length - FDC_HEAD) / FDC_REC); }
const recAt = (i: number) => FDC_HEAD + i * FDC_REC;

/** Prüft Magic, Größe und Prüfsumme; wirft bei fremden oder beschädigten Dateien. */
export function checkFdc(b: Uint8Array) {
  if (b.length < FDC_HEAD + FDC_REC) throw new Error('Datei zu klein für eine Draft-Klasse');
  const d = dv(b);
  if (d.getUint32(4) !== FDC_MAGIC) throw new Error('Keine NBA-2K14-Draft-Klasse (.FDC)');
  if (d.getUint32(12) !== b.length) throw new Error('Dateigröße passt nicht zum Dateikopf');
  if ((d.getUint32(0) >>> 0) !== crc32(b, 4)) throw new Error('Prüfsumme falsch, Datei beschädigt');
}

export function readProspect(b: Uint8Array, i: number): FdcProspect {
  const r = recAt(i), d = dv(b);
  const [lastName, next] = readName(b, r + AT.names, r + FDC_REC);
  const [firstName] = readName(b, next, r + FDC_REC);
  const ratings: number[] = [];
  for (let k = 0; k < 42; k++) ratings.push(ratingShown(b[r + AT.ratings + k]));
  return {
    index: i, firstName, lastName,
    heightCm: Math.round(d.getFloat32(r + 16, true) * 10) / 10,
    weightLb: Math.round(d.getFloat32(r + 20, true)),
    pos: rosField(b, r, PF.pos[0], 3), pos2: rosField(b, r, 459, 3),
    age: rosField(b, r, PF.birthYear[0], PF.birthYear[1]) + 9,
    birthMonth: rosField(b, r, PF.birthMonth[0], 4) || 1, birthDay: rosField(b, r, PF.birthDay[0], 5) || 1,
    portrait: rosField(b, r, PF.portrait[0], 16),
    ratings,
  };
}

/** Alle Talente der Datei (leere Datensätze ohne Namen fallen weg). */
export function parseFdc(b: Uint8Array): FdcProspect[] {
  checkFdc(b);
  const out: FdcProspect[] = [];
  for (let i = 0; i < fdcCount(b); i++) {
    const p = readProspect(b, i);
    if (p.firstName || p.lastName) out.push(p);
  }
  return out;
}

/** Jahrgang aus dem Dateinamen („KMTS2K Draft 2027.FDC“), sonst null. */
export function fdcYear(fileName: string): number | null {
  const m = fileName.match(/(20[2-9]\d)/);
  return m ? +m[1] : null;
}

// ---------- Base64 (Spielstand speichert die Datei, damit spätere Jahrgänge und das Schreiben sie haben) ----------
export function toB64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(s: string): Uint8Array {
  const t = atob(s), out = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i);
  return out;
}

// ---------- In die .ROS schreiben ----------
/** Belegte Zeichen im Text-Speicher A (inkl. Nullzeichen); steht hinter der Abschnittstabelle (Kapazität davor). */
const HEAP_A_CAP = 0x24c, HEAP_A_USED = 0x250;

/** Text hinten an den Text-Speicher A anhängen; liefert den Verweis für ein Namensfeld. */
export function appendString(ros: RosFile, text: string): number {
  const d = dv(ros.buf);
  const cap = d.getUint32(HEAP_A_CAP), used = d.getUint32(HEAP_A_USED);
  if (cap !== 32000 || used > cap) throw new Error('Text-Speicher der .ROS hat ein unbekanntes Format');
  const need = text.length + 1;
  if (used + need > cap) throw new Error('Kein Platz mehr für neue Namen in der .ROS');
  let bit = ros.heapStart + 16 * (used + 2);
  for (let k = 0; k < text.length; k++, bit += 16) writeBits(ros.buf, bit, 16, text.charCodeAt(k));
  writeBits(ros.buf, bit, 16, 0);
  d.setUint32(HEAP_A_USED, used + need);
  return SEC.heapA * 65536 + used;
}

/**
 * Freie Plätze für Gedraftete: Spieler-Datensätze, die in keinem Kader (auch nicht All-Star-/Euro-Teams) und
 * nicht auf der Free-Agent-Liste stehen und einen gültigen Gesichtsblock haben. Älteste zuerst
 * (Ehemalige ohne Verein, die der Manager nicht kennt; keine „****“-Vorlagen). `taken` = Plätze, die der Spielstand schon kennt.
 */
export function freeSlots(ros: RosFile, taken: Set<number>): number[] {
  const used = new Set<number>(readFreeAgents(ros));
  for (const t of readTeams(ros)) for (const p of t.roster) used.add(p);
  const out: { i: number; y: number }[] = [];
  for (let i = 0; i < playerCount(ros); i++) {
    if (used.has(i) || taken.has(i)) continue;
    if (!usableSlot(ros, i)) continue;
    const rec = recordBit(ros, SEC.players, i);
    out.push({ i, y: readBits(ros.buf, rec + PF.birthYear[0], PF.birthYear[1]) });
  }
  return out.sort((a, b) => a.y - b.y || a.i - b.i).map(x => x.i);
}

/** Taugt der Datensatz als Platz für einen Gedrafteten? (im Spiel sichtbar, keine leere Vorlage) */
export function usableSlot(ros: RosFile, i: number): boolean {
  const rec = recordBit(ros, SEC.players, i);
  // Gesichtsblock muss auf einen Gesichtsdatensatz zeigen
  if (readBits(ros.buf, rec + PF.face[0], PF.face[1]) >>> 16 !== 0x11b) return false;
  const last = readBits(ros.buf, rec + PF.lastName[0], 32);
  // „****“-Datensätze sind leere Vorlagen des Spiels: dort eingetragene Spieler zeigt 2K14 nicht an (Spieltest 16.12.)
  if (!last || readString(ros, last).startsWith('*')) return false;
  // Nur Plätze mit eigenem Gesicht (png####.iff): ohne es ist der Körper im Spiel unsichtbar (Spieltest 16.12.)
  const f2 = readBits(ros.buf, rec + PF.face2[0], PF.face2[1]);
  return !!f2 && f2 !== 65535;
}

/** Spieler aus Kader und Free-Agent-Liste nehmen (sein Platz wird für einen Gedrafteten frei). */
export function detachPlayer(ros: RosFile, i: number) {
  releasePlayer(ros, i);
  writeFreeAgents(ros, readFreeAgents(ros).filter(x => x !== i));
}

/** Passendsten freien Platz wählen: ähnliche Größe (Körpermodell) und Position. */
export function pickSlot(ros: RosFile, slots: number[], p: FdcProspect): number {
  let best = -1, score = Infinity;
  // Unter den nächsten 40 freien Plätzen den ähnlichsten Körper nehmen
  for (const i of slots.slice(0, 40)) {
    const rp = readPlayer(ros, i);
    const sc = Math.abs(rp.heightCm - p.heightCm) + (rp.pos === p.pos ? 0 : 4) + Math.abs(rp.weightLb - p.weightLb) / 10;
    if (sc < score) { score = sc; best = i; }
  }
  if (best < 0) throw new Error('Kein freier Spielerplatz mehr in der .ROS');
  return best;
}

/**
 * Talent aus der Draft-Klasse in den Datensatz `slot` schreiben. Gesichtsblock, ASA-ID, Körper- und
 * Aussehensdaten des Platzes bleiben (gültig, damit der Spieler im Spiel sichtbar ist); neu sind Name, Größe,
 * Gewicht, Geburtstag, Positionen, Porträt-Nummer (aus der .FDC), Ratings und Tendenzen. Das Gesicht (png####.iff,
 * Bit 498) bleibt das des Platzes: mit 65535 oder 0 war der Körper unsichtbar, mit dem Gesicht des Platzes sichtbar
 * (Spieltests 16.12., BMTEST6–8). `face` nur für Tests.
 * Team, Vertrag und Nummer setzt der Export danach wie bei jedem Spieler.
 */
export function writeProspect(ros: RosFile, slot: number, fdc: Uint8Array, p: FdcProspect, birthYear: number, ratings: number[], face?: { portrait: number; face2: number }) {
  const rec = recordBit(ros, SEC.players, slot), r = recAt(p.index);
  const set = (o: number, w: number, v: number) => writeBits(ros.buf, rec + o, w, v);
  set(PF.lastName[0], 32, appendString(ros, p.lastName));
  set(PF.firstName[0], 32, appendString(ros, p.firstName));
  set(PF.height[0], 32, dv(fdc).getUint32(r + 16, true));
  set(PF.weight[0], 32, dv(fdc).getUint32(r + 20, true));
  set(PF.birthYear[0], PF.birthYear[1], birthYear);
  set(PF.birthMonth[0], 4, p.birthMonth);
  set(PF.birthDay[0], 5, p.birthDay);
  set(PF.pos[0], 3, p.pos);
  set(459, 3, p.pos2);
  set(PF.portrait[0], 16, face?.portrait ?? p.portrait);
  if (face) set(PF.face2[0], 16, face.face2);
  set(PF.yearsPro[0], PF.yearsPro[1], 0);
  set(PF.number[0], PF.number[1], 0);
  set(PF.injury[0], PF.injury[1], 0);
  set(PF.injuryDays[0], PF.injuryDays[1], 0);
  set(PF.team[0], 32, 0);
  set(PF.team2[0], 32, 0);
  for (let k = 0; k < 7; k++) set(PF.cYear1[0] + 32 * k, 26, 0);
  setRatings(ros, slot, ratings);
  for (let k = 0; k < TENDENCIES; k++) set(ROS_TENDENCIES + 8 * k, 8, fdc[r + AT.tendencies + k]);
}

/** Zweiten Team-Verweis an den ersten angleichen (bei Neuzugängen ohne Vorgeschichte). */
export function syncTeam2(ros: RosFile, slot: number) {
  const rec = recordBit(ros, SEC.players, slot);
  writeBits(ros.buf, rec + PF.team2[0], 32, readBits(ros.buf, rec + PF.team[0], 32));
}
