// Box Score direkt aus NBA 2K14 (Werkzeug tools/bm-sync, läuft auf dem eigenen PC und liest nur den Speicher).
// Die Seite fragt http://127.0.0.1:27014 ab: /status (Spiel erkannt?) und /box (Box Score).
// Ohne das Werkzeug läuft alles wie bisher (Screenshots oder Eingabe von Hand).
import type { Player } from '../engine/types';
import { emptyLine, type Line2k } from './play2k';

export const SYNC_URL = 'http://127.0.0.1:27014';

export interface Sync2kPlayer { slot: number; first: string; last: string; cm: number; sec: number; on: boolean; pts: number; fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number; oreb: number; dreb: number; ast: number; stl: number; blk: number; tov: number; pf: number; pm?: number; injured?: boolean; injuryName?: string; injuryDays?: number }
export interface Sync2kTeam { pts: number; q: number[]; team: number; players: Sync2kPlayer[] }
export interface Sync2kBox { teams: [Sync2kTeam, Sync2kTeam]; fp: string; at: string; score: [number, number] }
export interface Sync2kStatus { ok: boolean; state: string; fp: string; at: string; game: boolean; /** v2: kann Roster in den Saves-Ordner schreiben */ saves?: boolean }

async function get<T>(path: string, ms = 2500): Promise<T | null> {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(SYNC_URL + path, { signal: ac.signal, cache: 'no-store' }); return r.ok ? await r.json() as T : null; }
  catch { return null; } finally { clearTimeout(t); }
}
export const syncStatus = () => get<Sync2kStatus>('/status');
export const syncBox = () => get<Sync2kBox>('/box');

/** Startet BM-Sync lokal über das registrierte Windows-Protokoll (bm2ksync://start), ohne die SPA-Route zu ändern */
export function launchBmSync() {
  if (typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = 'bm2ksync://start';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 250);
}

// Schon übernommene Spiele (Kennung des Werkzeugs), damit dasselbe 2K-Spiel nicht zweimal angeboten wird
const DONE = 'bm-sync-done';
export const syncedFps = (): string[] => { try { return JSON.parse(localStorage.getItem(DONE) ?? '[]'); } catch { return []; } };
export const markSynced = (fp: string) => localStorage.setItem(DONE, JSON.stringify([fp, ...syncedFps().filter(x => x !== fp)].slice(0, 100)));
/** Werkzeug wurde schon einmal erreicht: erst dann fragt die Seite im Hintergrund nach (sonst keine Netzwerk-Abfrage) */
export const SEEN = 'bm-sync-seen';

const norm = (x: string) => (x ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

/** Wie gut passt ein Spieler aus 2K zu einem Manager-Spieler (0 = gar nicht) */
export function nameScore(m: Pick<Sync2kPlayer, 'first' | 'last' | 'cm'>, p: Player): number {
  const f = norm(m.first), l = norm(m.last), pf = norm(p.firstName), pl = norm(p.lastName);
  if (!l && !f) return 0;
  let s = 0;
  if (l && l === pl) s += 4; else if (l && f && f === pl && l === pf) s += 4; // vertauscht
  else if (l && pl && l.length >= 4 && (pl.startsWith(l) || l.startsWith(pl))) s += 2;
  if (s === 0) return 0; // ohne passenden Nachnamen keine Zuordnung
  if (f && f === pf) s += 2; else if (f && pf && f[0] === pf[0]) s += 0.5;
  if (m.cm > 0 && p.heightCm && Math.abs(m.cm - p.heightCm) <= 3) s += 0.5;
  return s;
}

export interface SyncMapped { lines: [Line2k[], Line2k[]]; quarters: [number[], number[]]; injuries: { pid: string; side: 0 | 1; name?: string; daysOut?: number }[]; flipped: boolean; unmatched: string[]; byOrder: boolean; /** in 2K dabei, im Manager nicht im Spielkader (verletzt, geschont, anderer Kader): trotzdem übernommen */ added: string[] }

const toLine = (id: string, m: Sync2kPlayer): Line2k => ({
  ...emptyLine(id), min: m.sec / 60, pts: m.pts, fgm: m.fgm, fga: m.fga, tpm: m.tpm, tpa: m.tpa, ftm: m.ftm, fta: m.fta,
  oreb: m.oreb, reb: m.oreb + m.dreb, ast: m.ast, stl: m.stl, blk: m.blk, tov: m.tov, pf: m.pf, pm: m.pm ?? 0,
});

/** Spieler eines 2K-Teams den Manager-Spielern zuordnen (beste Namensübereinstimmung zuerst) */
function assign(team: Sync2kTeam, roster: Player[]): { pairs: [Sync2kPlayer, Player][]; score: number; left: Sync2kPlayer[] } {
  const cand: [number, Sync2kPlayer, Player][] = [];
  for (const m of team.players) for (const p of roster) { const sc = nameScore(m, p); if (sc) cand.push([sc, m, p]); }
  cand.sort((a, b) => b[0] - a[0]);
  const usedM = new Set<Sync2kPlayer>(), usedP = new Set<string>(); const pairs: [Sync2kPlayer, Player][] = []; let score = 0;
  for (const [sc, m, p] of cand) { if (usedM.has(m) || usedP.has(p.id)) continue; usedM.add(m); usedP.add(p.id); pairs.push([m, p]); score += sc; }
  return { pairs, score, left: team.players.filter(m => !usedM.has(m)) };
}

/**
 * Box Score aus 2K auf Heim/Gast des Manager-Spiels legen. Welches 2K-Team welches ist, entscheiden die Namen.
 * Liest das Werkzeug keine Namen, wird nach Kaderreihenfolge zugeordnet (byOrder, Hinweis anzeigen).
 */
/** pools: weitere Spieler, unter denen nicht zugeordnete gesucht werden (ganzer Kader, dann alle Spieler) */
export function mapSyncBox(box: Sync2kBox, rosters: [Player[], Player[]], pools: Player[][] = []): SyncMapped {
  const straight = [assign(box.teams[0], rosters[0]), assign(box.teams[1], rosters[1])];
  const cross = [assign(box.teams[1], rosters[0]), assign(box.teams[0], rosters[1])];
  const sc = (x: typeof straight) => x[0].score + x[1].score;
  const flipped = sc(cross) > sc(straight);
  const best = flipped ? cross : straight;
  const teams = flipped ? [box.teams[1], box.teams[0]] : [box.teams[0], box.teams[1]];
  const byOrder = sc(best) === 0;
  const unmatched: string[] = [], added: string[] = [], injuries: SyncMapped['injuries'] = [];
  const taken = new Set<string>();
  const lines = ([0, 1] as const).map(side => {
    const r = rosters[side]; const out = r.map(p => emptyLine(p.id));
    if (byOrder) {
      teams[side].players.forEach((m, i) => { if (r[i]) { out[i] = toLine(r[i].id, m); if (m.injured) injuries.push({ pid: r[i].id, side, name: m.injuryName, daysOut: m.injuryDays }); } });
    } else {
      for (const [m, p] of best[side].pairs) { const i = r.findIndex(x => x.id === p.id); out[i] = toLine(p.id, m); if (m.injured) injuries.push({ pid: p.id, side, name: m.injuryName, daysOut: m.injuryDays }); }
      best[side].pairs.forEach(([, p]) => taken.add(p.id));
      for (const m of best[side].left) {
        if (!(m.sec > 0 || m.pts > 0 || m.fga > 0)) continue;
        let hit: Player | undefined;
        for (const pool of pools) {
          const c = pool.filter(p => !taken.has(p.id) && !rosters[0].includes(p) && !rosters[1].includes(p)).map(p => [nameScore(m, p), p] as const).filter(x => x[0] >= 4).sort((a, b) => b[0] - a[0]);
          if (c[0]) { hit = c[0][1]; break; }
        }
        if (hit) { taken.add(hit.id); out.push(toLine(hit.id, m)); added.push(`${hit.firstName} ${hit.lastName}`); if (m.injured) injuries.push({ pid: hit.id, side, name: m.injuryName, daysOut: m.injuryDays }); }
        else unmatched.push(`${m.first} ${m.last}`.trim() || `Platz ${m.slot + 1}`);
      }
    }
    return out;
  }) as [Line2k[], Line2k[]];
  return { lines, quarters: [teams[0].q, teams[1].q], injuries, flipped, unmatched, byOrder, added };
}

/** Fertigen Roster über BM-Sync direkt in den Saves-Ordner von 2K14 schreiben (Name muss auf _BM.ROS enden) */
export async function saveRosterVia(bytes: Uint8Array, name: string): Promise<{ ok: boolean; file?: string; error?: string }> {
  try {
    const r = await fetch(`${SYNC_URL}/roster?name=${encodeURIComponent(name)}`, { method: 'POST', body: bytes as BlobPart, headers: { 'Content-Type': 'application/octet-stream' } });
    return await r.json();
  } catch (e) { return { ok: false, error: 'BM-Sync nicht erreichbar' }; }
}
