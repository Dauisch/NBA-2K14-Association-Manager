// 2K14-Karriere: Spielwelt aus einer NBA-2K14-Roster-Datei (.ROS) anlegen.
// Die 42 Ratings aus 2K bleiben am Spieler (p.ext2k.r) und sind die Wahrheit; die Manager-Attribute werden daraus abgeleitet.
import type { Player, Pos, Ratings, RatingKey, Injury } from '../engine/types';
import { gameRating } from '../ros/ovr2k';
import { POSITIONS } from '../engine/types';
import { refreshPlayer } from '../engine/ratings';
import { Rng, clamp } from '../engine/rng';
import { generatePlayer } from '../data/generate';
import {
  parseRos, readPlayers, readTeams, readFreeAgents, RATING_KEYS, type RosPlayer, type RatingKey as Key2k,
} from '../ros/codec';
import type { DbFile } from './create';
import type { FdcProspect } from '../ros/fdc';
import nbaBase from '../data/nba-base.json';
import { lookupPlayerFact } from '../data/player-facts';

/** 2K-Kürzel, die von der Datenbank abweichen */
const ABBR_ALIAS: Record<string, string> = { WSH: 'WAS', SA: 'SAS', NO: 'NOP', GS: 'GSW', NY: 'NYK', PHO: 'PHX', UTAH: 'UTA' };

export interface Import2k {
  fileName: string;
  /** Draft-Klassen (.FDC) je Draft-Jahr als Base64, optional beim Anlegen gewählt */
  fdc?: Record<number, string>;
  /** Manager-Team-ID → Spieler aus der Datei, in Kaderreihenfolge (Starter zuerst) */
  teams: Record<string, RosPlayer[]>;
  /** Manager-Team-ID → 2K-Team-Nummer */
  teamMap: Record<string, number>;
  freeAgents: RosPlayer[];
  /** Manager-Team-ID → Teamname aus der Datei (Namen stehen nie im Code, nur in der .ROS des Nutzers) */
  names: Record<string, string>;
  /** Faktor Datei-Gehalt → Manager-Gehalt (KMTS rechnet Gehälter auf 2K14-Niveau herunter) */
  salaryScale: number;
}

/** NBA-Grundgerüst ohne Namen (Städte, Konferenzen, Kürzel). Teamnamen kommen erst mit der .ROS (dbFrom2k). */
export function nbaOnlyDb(): DbFile {
  const db = nbaBase as unknown as DbFile;
  return { ...db, leagues: db.leagues.map(l => ({ ...l })), teams: db.teams.map(t => ({ ...t })) };
}

/** Spielwelt-Datenbank aus einer gelesenen .ROS: Grundgerüst + Teamnamen aus der Datei */
export function dbFrom2k(imp: Import2k): DbFile {
  const db = nbaOnlyDb();
  for (const t of db.teams) { const n = imp.names[t.id]; if (n) { t.name = n; t.full = `${t.city} ${n}`; } }
  return { ...db, ros2k: imp };
}

/** Liest die .ROS und ordnet die 30 NBA-Teams den Manager-Teams zu. Wirft bei fremden oder kaputten Dateien. */
export function read2k(bytes: Uint8Array, fileName = 'Roster.ROS'): Import2k {
  const ros = parseRos(bytes);
  const players = readPlayers(ros);
  const rosTeams = readTeams(ros).slice(0, 30);
  const db = nbaOnlyDb();
  const byAbbr = new Map(db.teams.map(t => [t.abbr, t.id]));
  const teams: Record<string, RosPlayer[]> = {}, teamMap: Record<string, number> = {}, names: Record<string, string> = {};
  for (const t of rosTeams) {
    const id = byAbbr.get(ABBR_ALIAS[t.abbr] ?? t.abbr);
    if (!id) throw new Error(`Team ${t.city} ${t.name} (${t.abbr}) passt zu keinem NBA-Team`);
    teamMap[id] = t.index; names[id] = t.name.trim() || t.city.trim() || t.abbr;
    teams[id] = t.roster.map(i => players[i]);
  }
  if (Object.keys(teamMap).length !== 30) throw new Error('Die Datei enthält keine 30 NBA-Teams');
  const onTeam = new Set(rosTeams.flatMap(t => t.roster));
  const freeAgents = readFreeAgents(ros).filter(i => !onTeam.has(i)).map(i => players[i]).filter(p => p.firstName || p.lastName);
  // Gehälter: Median der Team-Gehaltssumme auf rund 110 % des Manager-Caps bringen
  const cap = db.leagues[0].salaryCap;
  const pay = Object.values(teams).map(ps => ps.reduce((x, p) => x + (p.contract[0] ?? 0), 0)).sort((a, b) => a - b);
  const median = pay[15] || cap;
  return { fileName, teams, teamMap, names, freeAgents, salaryScale: (cap * 1.1) / median };
}

// ---------- 2K-Werte → Manager-Attribute ----------
export type Mix = [Key2k, number][];
/** Welche 2K-Werte ein Manager-Attribut bilden (Gewichte). Leadership, Teamwork, Work Ethic kennt 2K nicht. */
export const MIX: Partial<Record<RatingKey, Mix>> = {
  three: [['SSht3PT', 1]], mid: [['SShtMed', 0.7], ['SShtOfD', 0.3]], ft: [['SShtFT', 1]],
  shotIQ: [['SOAwar', 0.6], ['SConsis', 0.4]],
  close: [['SShtCls', 0.4], ['SLayUp', 0.35], ['SShtInT', 0.25]], dunk: [['SDunk', 0.6], ['SStdDunk', 0.4]],
  post: [['SOLowPost', 0.5], ['SPstFdaway', 0.25], ['SPstHook', 0.25]],
  drawFoul: [['SShtInT', 0.5], ['SLayUp', 0.25], ['SStrength', 0.25]],
  handle: [['SBallHndl', 0.6], ['SOffHDrib', 0.2], ['SBallSec', 0.2]], pass: [['SPass', 1]],
  vision: [['SPass', 0.5], ['SOAwar', 0.5]], speedBall: [['SSpeed', 0.5], ['SBallHndl', 0.3], ['SQuick', 0.2]],
  perD: [['SOnBallD', 0.7], ['SQuick', 0.3]], intD: [['SDLowPost', 0.6], ['SStrength', 0.2], ['SBlock', 0.2]],
  steal: [['SSteal', 1]], block: [['SBlock', 1]], helpD: [['SDAwar', 1]],
  oreb: [['SOReb', 1]], dreb: [['SDReb', 1]], boxOut: [['SDReb', 0.5], ['SStrength', 0.5]],
  speed: [['SSpeed', 1]], agility: [['SQuick', 1]], strength: [['SStrength', 1]], vertical: [['SVertical', 1]], stamina: [['SStamina', 1]],
  iq: [['SOAwar', 0.5], ['SDAwar', 0.5]], clutch: [['SConsis', 0.6], ['SEmotion', 0.4]], consistency: [['SConsis', 1]], composure: [['SEmotion', 1]],
};

/** Mittelwert und Streuung der Manager-Attribute bei NBA-Kaderspielern (echte Datenbank, gemessen 13.12.).
 *  Jedes Attribut wird über z-Werte auf diese Verteilung gebracht, damit die kalibrierte Simulation passt. */
export const TARGET: Partial<Record<RatingKey, [number, number]>> = {
  three: [67.7, 15.8], mid: [69, 13.2], ft: [67.4, 13.1], shotIQ: [68.2, 11.1], close: [69.5, 10.8], dunk: [69, 13.2], post: [62.4, 15.7],
  drawFoul: [67.7, 11.2], handle: [62.7, 15], pass: [64.6, 12.4], vision: [63.9, 13.1], speedBall: [65.1, 14.2], perD: [68.1, 12.9],
  intD: [65.6, 15.8], steal: [69.4, 10.5], block: [64.1, 16.1], helpD: [67.9, 10.7], oreb: [66.7, 15.7], dreb: [69, 13.8], boxOut: [68.1, 14.2],
  speed: [64.7, 13.8], agility: [64.7, 13.5], strength: [68.7, 13.9], vertical: [66.1, 11.9], stamina: [67.7, 10.4], iq: [68.6, 11.5],
  clutch: [61, 12.1], consistency: [61.2, 11.7], composure: [62.5, 12.4],
};

const KI = Object.fromEntries(RATING_KEYS.map((k, i) => [k, i])) as Record<Key2k, number>;
const mixValue = (r: number[], mix: Mix) => mix.reduce((x, [k, w]) => x + r[KI[k]] * w, 0);

/** Umrechnung: je Attribut Mittelwert/Streuung der Mischwerte über alle Kaderspieler der Datei */
export type Map2k = Partial<Record<RatingKey, [number, number]>>;
export function buildMap(players: RosPlayer[]): Map2k {
  const m: Map2k = {};
  for (const [k, mix] of Object.entries(MIX) as [RatingKey, Mix][]) {
    const v = players.map(p => mixValue(p.ratings, mix));
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) || 1;
    m[k] = [mean, sd];
  }
  return m;
}

/** Manager-Attribute aus den 42 2K-Werten; nicht abgebildete Attribute bleiben wie sie sind. */
export function ratingsFrom2k(r: number[], map: Map2k, base: Ratings): Ratings {
  const out = { ...base };
  for (const [k, mix] of Object.entries(MIX) as [RatingKey, Mix][]) {
    const [m2, s2] = map[k]!, [mt, st] = TARGET[k]!;
    out[k] = Math.round(clamp(mt + st * (mixValue(r, mix) - m2) / s2, 1, 99));
  }
  return out;
}

/** OVR-Verteilung der NBA-Kaderspieler in der normalen Karriere (Perzentil → OVR, gemessen 13.12.) */
const OVR_Q: [number, number][] = [[0, 55], [0.02, 61], [0.05, 62], [0.1, 63], [0.2, 65], [0.3, 66], [0.4, 67], [0.5, 69], [0.6, 71], [0.7, 74], [0.8, 77], [0.9, 83], [0.95, 85], [0.97, 86], [0.98, 88], [0.99, 92], [0.995, 93], [1, 96]];
const interp = (pts: [number, number][], x: number) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0 || 1); }
  return pts[pts.length - 1][1];
};

/** Abgeleitete Attribute (aus MIX) um d verschieben. */
function shiftRatings(p: Player, d: number) {
  for (const k of Object.keys(MIX) as RatingKey[]) p.ratings[k] = Math.round(clamp(p.ratings[k] + d, 1, 99));
}

/**
 * OVR-Spreizung an die normale Karriere angleichen: Rang in der Liga → OVR derselben Perzentile.
 * Die Reihenfolge aus 2K bleibt, nur die Skala passt (Stars 90+, Liga-Mittel ~70). Die Verschiebung merkt sich p.ext2k.d.
 */
export function calibrateOvr(rostered: Player[], others: Player[], season: number): Cal2k {
  const cal: Cal2k = { o: rostered.map(p => p.ovr).sort((a, b) => a - b), s: rostered.map(p => p.ext2k?.r[KI.SPOT] ?? 0).sort((a, b) => a - b) };
  calibrateWith(cal, [...rostered, ...others], season);
  return cal;
}

/** Verteilung der Kaderspieler beim Anlegen (OVR und 2K-Potenzial, sortiert): Grundlage für spätere Jahrgänge */
export type Cal2k = { o: number[]; s: number[] };

export function calibrateWith(cal: Cal2k, players: Player[], season: number) {
  let sorted = cal.o;
  const pct = (o: number) => { let lo = 0; while (lo < sorted.length && sorted[lo] < o) lo++; let hi = lo; while (hi < sorted.length && sorted[hi] === o) hi++; return ((lo + hi) / 2) / sorted.length; };
  for (const p of players) {
    const target = interp(OVR_Q, pct(p.ovr));
    let d = 0;
    for (let it = 0; it < 3; it++) { const step = Math.round(target - p.ovr); if (!step) break; shiftRatings(p, step); d += step; refreshPlayer(p); }
    if (p.ext2k) p.ext2k.d = d;
  }
  // Potenzial: 2K-Potenzial (SPOT) über seine Perzentile auf dieselbe Skala, nie unter dem OVR
  sorted = cal.s;
  for (const p of players) {
    const spot = p.ext2k?.r[KI.SPOT];
    const young = Math.max(0, 24 - (season - p.born)) * 1.5; // junge Spieler wachsen auch bei vorsichtigem 2K-Potenzial
    if (spot !== undefined) p.hidden.potential = Math.round(clamp(Math.max(interp(OVR_Q, pct(spot)), p.ovr + young), p.ovr, 99));
  }
}

const injuryOf = (p: RosPlayer): Injury | null => {
  if (!p.injury.type || !p.injury.days) return null;
  const d = p.injury.days;
  return { name: INJURY_NAMES[p.injury.type] ?? 'Verletzung', daysOut: d, gamesOut: Math.max(1, Math.round(d / 2.2)), severity: d > 45 ? 3 : d > 14 ? 2 : 1 };
};
/** Verletzungsarten aus 2K14, soweit im Spiel abgelesen */
const INJURY_NAMES: Record<number, string> = { 68: 'Wadenzerrung' };

/** Genaue Dateiwerte für die 2K-OVR merken: gerundete Ratings (falls anders als r) und Größe. */
export function exact2k(p: Player, rp: RosPlayer) {
  if (!p.ext2k) return;
  const g = rp.ratingsExact.map(x => gameRating(Math.round((x - 25) * 3)));
  if (g.some((v, j) => v !== p.ext2k!.r[j])) p.ext2k.g = g; else delete p.ext2k.g;
  p.ext2k.h = rp.heightCm;
}

/** Ältere Spielstände: genaue Werte aus der gemerkten Original-.ROS nachtragen. true = etwas geändert */
export function refineFrom2k(players: Player[], ros: Uint8Array): boolean {
  const file = readPlayers(parseRos(ros));
  let n = 0;
  for (const p of players) {
    const i = p.ext2k?.idx ?? -1;
    if (i < 0 || p.ext2k!.h !== undefined || !file[i]) continue;
    exact2k(p, file[i]); n++;
  }
  return n > 0;
}

/** Ordnet einem Spieler lokal (per Einweg-Hash) Herkunft, Spannweite, Draft, Awards & NBA-Historie zu. */
export function applyPlayerFactsToPlayer(p: Player): boolean {
  const f = lookupPlayerFact(p.firstName, p.lastName, p.born);
  if (!f) return false;
  let changed = false;
  if ((!p.nat || p.nat === 'XX') && f.n) { p.nat = f.n; changed = true; }
  if (f.w && p.wingspanCm !== f.w) { p.wingspanCm = f.w; changed = true; }
  if (f.d && !p.draftInfo) { p.draftInfo = f.d; changed = true; }
  if (f.a && (!p.careerAwards || p.careerAwards.length !== f.a.length)) { p.careerAwards = [...f.a]; changed = true; }
  if (f.h && (!p.careerHist || p.careerHist.length !== f.h.length)) { p.careerHist = f.h.map(r => [...r]); changed = true; }
  return changed;
}

/** Aktualisiert alle passenden Spieler eines Spielstands anhand der lokalen Hash-Faktendatenbank. */
export function applyAllPlayerFacts(players: Record<string, Player>): number {
  let n = 0;
  for (const p of Object.values(players)) {
    if (applyPlayerFactsToPlayer(p)) n++;
  }
  return n;
}

/** Ein Manager-Spieler aus einem Datei-Spieler. */
export function playerFrom2k(rp: RosPlayer, map: Map2k, season: number, rng: Rng, salaryScale: number): Player {
  const pos: Pos = POSITIONS[rp.pos] ?? 'SF';
  const age = clamp(season - 1 - rp.birth.year, 18, 45);
  const p = generatePlayer({ pos, ovr: 70, age, nat: 'XX', league: 'NBA', season, heightCm: Math.round(rp.heightCm) }, rng);
  p.firstName = rp.firstName; p.lastName = rp.lastName; p.real = true; p.pos = pos;
  p.born = rp.birth.year; p.heightCm = Math.round(rp.heightCm); p.weightKg = Math.round(rp.weightLb * 0.4536);
  p.jersey = rp.number;
  const r = rp.ratings.slice();
  p.ratings = ratingsFrom2k(r, map, p.ratings);
  const dur = r[KI.SDurab];
  p.hidden.durability = Math.round(clamp(dur, 1, 99)); p.hidden.injuryProne = Math.round(clamp(110 - dur, 1, 99));
  refreshPlayer(p);
  p.injury = injuryOf(rp);
  const years = rp.contract.length;
  p.contract = years ? { salary: Math.round((rp.contract[0] * salaryScale) / 10000) * 10000, expires: season + years - 1 } : null;
  p.ext2k = { idx: rp.index, asa: rp.asaId, r, pt: rp.portrait };
  exact2k(p, rp);
  applyPlayerFactsToPlayer(p);
  return p;
}

/** Talente einer Draft-Klasse (.FDC) als Manager-Spieler für den Draft `year`. */
export function prospectsFrom2k(list: FdcProspect[], year: number, map: Map2k, cal: Cal2k | undefined, rng: Rng): Player[] {
  const out = list.map(fp => {
    const rp: RosPlayer = {
      index: -1, id: 0, firstName: fp.firstName, lastName: fp.lastName, heightCm: fp.heightCm, weightLb: fp.weightLb, teamRef: -1,
      birth: { year: year - fp.age, month: fp.birthMonth, day: fp.birthDay }, number: 0, pos: fp.pos, yearsPro: 0, contract: [],
      injury: { type: 0, days: 0 }, asaId: 0, portrait: fp.portrait, ratings: fp.ratings, ratingsExact: fp.ratings,
    };
    const p = playerFrom2k(rp, map, year + 1, rng, 1);
    p.contract = null; p.teamId = null;
    p.ext2k!.fdc = { y: year, i: fp.index };
    return p;
  });
  if (cal) calibrateWith(cal, out, year);
  return out;
}
