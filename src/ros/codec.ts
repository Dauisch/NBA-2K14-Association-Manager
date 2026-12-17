// NBA 2K14 Roster-Datei (.ROS) lesen und schreiben.
// Format (KeigeeDev/nba2k14-knowledged-base, am KMTS-26v9-Roster geprüft): 2.672.672 Bytes, Big Endian,
// CRC32 (zlib) über Byte 4..Ende an Byte 0, Kopf + 46 Tabellen-Einträge, dann ein durchgehender Bitstrom
// (MSB zuerst, nicht byte-ausgerichtet) ab Bit 4960, danach ein Text-Speicher (UTF-16 BE, nullterminiert).
// Ohne DOM/Node-Abhängigkeiten: läuft im Browser und in einem späteren Windows-Helfer gleich.

export const ROS_SIZE = 2_672_672;
export const ROS_MAGIC = 0x501551ae;
const BITSTREAM_START = 4960;

/** Bits je Datensatz für die Abschnitte 0x0102..0x012E (Quelle: Roster Lab SECTION_BITS). */
const SECTION_BITS: Record<number, number> = {
  0x102: 64, 0x103: 3644, 0x104: 3644, 0x105: 3644, 0x106: 3644, 0x107: 3644, 0x108: 32048, 0x109: 480,
  0x10a: 5764, 0x10b: 171, 0x10c: 134, 0x10d: 134, 0x10e: 134, 0x10f: 134, 0x110: 134, 0x111: 1148,
  0x112: 98, 0x113: 1721, 0x114: 1721, 0x115: 341, 0x116: 368, 0x117: 119, 0x118: 119, 0x119: 119,
  0x11a: 548, 0x11b: 816, 0x11c: 448, 0x11d: 208, 0x11e: 208, 0x11f: 208, 0x120: 208, 0x121: 208,
  0x122: 159, 0x123: 320, 0x124: 96, 0x125: 808, 0x126: 112, 0x127: 333, 0x128: 96, 0x129: 0, 0x12a: 0,
  0x12b: 1121, 0x12c: 64048, 0x12d: 449, 0x12e: 64048,
};

export const SEC = { players: 0x103, teams: 0x10a, heapA: 0x12f, heapB: 0x130 } as const;

/** Die 42 Ratings in Speicherreihenfolge (RED-MC-Schlüssel). */
export const RATING_KEYS = [
  'SShtCls', 'SShtMed', 'SBallHndl', 'SSht3PT', 'SShtFT', 'SShtLoP', 'SRunner', 'SLayUpStnd', 'SLayUp',
  'SLayUpSpin', 'SLayUpEuro', 'SLayUpHop', 'SStpThru', 'SDunk', 'SStdDunk', 'SShtInT', 'SShtOfD', 'SHustle',
  'SOffHDrib', 'SBallSec', 'SPass', 'SDLowPost', 'SOLowPost', 'SBlock', 'SHands', 'SSteal', 'SSpeed',
  'SStamina', 'SEmotion', 'SVertical', 'SOReb', 'SDReb', 'SDurab', 'SDAwar', 'SOAwar', 'SConsis', 'SOnBallD',
  'SQuick', 'SPOT', 'SStrength', 'SPstFdaway', 'SPstHook',
] as const;
export type RatingKey = (typeof RATING_KEYS)[number];

/** Feldpositionen im Spieler-Datensatz (Bit ab Datensatzbeginn, Breite). */
export const PF = {
  stamp: [0, 16], id: [16, 16], lastName: [32, 32], firstName: [64, 32], height: [128, 32], weight: [160, 32],
  team: [192, 32], birthYear: [273, 11], birthMonth: [284, 4], birthDay: [288, 5], number: [301, 7],
  face: [388, 28], pos: [456, 3],
  /** Porträt-Nummer (PortrID): Schlüssel in portrait.iff des Mods. Bit 498/16 hat meist denselben Wert (Gesicht png####.iff, 65535 = keins). Gefunden 13.12. am KMTS-Roster: 673 von 770 Porträts getroffen. */
  portrait: [256, 16], face2: [498, 16],
  /** Verletzungsart (0 = gesund); am Vergleich KMTS ASSOC ↔ ASSOC NOINJ gefunden (13.12.) */
  injury: [449, 7],
  /** Verletzungsdauer in Einheiten von 2 Tagen, Bits 489–497 (Luis 13.12.: 26 Tage → „2–4 Wochen“, 114 → „2–4 Monate“).
   *  Bit 498 gehört schon zu face2 (Gesichtsnummer): ein ungerader Tageswert setzte dort das oberste Bit,
   *  das Gesicht zeigte ins Leere und 2K14 stürzte ab (Roster 17.12., Luis). KMTS hat nur gerade Tageswerte. */
  injuryDays: [489, 9], yearsPro: [960, 5], playStyle: [1454, 5], cYear1: [1935, 26], cYear2: [1967, 26], // Jahr k (1–7) ab Bit 1935 + 32·(k−1), je 26 Bit; 0 = kein Vertragsjahr
  team2: [2313, 32], asaId: [2425, 16], id2: [2631, 16], ratings: [2844, 8],
} as const satisfies Record<string, readonly [number, number]>;

/** Feldpositionen im Team-Datensatz. */
export const TF = {
  stamp: [0, 16], id: [16, 16], roster: [32, 32], plNum: [1035, 5],
  /** Rotation: 10 Spieler-Verweise, 1–5 = Starter PG, SG, SF, PF, C, dann Bank (am KMTS-Roster abgelesen) */
  rotation: [1696, 32],
  /** 5 besondere Aufstellungen zu je 5 Spielern (z. B. Big, Small, Dreier, Defensive, Freiwurf) */
  lineups: [2016, 32],
  name: [672, 32], abbr: [704, 32], city: [736, 32], city2: [768, 32],
} as const satisfies Record<string, readonly [number, number]>;
export const ROSTER_SLOTS = 20;
export const ROTATION_SIZE = 10;
export const LINEUPS = 5;

export const CONTRACT_YEARS = 7;
export const FA_SLOTS = 1000; // Free-Agent-Liste (0x108): 1000 Verweise ab Bit 32, Anzahl (16 Bit) ab Bit 32032

export const POS_NAMES = ['PG', 'SG', 'SF', 'PF', 'C'] as const;

// ---------- CRC32 (zlib/IEEE) ----------
let crcTable: Uint32Array | null = null;
export function crc32(data: Uint8Array, from = 0, to = data.length): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = from; i < to; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------- Bits ----------
/** Liest `width` Bits (≤ 32) ab absoluter Bit-Position, MSB zuerst. */
export function readBits(buf: Uint8Array, bit: number, width: number): number {
  let v = 0;
  for (let i = 0; i < width; ) {
    const b = bit + i, byte = buf[b >> 3], off = b & 7;
    const take = Math.min(8 - off, width - i);
    const chunk = (byte >> (8 - off - take)) & ((1 << take) - 1);
    v = v * (1 << take) + chunk; // ohne Vorzeichenüberlauf bei 32 Bit
    i += take;
  }
  return v;
}

/** Schreibt `width` Bits (≤ 32) ab absoluter Bit-Position, MSB zuerst. */
export function writeBits(buf: Uint8Array, bit: number, width: number, value: number): void {
  if (value < 0 || value >= 2 ** width || !Number.isInteger(value)) throw new Error(`Wert ${value} passt nicht in ${width} Bit`);
  for (let i = width; i > 0; ) {
    const b = bit + i - 1; // niedrigstes noch offenes Bit
    const off = b & 7;
    const take = Math.min(off + 1, i);
    const shift = 7 - off;
    const mask = ((1 << take) - 1) << shift;
    const chunk = value % (1 << take);
    value = Math.floor(value / (1 << take));
    buf[b >> 3] = (buf[b >> 3] & ~mask) | (chunk << shift);
    i -= take;
  }
}

const f32 = new DataView(new ArrayBuffer(4));
function bitsToFloat(v: number): number { f32.setUint32(0, v); return f32.getFloat32(0); }
function floatToBits(x: number): number { f32.setFloat32(0, x); return f32.getUint32(0); }

// ---------- Datei ----------
export interface Section { stamp: number; hash: number; count: number; bits: number; start: number }

export interface RosFile {
  buf: Uint8Array;
  sections: Map<number, Section>;
  heapStart: number; // Bit-Position
}

export function parseRos(input: Uint8Array): RosFile {
  const buf = new Uint8Array(input); // eigene Kopie
  if (buf.length !== ROS_SIZE) throw new Error(`Falsche Größe ${buf.length} (erwartet ${ROS_SIZE})`);
  const dv = new DataView(buf.buffer);
  if (dv.getUint32(4) !== ROS_MAGIC) throw new Error('Keine .ROS-Datei (Magic falsch)');
  if (dv.getUint32(8) !== 5) throw new Error(`Formatkennung ${dv.getUint32(8)} statt 5`);
  const sections = new Map<number, Section>();
  // Eintrag i (Stempel 0x101+i): Hash des eigenen Abschnitts, Anzahl des NÄCHSTEN.
  let count = dv.getUint32(0x20); // Anzahl für 0x101
  let pos = BITSTREAM_START;
  for (let i = 0; i < 46; i++) {
    const stamp = 0x101 + i;
    const hash = dv.getUint32(0x24 + 12 * i + 4);
    const nextCount = dv.getUint32(0x24 + 12 * i + 8);
    if (stamp >= 0x102) {
      const bits = SECTION_BITS[stamp];
      sections.set(stamp, { stamp, hash, count, bits, start: pos });
      pos += bits * count;
    }
    count = nextCount;
  }
  const ros: RosFile = { buf, sections, heapStart: pos };
  for (const s of sections.values()) {
    if (s.count && s.bits && readBits(buf, s.start, 16) !== s.stamp)
      throw new Error(`Abschnitt ${s.stamp.toString(16)} beginnt nicht mit seinem Stempel – Layout weicht ab`);
  }
  return ros;
}

export function storedCrc(ros: RosFile): number { return new DataView(ros.buf.buffer).getUint32(0); }
export function computeCrc(ros: RosFile): number { return crc32(ros.buf, 4); }

/** CRC neu setzen und die fertigen Bytes liefern. */
export function serializeRos(ros: RosFile): Uint8Array {
  if (ros.buf.length !== ROS_SIZE) throw new Error('Dateigröße verändert');
  new DataView(ros.buf.buffer).setUint32(0, computeCrc(ros));
  return new Uint8Array(ros.buf);
}

export function recordBit(ros: RosFile, stamp: number, index: number): number {
  const s = ros.sections.get(stamp);
  if (!s || index < 0 || index >= s.count) throw new Error(`Datensatz ${stamp.toString(16)}/${index} existiert nicht`);
  return s.start + s.bits * index;
}

const field = (ros: RosFile, rec: number, f: readonly [number, number]) => readBits(ros.buf, rec + f[0], f[1]);
const setField = (ros: RosFile, rec: number, f: readonly [number, number], v: number) => writeBits(ros.buf, rec + f[0], f[1], v);

// ---------- Text-Speicher ----------
function heapBit(ros: RosFile, handle: number): number | null {
  const st = handle >>> 16, v = handle & 0xffff;
  if (st === SEC.heapA) return ros.heapStart + 16 * (v + 2);
  if (st === SEC.heapB) return ros.heapStart + 16 * (v + 32004);
  return null;
}

export function readString(ros: RosFile, handle: number): string {
  if (!handle) return '';
  let bit = heapBit(ros, handle);
  if (bit == null) return '';
  let s = '';
  for (let n = 0; n < 200; n++, bit += 16) {
    const c = readBits(ros.buf, bit, 16);
    if (!c) break;
    s += String.fromCharCode(c);
  }
  return s;
}

// ---------- Spieler ----------
export interface RosPlayer {
  index: number;
  id: number;
  firstName: string;
  lastName: string;
  heightCm: number;
  weightLb: number;
  teamRef: number; // Team-Index aus dem Spieler-Verweis, -1 = keiner
  birth: { year: number; month: number; day: number };
  number: number;
  pos: number;
  yearsPro: number;
  /** Gehalt je Vertragsjahr in Dollar (nur belegte Jahre, max. 7) */
  contract: number[];
  /** Verletzungsart (0 = gesund) und Ausfall in Tagen */
  injury: { type: number; days: number };
  asaId: number;
  /** Porträt-Nummer (PortrID) für portrait.iff */
  portrait: number;
  /** 42 ganze Werte 25–99 wie im Manager, Reihenfolge wie RATING_KEYS */
  ratings: number[];
  /** 42 exakte Dateiwerte (Rohwert / 3 + 25), nur zur Kontrolle */
  ratingsExact: number[];
}

export const RATING_MIN = 25;
export const RATING_MAX = 99; // 2K14 zeigt nur bis 99 (Luis 13.12.); die Datei könnte bis 110
/** Exakter Dateiwert (kann Kommastellen und Werte über 99 haben, z. B. aus KMTS). */
export const ratingFromRaw = (raw: number) => raw / 3 + 25;
/** Ganzzahliger Wert wie im Manager: abgeschnitten (99,7 zeigt 2K14 als 99) und auf 25–99 begrenzt. */
export const ratingShown = (raw: number) => Math.min(RATING_MAX, Math.max(RATING_MIN, Math.floor(raw / 3 + 25 + 1e-9)));
/** Manager-Wert → Rohwert: immer ganze Zahl 25–99, also Rohwert in Dreierschritten. */
export const ratingToRaw = (shown: number) => 3 * (Math.min(RATING_MAX, Math.max(RATING_MIN, Math.round(shown))) - 25);

function refIndex(ref: number, stamp: number): number {
  return ref >>> 16 === stamp ? ref & 0xffff : -1;
}

export function playerCount(ros: RosFile) { return ros.sections.get(SEC.players)!.count; }

export function readPlayer(ros: RosFile, i: number): RosPlayer {
  const r = recordBit(ros, SEC.players, i);
  const raws: number[] = [];
  for (let k = 0; k < 42; k++) raws.push(readBits(ros.buf, r + PF.ratings[0] + 8 * k, 8));
  return {
    index: i,
    id: field(ros, r, PF.id),
    firstName: readString(ros, field(ros, r, PF.firstName)),
    lastName: readString(ros, field(ros, r, PF.lastName)),
    heightCm: Math.round(bitsToFloat(field(ros, r, PF.height)) * 10) / 10,
    weightLb: Math.round(bitsToFloat(field(ros, r, PF.weight))),
    teamRef: refIndex(field(ros, r, PF.team), SEC.teams),
    birth: { year: field(ros, r, PF.birthYear), month: field(ros, r, PF.birthMonth), day: field(ros, r, PF.birthDay) },
    number: field(ros, r, PF.number),
    pos: field(ros, r, PF.pos),
    yearsPro: field(ros, r, PF.yearsPro),
    contract: readContract(ros, r),
    injury: { type: field(ros, r, PF.injury), days: 2 * field(ros, r, PF.injuryDays) },
    asaId: field(ros, r, PF.asaId),
    portrait: field(ros, r, PF.portrait),
    ratings: raws.map(ratingShown),
    ratingsExact: raws.map(ratingFromRaw),
  };
}

export function readPlayers(ros: RosFile): RosPlayer[] {
  const out: RosPlayer[] = [];
  for (let i = 0; i < playerCount(ros); i++) out.push(readPlayer(ros, i));
  return out;
}

export function setRating(ros: RosFile, player: number, key: RatingKey | number, shown: number) {
  const k = typeof key === 'number' ? key : RATING_KEYS.indexOf(key);
  if (k < 0 || k >= 42) throw new Error(`Unbekanntes Rating ${key}`);
  writeBits(ros.buf, recordBit(ros, SEC.players, player) + PF.ratings[0] + 8 * k, 8, ratingToRaw(shown));
}

/** Alle 42 Werte eines Spielers als ganze Zahlen 25–99 schreiben (z. B. beim ersten Schreiben aus dem Manager). */
export function setRatings(ros: RosFile, player: number, values: number[]) {
  if (values.length !== 42) throw new Error('Es müssen 42 Werte sein');
  values.forEach((v, k) => setRating(ros, player, k, v));
}

function readContract(ros: RosFile, rec: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < CONTRACT_YEARS; k++) {
    const v = readBits(ros.buf, rec + PF.cYear1[0] + 32 * k, 26);
    if (!v) break;
    out.push(v);
  }
  return out;
}

/** Gehalt eines Vertragsjahres (1–7) setzen. */
export function setSalary(ros: RosFile, player: number, year: number, dollars: number) {
  if (year < 1 || year > CONTRACT_YEARS) throw new Error(`Vertragsjahr ${year} gibt es nicht`);
  writeBits(ros.buf, recordBit(ros, SEC.players, player) + PF.cYear1[0] + 32 * (year - 1), 26, Math.round(dollars));
}

/** Ganzen Vertrag schreiben (Gehälter je Jahr), restliche Jahre werden geleert. */
export function setContract(ros: RosFile, player: number, salaries: number[]) {
  if (salaries.length > CONTRACT_YEARS) throw new Error(`Höchstens ${CONTRACT_YEARS} Vertragsjahre`);
  for (let k = 0; k < CONTRACT_YEARS; k++) setSalary(ros, player, k + 1, salaries[k] ?? 0);
}

/** Verletzung setzen (type 0 = gesund). Dauer in Tagen, gespeichert in 2-Tage-Schritten (max. 1022). */
export function setInjury(ros: RosFile, player: number, type: number, days: number) {
  const r = recordBit(ros, SEC.players, player);
  setField(ros, r, PF.injury, type);
  setField(ros, r, PF.injuryDays, type ? Math.min(511, Math.max(1, Math.round(days / 2))) : 0);
}

// ---------- Free Agents ----------
export function readFreeAgents(ros: RosFile): number[] {
  if (!ros.sections.get(0x108)?.count) return [];
  const r = recordBit(ros, 0x108, 0);
  const n = readBits(ros.buf, r + 32 + 32 * FA_SLOTS, 16);
  const out: number[] = [];
  for (let k = 0; k < n; k++) out.push(readBits(ros.buf, r + 32 + 32 * k, 32) & 0xffff);
  return out;
}

export function writeFreeAgents(ros: RosFile, ids: number[]) {
  if (ids.length > FA_SLOTS) throw new Error('Free-Agent-Liste voll');
  const r = recordBit(ros, 0x108, 0);
  for (let k = 0; k < FA_SLOTS; k++) writeBits(ros.buf, r + 32 + 32 * k, 32, k < ids.length ? SEC.players * 65536 + ids[k] : 0);
  writeBits(ros.buf, r + 32 + 32 * FA_SLOTS, 16, ids.length);
}

/** Spieler entlassen: aus dem Kader, Team-Verweise leeren, hinten an die Free-Agent-Liste. */
export function releasePlayer(ros: RosFile, p: number) {
  const from = readTeams(ros).find((t) => t.index < 30 && t.roster.includes(p));
  if (from) writeRoster(ros, from.index, from.roster.filter((x) => x !== p));
  const rec = recordBit(ros, SEC.players, p);
  setField(ros, rec, PF.team, 0);
  setField(ros, rec, PF.team2, 0);
  const fa = readFreeAgents(ros);
  if (!fa.includes(p)) writeFreeAgents(ros, [...fa, p]);
  if (from) rebuildRotation(ros, from.index);
}

/** Free Agent unter Vertrag nehmen: von der Liste nehmen und ins Team. */
export function signFreeAgent(ros: RosFile, p: number, to: number) {
  writeFreeAgents(ros, readFreeAgents(ros).filter((x) => x !== p));
  movePlayer(ros, p, to);
}

export function setNumber(ros: RosFile, player: number, n: number) {
  setField(ros, recordBit(ros, SEC.players, player), PF.number, n);
}

// ---------- Teams ----------
export interface RosTeam {
  index: number;
  name: string;
  abbr: string;
  city: string;
  plNum: number;
  roster: number[]; // Spieler-Indizes der gefüllten Kaderplätze
}

export function teamCount(ros: RosFile) { return ros.sections.get(SEC.teams)!.count; }

export function readTeam(ros: RosFile, t: number): RosTeam {
  const r = recordBit(ros, SEC.teams, t);
  const roster: number[] = [];
  for (let k = 0; k < ROSTER_SLOTS; k++) {
    const ref = readBits(ros.buf, r + TF.roster[0] + 32 * k, 32);
    if (ref) roster.push(ref & 0xffff);
  }
  return {
    index: t,
    name: readString(ros, field(ros, r, TF.name)),
    abbr: readString(ros, field(ros, r, TF.abbr)),
    city: readString(ros, field(ros, r, TF.city)),
    plNum: field(ros, r, TF.plNum),
    roster,
  };
}

export function readTeams(ros: RosFile): RosTeam[] {
  const out: RosTeam[] = [];
  for (let t = 0; t < teamCount(ros); t++) out.push(readTeam(ros, t));
  return out;
}

function writeRoster(ros: RosFile, t: number, players: number[]) {
  if (players.length > ROSTER_SLOTS) throw new Error(`Team ${t}: mehr als ${ROSTER_SLOTS} Spieler`);
  const r = recordBit(ros, SEC.teams, t);
  for (let k = 0; k < ROSTER_SLOTS; k++)
    writeBits(ros.buf, r + TF.roster[0] + 32 * k, 32, k < players.length ? SEC.players * 65536 + players[k] : 0);
  setField(ros, r, TF.plNum, players.length);
}

/** Spieler `p` aus seinem Team (laut Kaderplätzen) zu Team `to` bewegen; Kaderplätze ohne Lücken, PlNum, Verweise. */
export function movePlayer(ros: RosFile, p: number, to: number) {
  const teams = readTeams(ros);
  const from = teams.find((t) => t.index < 30 && t.roster.includes(p));
  if (from?.index === to) return;
  if (from) writeRoster(ros, from.index, from.roster.filter((x) => x !== p));
  writeRoster(ros, to, [...teams[to].roster, p]);
  const rec = recordBit(ros, SEC.players, p);
  const ref = SEC.teams * 65536 + to;
  setField(ros, rec, PF.team, ref);
  // Zweiter Team-Verweis ist in den Daten fast immer gleich dem ersten: mitziehen, wenn er es vorher war.
  if (from && field(ros, rec, PF.team2) === SEC.teams * 65536 + from.index) setField(ros, rec, PF.team2, ref);
  if (from) rebuildRotation(ros, from.index);
  rebuildRotation(ros, to, [p]);
}

/** Zwei Spieler zwischen ihren Teams tauschen (Kaderplatz bleibt an derselben Stelle). */
export function swapPlayers(ros: RosFile, a: number, b: number) {
  const teams = readTeams(ros);
  const ta = teams.find((t) => t.roster.includes(a)), tb = teams.find((t) => t.roster.includes(b));
  if (!ta || !tb) throw new Error('Beide Spieler müssen in einem Kader stehen');
  if (ta.index === tb.index) return;
  writeRoster(ros, ta.index, ta.roster.map((x) => (x === a ? b : x)));
  writeRoster(ros, tb.index, tb.roster.map((x) => (x === b ? a : x)));
  for (const [p, from, to] of [[a, ta.index, tb.index], [b, tb.index, ta.index]] as const) {
    const rec = recordBit(ros, SEC.players, p);
    const old = SEC.teams * 65536 + from, ref = SEC.teams * 65536 + to;
    if (field(ros, rec, PF.team) === old || field(ros, rec, PF.team) === 0) setField(ros, rec, PF.team, ref);
    if (field(ros, rec, PF.team2) === old) setField(ros, rec, PF.team2, ref);
  }
  rebuildRotation(ros, ta.index, [b]);
  rebuildRotation(ros, tb.index, [a]);
}

// ---------- Rotation nach Trades ----------
/** Grobe Stärke für die Aufstellung (bis die OVR-Formel steht): Mittel der Ratings ohne Potenzial/Emotion. */
export function rosterScore(p: RosPlayer): number {
  let sum = 0, n = 0;
  p.ratings.forEach((v, k) => { if (k !== 38 && k !== 28) { sum += v; n++; } });
  return sum / n;
}

const refList = (ros: RosFile, rec: number, at: number, n: number) => {
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const v = readBits(ros.buf, rec + at + 32 * k, 32);
    out.push(v >>> 16 === SEC.players ? v & 0xffff : -1);
  }
  return out;
};
const writeRefs = (ros: RosFile, rec: number, at: number, ids: number[]) =>
  ids.forEach((p, k) => writeBits(ros.buf, rec + at + 32 * k, 32, p < 0 ? 0 : SEC.players * 65536 + p));

/**
 * Kader, Rotation und Sonder-Aufstellungen eines Teams nach Zu- und Abgängen neu ordnen.
 * Wer bleibt, behält seinen Platz. Ein freier Starterplatz geht an den besten Spieler dieser Position
 * (sonst Nachbarposition); ein Neuzugang verdrängt den Starter seiner Position, wenn er stärker ist.
 * Kaderplätze werden in derselben Reihenfolge geschrieben (Starter zuerst), wie es KMTS hält.
 */
export function rebuildRotation(ros: RosFile, t: number, incoming: number[] = []) {
  const rec = recordBit(ros, SEC.teams, t);
  const team = readTeam(ros, t);
  const members = new Set(team.roster);
  const P = new Map(team.roster.map((i) => [i, readPlayer(ros, i)]));
  const score = (i: number) => rosterScore(P.get(i)!);
  const oldRot = refList(ros, rec, TF.rotation[0], ROTATION_SIZE);
  incoming = incoming.filter((i) => members.has(i));
  // Starter je Platz PG, SG, SF, PF, C mit echter Position (Luis 13.12.: Position vor bisheriger Startrolle).
  // Unter den Spielern einer Position haben bisherige Starter und Neuzugänge Vorrang, dann die Stärke.
  const wasStarter = new Set(oldRot.slice(0, 5));
  const pref = (i: number) => (wasStarter.has(i) || incoming.includes(i) ? 1000 : 0) + score(i);
  const starters: number[] = [-1, -1, -1, -1, -1];
  for (const dist of [0, 1, 2, 3, 4]) {
    for (let s = 0; s < 5; s++) {
      if (starters[s] >= 0) continue;
      const cand = team.roster.filter((i) => !starters.includes(i) && Math.abs(P.get(i)!.pos - s) === dist).sort((x, y) => pref(y) - pref(x));
      if (cand.length) starters[s] = cand[0];
    }
  }
  starters.splice(0, 5, ...starters.filter((x) => x >= 0));
  const u = new Set(starters);
  // Bank: bisherige Reihenfolge (Rotation, dann Kaderplätze), Neuzugänge nach Stärke einsortiert
  const prevOrder = [...oldRot, ...team.roster].filter((i, k, a) => i >= 0 && members.has(i) && !u.has(i) && a.indexOf(i) === k);
  const bench = prevOrder.filter((i) => !incoming.includes(i));
  for (const i of incoming.filter((x) => !u.has(x)).sort((a, b) => score(b) - score(a))) {
    const k = bench.findIndex((b) => score(i) > score(b));
    bench.splice(k < 0 ? bench.length : k, 0, i);
  }
  const order = [...starters, ...bench];
  writeRoster(ros, t, order);
  writeRefs(ros, rec, TF.rotation[0], Array.from({ length: ROTATION_SIZE }, (_, k) => order[k] ?? -1));
  // Sonder-Aufstellungen: Abgänge durch den besten freien Spieler derselben (sonst ähnlichsten) Position ersetzen
  for (let l = 0; l < LINEUPS; l++) {
    const at = TF.lineups[0] + 32 * 5 * l;
    const five = refList(ros, rec, at, 5);
    if (five.every((x) => x < 0)) continue;
    const old = five.map((x) => x);
    for (let k = 0; k < 5; k++) {
      if (five[k] >= 0 && members.has(five[k])) continue;
      const wantPos = old[k] >= 0 ? readPlayer(ros, old[k]).pos : k;
      const cand = order.filter((i) => !five.includes(i)).sort((a, b) =>
        Math.abs(P.get(a)!.pos - wantPos) - Math.abs(P.get(b)!.pos - wantPos) || score(b) - score(a));
      five[k] = cand[0] ?? -1;
    }
    writeRefs(ros, rec, at, five);
  }
}

// ---------- Prüfungen vor dem Schreiben ----------
/** Regelverstöße. Mit `base` (Original vor dem Bearbeiten) nur die neu hinzugekommenen:
 *  echte Roster enthalten einzelne Altlasten (z. B. Gesichtsblock 0 bei Spielern, die trotzdem laufen). */
export function validateRos(ros: RosFile, base?: RosFile): string[] {
  if (base) {
    const old = new Set(validateRos(base));
    return validateRos(ros).filter((e) => !old.has(e));
  }
  const errs: string[] = [];
  if (ros.buf.length !== ROS_SIZE) errs.push('Dateigröße verändert');
  const seen = new Map<number, number>();
  const owner = new Map<number, number>();
  for (let t = 0; t < teamCount(ros); t++) {
    const r = recordBit(ros, SEC.teams, t);
    let filled = 0, gap = false;
    for (let k = 0; k < ROSTER_SLOTS; k++) {
      const ref = readBits(ros.buf, r + TF.roster[0] + 32 * k, 32);
      if (ref) {
        if (gap) errs.push(`Team ${t}: Lücke in den Kaderplätzen`);
        filled++;
        const p = ref & 0xffff;
        if (owner.has(p) && t < 30) errs.push(`Spieler ${p} steht in Team ${owner.get(p)} und ${t}`);
        if (t < 30) owner.set(p, t);
      } else gap = true;
    }
    if (t < 30) {
      const own = new Set(refList(ros, r, TF.roster[0], ROSTER_SLOTS).filter((x) => x >= 0));
      for (const p of refList(ros, r, TF.rotation[0], ROTATION_SIZE + 0)) if (p >= 0 && !own.has(p)) errs.push(`Team ${t}: Rotation enthält fremden Spieler ${p}`);
      for (const p of refList(ros, r, TF.lineups[0], 5 * LINEUPS)) if (p >= 0 && !own.has(p)) errs.push(`Team ${t}: Aufstellung enthält fremden Spieler ${p}`);
    }
    if (field(ros, r, TF.plNum) !== filled) errs.push(`Team ${t}: PlNum ${field(ros, r, TF.plNum)} ≠ ${filled} Spieler`);
  }
  for (const p of readFreeAgents(ros)) if (owner.has(p)) errs.push(`Free Agent ${p} steht im Kader von Team ${owner.get(p)}`);
  for (let i = 0; i < playerCount(ros); i++) {
    const r = recordBit(ros, SEC.players, i);
    if (field(ros, r, PF.face) === 0) errs.push(`Spieler ${i}: Gesichtsblock ist null (Absturz)`);
    const asa = field(ros, r, PF.asaId);
    const fn = field(ros, r, PF.firstName);
    if (asa && fn) {
      if (seen.has(asa)) errs.push(`ASA_ID ${asa} doppelt (Spieler ${seen.get(asa)} und ${i})`);
      seen.set(asa, i);
    }
  }
  return errs;
}

// ---------- Team-Plätze tauschen (Schnellspiel: Partie vorn) ----------
/**
 * Stellen, an denen Verweise auf Teams (0x010A << 16 | Index) stehen, je Abschnitt Bit-Versatz im Datensatz.
 * Gefunden per Musterscan der KMTS-Datei (16.12.): Spieler (Team, Team2, Draft-Team u. a.), Team-Selbstverweis,
 * Spielerstatistik, Spielpläne, Sonder-Rotationen.
 */
const TEAM_REFS: [number, number[]][] = [[0x103, [192, 352, 1356, 2281, 2313]], [0x10a, [0]], [0x115, [32, 64]], [0x11c, [32]], [0x124, [32]], [0x126, [32, 64]], [0x128, [32, 64]]];

/** Zwei Team-Datensätze vollständig tauschen und alle bekannten Verweise mitziehen. */
export function swapTeamSlots(ros: RosFile, x: number, y: number) {
  if (x === y) return;
  const s = ros.sections.get(SEC.teams)!;
  const ax = recordBit(ros, SEC.teams, x), ay = recordBit(ros, SEC.teams, y);
  for (let i = 0; i < s.bits; i += 32) {
    const w = Math.min(32, s.bits - i);
    const a = readBits(ros.buf, ax + i, w), b = readBits(ros.buf, ay + i, w);
    writeBits(ros.buf, ax + i, w, b); writeBits(ros.buf, ay + i, w, a);
  }
  const rx = SEC.teams * 65536 + x, ry = SEC.teams * 65536 + y;
  for (const [stamp, offs] of TEAM_REFS) {
    const sec = ros.sections.get(stamp); if (!sec) continue;
    for (let r = 0; r < sec.count; r++) for (const o of offs) {
      if (o + 32 > sec.bits) continue;
      const bit = sec.start + sec.bits * r + o, v = readBits(ros.buf, bit, 32);
      if (v === rx) writeBits(ros.buf, bit, 32, ry); else if (v === ry) writeBits(ros.buf, bit, 32, rx);
    }
  }
}

/**
 * Schnellspiel: 2K zeigt in der Mitte die Spiele des heutigen Tages aus dem Spielplan (ScheduleBase_82, 0x10C)
 * und wählt eins davon vor (Luis 16.12.). Datensatz: Bit 32 Datum (obere 16 Bit = Tag), Bit 64 Heim (16), Bit 80 Gast (16).
 * Tag 0x3570 = 16.12.2026 (KMTS 26v9). Alle Spiele des Tages werden auf die Partie gesetzt.
 */
export const SCHEDULE = 0x10c;
const DAY_ANCHOR = { day: 0x3570, utc: Date.UTC(2026, 11, 16) };
export function scheduleDay(date: Date) {
  return DAY_ANCHOR.day + Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - DAY_ANCHOR.utc) / 864e5);
}
export function partieHeute(ros: RosFile, home: number, away: number, date = new Date()): number {
  const s = ros.sections.get(SCHEDULE); if (!s) return 0;
  const day = scheduleDay(date); let n = 0;
  for (let i = 0; i < s.count; i++) {
    const b = s.start + s.bits * i;
    if (Math.floor(readBits(ros.buf, b + 32, 32) / 65536) !== day) continue;
    writeBits(ros.buf, b + 64, 16, home); writeBits(ros.buf, b + 80, 16, away); n++;
  }
  return n;
}
