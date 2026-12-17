// Schritt 5: Stand der Association zurück in eine .ROS schreiben (Trades, Entlassungen, Verpflichtungen,
// Verträge, Ratings, Verletzungen, Rückennummern). Grundlage ist immer die Original-Datei vom Anlegen;
// es entsteht eine neue Datei, das Original bleibt unverändert.
import type { Player, RatingKey } from '../engine/types';
import { clamp } from '../engine/rng';
import { dayRating } from '../engine/ratings';
import type { GameState } from './state';
import {
  parseRos, serializeRos, readPlayer, readTeams, readFreeAgents, validateRos, RATING_KEYS,
  movePlayer, releasePlayer, readBits, writeBits, recordBit, playerCount, SEC, PF, signFreeAgent, setRating, setContract, setInjury, setNumber,
  type RatingKey as Key2k, partieHeute } from '../ros/codec';
import { MIX, TARGET, ratingsFrom2k, type Mix, type Map2k } from './ext2k';
import { ovr2k } from '../ros/ovr2k';
import { parseFdc, fromB64, freeSlots, pickSlot, writeProspect, syncTeam2, usableSlot, detachPlayer, type FdcProspect } from '../ros/fdc';

export interface Export2k {
  bytes: Uint8Array;
  /** Zählung je Art der Änderung */
  counts: { moves: number; released: number; signed: number; contracts: number; ratings: number; injuries: number; numbers: number; drafted: number };
  /** Lesbare Liste der Kaderbewegungen (Namen nur zur Anzeige, kommen aus dem Spielstand) */
  moves: string[];
  /** Spieler, die es in der Datei nicht gibt (z. B. eigene Draft-Picks) */
  skipped: string[];
  /** Eigene Köpfe der Gedrafteten: Nummer der neuen png-Datei und Kopf des Platzes als Vorlage.
   *  copy = Datei fehlt noch im Mod-Ordner und muss vor dem Laden der .ROS angelegt werden. */
  heads: { id: string; name: string; num: number; from: number; copy: boolean }[];
  /** Neue Regelverstöße gegenüber dem Original; nicht leer = Datei nicht verwenden */
  errors: string[];
}

const KI = Object.fromEntries(RATING_KEYS.map((k, i) => [k, i])) as Record<Key2k, number>;
const MAX_SALARY = 2 ** 26 - 1;
/** Erste Nummer für eigene Rookie-Köpfe (png15000.iff …): im KMTS-Mod, im Originalspiel und im Roster frei (16.12.) */
export const HEAD_FIRST = 15000;
/** Verletzungsart, wenn der Manager eine neue Verletzung erzeugt: 68 = Wadenzerrung (im Spiel bestätigt) */
const DEFAULT_INJURY = 68;

/**
 * 42 2K-Werte nach der Entwicklung im Manager. Ausgangspunkt sind die Werte vom Import (p.ext2k.r);
 * jede Änderung eines Manager-Attributs (gegenüber dem Stand direkt nach dem Import) geht anteilig
 * auf die 2K-Werte zurück, aus denen es gebildet wird. Unveränderte Spieler behalten exakt ihre Werte.
 */
/** extra = zusätzliche Verschiebung aller Manager-Attribute (Tagesform: Tagesrating − OVR) */
export function ratingsTo2k(p: Player, map: Map2k, extra = 0): number[] {
  const r0 = p.ext2k!.r;
  const base = ratingsFrom2k(r0, map, p.ratings);
  const d = p.ext2k!.d ?? 0;
  const sum = new Array(42).fill(0), wsum = new Array(42).fill(0);
  for (const [k, mix] of Object.entries(MIX) as [RatingKey, Mix][]) {
    const start = Math.round(clamp(base[k] + d, 1, 99));
    const delta = p.ratings[k] + extra - start;
    const [, s2] = map[k]!, [, st] = TARGET[k]!;
    for (const [key, w] of mix) { const j = KI[key]; sum[j] += w * delta * (s2 / st); wsum[j] += w; }
  }
  return r0.map((v, j) => wsum[j] ? Math.round(clamp(v + sum[j] / wsum[j], 25, 99)) : v);
}

const nameOf = (p: Player) => `${p.firstName} ${p.lastName}`.trim();

/** dayForm: Tagesform (Moral, Form, Fitness) in die Ratings einrechnen, wie das Tagesrating „Heute“ im Manager */
/** game: Partie in den 2K-Spielplan für heute schreiben, dann wählt das Schnellspiel sie vor (Luis 16.12.) */
/** headFiles: png-Nummern, die im Mod-Ordner als Datei liegen. Nur dann bekommt jeder Gedraftete einen eigenen Kopf
 *  (neue Nummer, Kopie des Platzkopfs; BMTEST10 im Spiel bestätigt). Ohne Mod-Ordner bleibt der Kopf des Platzes. */
export function exportTo2k(s: GameState, original: Uint8Array, dayForm = false, game?: { home: string; away: string }, headFiles?: Set<number>): Export2k {
  if (!s.ext2k) throw new Error('Dieser Spielstand ist keine 2K14-Association');
  const ext = s.ext2k;
  const base = parseRos(original);
  const ros = parseRos(new Uint8Array(original));
  const counts = { moves: 0, released: 0, signed: 0, contracts: 0, ratings: 0, injuries: 0, numbers: 0, drafted: 0 };
  const moves: string[] = [], skipped: string[] = [];
  const heads: Export2k['heads'] = [];
  const teamName = (id?: string | null) => (id && s.teams[id]?.name) || 'Free Agents';
  const fileTeamOf = () => {
    const m = new Map<number, number>();
    for (const t of readTeams(ros)) if (t.index < 30) for (const p of t.roster) m.set(p, t.index);
    return m;
  };

  const players = Object.values(s.players);
  const target = (p: Player) => (!p.retired && p.teamId && ext.teamMap[p.teamId] !== undefined ? ext.teamMap[p.teamId] : -1);
  // Gedraftete aus einer Draft-Klasse (.FDC): bekommen einen freien Platz in der Datei (nur wer in einem NBA-Kader steht)
  const slot = new Map<Player, number>(), reused = new Set<number>();
  const draftees = players.filter(p => p.ext2k && p.ext2k.idx < 0 && p.ext2k.fdc && target(p) >= 0)
    .sort((a, b) => a.ext2k!.fdc!.y - b.ext2k!.fdc!.y || a.ext2k!.fdc!.i - b.ext2k!.fdc!.i);
  if (draftees.length) {
    // Zuerst Plätze von Spielern, die im Manager ihre Karriere beendet haben; erst dann ungenutzte Plätze der Datei
    let retiredSlots = players.filter(p => p.retired && p.ext2k && p.ext2k.idx >= 0 && usableSlot(ros, p.ext2k.idx)).map(p => p.ext2k!.idx).sort((a, b) => a - b);
    let slots = freeSlots(ros, new Set(players.filter(p => p.ext2k && p.ext2k.idx >= 0).map(p => p.ext2k!.idx)));
    const files = new Map<number, { b: Uint8Array; ps: Map<number, FdcProspect> }>();
    // Kopfnummern, die schon vergeben sind: im Roster, bei anderen Spielern des Spielstands, als Datei im Mod-Ordner
    const usedHeads = new Set<number>(headFiles ?? []);
    if (headFiles) {
      for (let k = 0; k < playerCount(ros); k++) usedHeads.add(readBits(ros.buf, recordBit(ros, SEC.players, k) + PF.face2[0], 16));
      for (const q of players) if (q.ext2k?.head !== undefined) usedHeads.add(q.ext2k.head);
    }
    let headAt = HEAD_FIRST;
    const nextHead = () => { while (usedHeads.has(headAt)) headAt++; if (headAt >= 65535) throw new Error('Keine freie Kopfnummer'); usedHeads.add(headAt); return headAt; };
    for (const p of draftees) {
      const { y, i } = p.ext2k!.fdc!;
      if (!files.has(y)) { const b = fromB64(ext.fdc?.[y] ?? ''); files.set(y, { b, ps: new Map(parseFdc(b).map(x => [x.index, x])) }); }
      const f = files.get(y)!, fp = f.ps.get(i);
      if (!fp) { skipped.push(`${nameOf(p)} (Draft-Klasse ${y} fehlt)`); continue; }
      const at = pickSlot(ros, retiredSlots.length ? retiredSlots : slots, fp);
      if (retiredSlots.includes(at)) { detachPlayer(ros, at); reused.add(at); }
      retiredSlots = retiredSlots.filter(x => x !== at); slots = slots.filter(x => x !== at);
      const slotFace = readBits(ros.buf, recordBit(ros, SEC.players, at) + PF.face2[0], 16);
      writeProspect(ros, at, f.b, fp, p.born, p.ext2k!.r);
      if (headFiles) {
        const num = p.ext2k!.head ?? nextHead();
        const copy = !headFiles.has(num);
        if (!copy || headFiles.has(slotFace)) {
          writeBits(ros.buf, recordBit(ros, SEC.players, at) + PF.face2[0], 16, num);
          heads.push({ id: p.id, name: nameOf(p), num, from: slotFace, copy });
        }
      }
      slot.set(p, at); counts.drafted++;
      moves.push(`${nameOf(p)}: neu in der Datei (Draft ${y}, Platz ${at})`);
    }
  }
  const idx = (p: Player) => slot.get(p) ?? p.ext2k!.idx;
  for (const p of players) {
    if ((!p.ext2k || (p.ext2k.idx < 0 && !slot.has(p))) && p.teamId && ext.teamMap[p.teamId] !== undefined && !p.retired) skipped.push(`${nameOf(p)} (${teamName(p.teamId)})`);
  }
  const mine = players.filter(p => p.ext2k && idx(p) >= 0 && !(p.retired && reused.has(p.ext2k.idx)));

  // 1. Abgänge zuerst (schafft Platz in den Kadern)
  let cur = fileTeamOf();
  for (const p of mine) {
    const i = idx(p), now = cur.get(i) ?? -1;
    if (now >= 0 && target(p) < 0) { releasePlayer(ros, i); counts.released++; moves.push(`${nameOf(p)}: entlassen`); }
  }
  // 2. Wechsel und Verpflichtungen
  cur = fileTeamOf();
  const fa = new Set(readFreeAgents(ros));
  for (const p of mine) {
    const i = idx(p), now = cur.get(i) ?? -1, to = target(p);
    if (to < 0 || now === to) continue;
    if (now < 0) {
      if (fa.has(i)) signFreeAgent(ros, i, to); else movePlayer(ros, i, to);
      counts.signed++; moves.push(`${nameOf(p)}: verpflichtet von ${teamName(p.teamId)}`);
    } else {
      movePlayer(ros, i, to);
      counts.moves++; moves.push(`${nameOf(p)}: wechselt zu ${teamName(p.teamId)}`);
    }
  }

  // 3. Werte je Spieler
  const start = ext.start ?? s.season;
  const passed = Math.max(0, s.season - start);
  for (const p of mine) {
    const i = idx(p);
    const rp = readPlayer(ros, i);
    // Ratings
    const r = ratingsTo2k(p, ext.map, dayForm && !p.retired ? dayRating(p) - p.ovr : 0);
    if (r.some((v, k) => v !== rp.ratings[k])) {
      // Nur geänderte Werte wirklich neu schreiben: unveränderte behalten ihre exakten Dateiwerte (z. B. 86,7)
      const changed = r.map((v, k) => v !== p.ext2k!.r[k]);
      if (changed.some(Boolean)) { r.forEach((v, k) => { if (changed[k]) setRating(ros, i, k, v); }); counts.ratings++; }
    }
    // Vertrag
    if (target(p) >= 0 && p.contract) {
      const file = rp.contract;
      const importSalary = file.length ? Math.round((file[0] * ext.salaryScale) / 10000) * 10000 : -1;
      const importExpires = start + file.length - 1;
      let want: number[] | null = null;
      if (p.contract.salary === importSalary && p.contract.expires === importExpires) {
        if (passed) want = file.slice(passed);
      } else {
        const years = clamp(p.contract.expires - s.season + 1, 1, 7);
        const sal = Math.min(MAX_SALARY, Math.round(p.contract.salary / ext.salaryScale));
        want = new Array(years).fill(sal);
      }
      if (want && (want.length !== file.length || want.some((v, k) => v !== file[k]))) { setContract(ros, i, want); counts.contracts++; }
    }
    // Verletzung
    const days = p.injury ? 2 * clamp(Math.round(p.injury.daysOut / 2), 1, 511) : 0; // Datei speichert 2-Tage-Schritte
    if (!days && rp.injury.type) { setInjury(ros, i, 0, 0); counts.injuries++; }
    else if (days && (rp.injury.days !== days || !rp.injury.type)) { setInjury(ros, i, rp.injury.type || DEFAULT_INJURY, days); counts.injuries++; }
    // Rückennummer
    if (p.jersey !== undefined && p.jersey >= 0 && p.jersey <= 99 && p.jersey !== rp.number) { setNumber(ros, i, p.jersey); counts.numbers++; }
  }

  if (game && ext.teamMap[game.home] !== undefined && ext.teamMap[game.away] !== undefined) partieHeute(ros, ext.teamMap[game.home], ext.teamMap[game.away]);
  const errors = validateRos(ros, base);
  return { bytes: serializeRos(ros), counts, moves, skipped, heads, errors };
}

/** Gesamtwertung, die 2K14 nach dem Export anzeigen würde (dayForm: mit Tagesform wie beim Export) */
export function ovrIn2k(s: GameState, p: Player, dayForm = false): number | null {
  if (!s.ext2k || !p.ext2k) return null;
  // Seit 16.12. exakt (Formel aus dem Spielcode), abgelesene Werte (fix) werden nicht mehr gebraucht.
  return ovrFormula(s, p, dayForm);
}

/** Reiner Formelwert (ohne abgelesene Korrektur). */
export function ovrFormula(s: GameState, p: Player, dayForm = false): number {
  const pos = ['PG', 'SG', 'SF', 'PF', 'C'].indexOf(p.pos);
  const x = p.ext2k!, v = ratingsTo2k(p, s.ext2k!.map, dayForm ? dayRating(p) - p.ovr : 0);
  // Unveränderte Werte bleiben in der Datei mit ihrem Rohwert stehen; 2K rundet ihn (86,7 → 87).
  const vals = x.g ? v.map((r, j) => (r === x.r[j] ? x.g![j] : r)) : v;
  return ovr2k(vals, pos < 0 ? 2 : pos, x.h ?? p.heightCm);
}

/** Im Spiel abgelesene OVR für einen Spieler festhalten (null = Korrektur löschen). */
export function setIngameOvr(s: GameState, p: Player, v: number | null) {
  if (!p.ext2k) return;
  if (v == null) { delete p.ext2k.fix; return; }
  p.ext2k.fix = { v: Math.max(25, Math.min(99, Math.round(v))), c: ovrFormula(s, p) };
}

const normName = (x: string) => x.normalize('NFD').replace(/[^a-z ]/gi, '').toLowerCase()
  .replace(/\b(jr|sr|ii|iii|iv)\b/g, '').replace(/\s+/g, ' ').trim();

/** Liste „Vorname Nachname Wert“ je Zeile einlesen; liefert zugeordnete und unbekannte Namen. */
export function importIngameOvrs(s: GameState, text: string): { ok: number; missing: string[] } {
  const all = Object.values(s.players).filter(p => p.ext2k);
  const full = (p: Player) => normName(`${p.firstName} ${p.lastName}`);
  let ok = 0; const missing: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(.+?)[\s:;,=-]+(\d{2})\s*$/); if (!m) continue;
    const want = normName(m[1]);
    let hit = all.filter(p => full(p).replace(/ /g, '') === want.replace(/ /g, ''));
    if (hit.length !== 1) {
      // Kurz- und Langformen (Alex/Alexandre, Steph/Stephen): Nachname gleich, Vorname mit gleichem Anfang
      const parts = want.split(' '), first = parts[0], last = parts.slice(1).join(' ');
      hit = all.filter(p => { const pl = normName(p.lastName), pf = normName(p.firstName);
        return pl === last && (pf.startsWith(first.slice(0, 3)) || first.startsWith(pf.slice(0, 3))); });
    }
    if (hit.length !== 1) { missing.push(m[1]); continue; }
    setIngameOvr(s, hit[0], +m[2]); ok++;
  }
  return { ok, missing };
}
