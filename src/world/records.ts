import { teamName } from './state';
import { dec } from './format';
// Rekorde (Einzelspiel, Karriere) und Hall of Fame.
import type { BoxLine, GameResult } from '../engine/sim';
import type { LeagueId, Player } from '../engine/types';
import type { Game, GameState } from './state';

export type RecKey = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tpm' | 'teamPts';
export const REC_LABEL: Record<RecKey, string> = { pts: 'Punkte', reb: 'Rebounds', ast: 'Assists', stl: 'Steals', blk: 'Blocks', tpm: 'Dreier', teamPts: 'Team-Punkte' };
export interface GameRecord { v: number; playerId?: string; name: string; teamId: string; oppId: string; season: number; gameId: string; day: number }
export interface Legend {
  id: string; name: string; pos: string; nat: string; born: number; retired: number; teams: string[];
  gp: number; pts: number; reb: number; ast: number; awards: string[];
  byLeague?: Record<string, { gp: number; pts: number; reb: number; ast: number }>; titles: number; hof: boolean; peak: number;
}
export type SeasonKey = 'ppg' | 'rpg' | 'apg' | 'spg' | 'bpg' | 'wins';
export const SEASON_LABEL: Record<SeasonKey, string> = { ppg: 'Punkte pro Spiel', rpg: 'Rebounds pro Spiel', apg: 'Assists pro Spiel', spg: 'Steals pro Spiel', bpg: 'Blocks pro Spiel', wins: 'Beste Bilanz (Siegquote)' };
export interface SeasonRecord { v: number; label: string; playerId?: string; name: string; teamId: string; season: number }
/** Vereinsrekorde: beste Saison, Saisonrekorde im Trikot des Klubs und ewige Bestenliste (Hauptrunde, alle Wettbewerbe zusammen). */
export interface ClubCareer { name: string; gp: number; pts: number; reb: number; ast: number; first: number; last: number }
export interface ClubRecords { best?: { label: string; v: number; season: number }; season: Partial<Record<'ppg' | 'rpg' | 'apg', SeasonRecord>>; career: Record<string, ClubCareer> }
export interface Records { since?: number; club?: Record<string, ClubRecords>; game: Partial<Record<LeagueId, Partial<Record<RecKey, GameRecord>>>>; legends: Legend[]; season?: Partial<Record<string, Partial<Record<SeasonKey, SeasonRecord>>>> }

/** Zum Ende der Hauptrunde: beste Saisonschnitte (mind. die Hälfte der Spiele) und beste Bilanz je Liga eintragen. Gibt neue Rekorde des Nutzerteams zurück. */
export function updateSeasonRecords(s: GameState, table: (lg: string) => { team: { id: string; city: string; name: string }; w: number; l: number }[]): string[] {
  const r = records(s); const news: string[] = [];
  for (const lg of Object.values(s.leagues)) {
    const m = ((r.season ??= {})[lg.id] ??= {});
    const set = (k: SeasonKey, rec: SeasonRecord) => { const cur = m[k]; if (cur && cur.v >= rec.v) return; m[k] = rec; if (rec.teamId === s.userTeamId && cur) news.push(`${rec.name}: ${rec.label} (${SEASON_LABEL[k]}, alter Rekord ${cur.label})`); };
    const st = table(lg.id); if (!st.length || !st.some(x => x.w + x.l > 0)) continue;
    for (const x of st) { const gp = x.w + x.l; if (gp >= lg.games * 0.8) set('wins', { v: x.w / gp, label: `${x.w}–${x.l}`, name: `${teamName(x.team)}`, teamId: x.team.id, season: s.season }); }
    for (const p of Object.values(s.players)) {
      let gp = 0, pts = 0, reb = 0, ast = 0, stl = 0, blk = 0, team = '';
      for (const z of p.stats) if (z.season === s.season && z.league === lg.id && !z.playoffs) { gp += z.s.gp; pts += z.s.pts; reb += z.s.orb + z.s.drb; ast += z.s.ast; stl += z.s.stl; blk += z.s.blk; team = z.teamId; }
      if (gp < lg.games * 0.5) continue;
      const base = { playerId: p.id, name: `${p.firstName} ${p.lastName}`, teamId: team, season: s.season };
      for (const [k, v] of [['ppg', pts], ['rpg', reb], ['apg', ast], ['spg', stl], ['bpg', blk]] as [SeasonKey, number][]) { const a = Math.round(v / gp * 10) / 10; set(k, { ...base, v: a, label: dec(a, 1) }); }
    }
  }
  return news;
}

/** Saisonende: Vereinsrekorde aller Teams fortschreiben. Gibt neue Rekorde des Nutzerteams zurück. */
export function updateClubRecords(s: GameState, table: (lg: string) => { team: { id: string }; w: number; l: number }[]): string[] {
  const r = records(s); const club = (r.club ??= {}); const news: string[] = [];
  const get = (id: string) => (club[id] ??= { season: {}, career: {} });
  for (const lg of Object.values(s.leagues)) for (const x of table(lg.id)) {
    const t = s.teams[x.team.id]; if (!t || t.leagueId !== lg.id) continue; // beste Saison nur in der Hauptliga des Teams
    const gp = x.w + x.l; if (gp < lg.games * 0.8) continue;
    const c = get(t.id); const v = x.w / gp;
    if (!c.best || v > c.best.v) { if (c.best && t.id === s.userTeamId) news.push(`Beste Saison der Vereinsgeschichte: ${x.w}–${x.l} (alter Rekord ${c.best.label})`); c.best = { label: `${x.w}–${x.l}`, v, season: s.season }; }
  }
  for (const p of Object.values(s.players)) {
    const by: Record<string, { gp: number; pts: number; reb: number; ast: number }> = {};
    for (const z of p.stats) if (z.season === s.season && !z.playoffs && z.teamId && s.teams[z.teamId]) { const b = (by[z.teamId] ??= { gp: 0, pts: 0, reb: 0, ast: 0 }); b.gp += z.s.gp; b.pts += z.s.pts; b.reb += z.s.orb + z.s.drb; b.ast += z.s.ast; }
    for (const [tid, b] of Object.entries(by)) {
      if (!b.gp) continue;
      const c = get(tid); const name = `${p.firstName} ${p.lastName}`;
      const k = (c.career[p.id] ??= { name, gp: 0, pts: 0, reb: 0, ast: 0, first: s.season, last: s.season });
      k.gp += b.gp; k.pts += b.pts; k.reb += b.reb; k.ast += b.ast; k.last = s.season; k.name = name;
      const lg = s.leagues[s.teams[tid].leagueId];
      if (b.gp < (lg?.games ?? 30) * 0.5) continue;
      for (const [key, v] of [['ppg', b.pts], ['rpg', b.reb], ['apg', b.ast]] as ['ppg' | 'rpg' | 'apg', number][]) {
        const a = Math.round(v / b.gp * 10) / 10; const cur = c.season[key];
        if (!cur || a > cur.v) { if (cur && tid === s.userTeamId) news.push(`${name}: ${dec(a, 1)} ${key === 'ppg' ? 'Punkte' : key === 'rpg' ? 'Rebounds' : 'Assists'} pro Spiel, neuer Vereinsrekord (bisher ${cur.name} ${cur.label})`); c.season[key] = { v: a, label: dec(a, 1), playerId: p.id, name, teamId: tid, season: s.season }; }
      }
    }
  }
  // Speicher klein halten: je Klub die 25 besten Punktesammler
  for (const c of Object.values(club)) { const e = Object.entries(c.career); if (e.length > 25) c.career = Object.fromEntries(e.sort((a, b) => b[1].pts - a[1].pts).slice(0, 25)); }
  return news;
}

export function records(s: GameState): Records {
  if (!s.records) s.records = { since: s.season, game: {}, legends: [] };
  return s.records;
}

const val = (b: BoxLine, k: RecKey) => (k === 'reb' ? b.orb + b.drb : k === 'teamPts' ? 0 : (b as any)[k] as number);

/** Nach jedem Spiel: neue Einzelspiel-Rekorde der Liga eintragen. Gibt neue Rekorde des Nutzerteams zurück. */
export function updateGameRecords(s: GameState, g: Game, res: GameResult): string[] {
  const r = records(s);
  const lg = (r.game[g.league] ??= {});
  const news: string[] = [];
  const set = (k: RecKey, rec: GameRecord) => {
    const cur = lg[k];
    if (cur && cur.v >= rec.v) return;
    lg[k] = rec;
    if (rec.teamId === s.userTeamId && cur && s.season > (r.since ?? s.season)) news.push(`${rec.name}: ${rec.v} ${REC_LABEL[k]} (alter Rekord ${cur.v})`);
  };
  for (const side of [0, 1] as const) {
    const teamId = side === 0 ? g.home : g.away, oppId = side === 0 ? g.away : g.home;
    const base = { teamId, oppId, season: s.season, gameId: g.id, day: g.day };
    set('teamPts', { ...base, v: res.score[side], name: `${teamName(s.teams[teamId])}` });
    for (const k of ['pts', 'reb', 'ast', 'stl', 'blk', 'tpm'] as RecKey[]) {
      let best: BoxLine | null = null;
      for (const b of res.box[side]) if (!best || val(b, k) > val(best, k)) best = b;
      if (best) { const p = s.players[best.id]; set(k, { ...base, v: val(best, k), playerId: best.id, name: p ? `${p.firstName} ${p.lastName}` : best.name }); }
    }
  }
  return news;
}

/** Karriere-Summen (alle Ligen, Hauptrunde + Playoffs getrennt egal). */
export function career(p: Player) {
  let gp = 0, pts = 0, reb = 0, ast = 0;
  for (const x of p.stats) { if (x.playoffs) continue; gp += x.s.gp; pts += x.s.pts; reb += x.s.orb + x.s.drb; ast += x.s.ast; }
  return { gp, pts, reb, ast };
}

/** Beim Karriereende: Legende anlegen, Hall-of-Fame prüfen. */
export function retirePlayer(s: GameState, p: Player): Legend | null {
  const c = career(p);
  if (c.gp < 50) return null;
  const aw = [...(s.awards ?? []).filter(a => a.playerId === p.id).map(a => `${a.award} ${a.season}`), ...(p.intl?.medals.filter(m => (m.startsWith('Gold') || m.startsWith('🥇'))) ?? [])];
  const teams = [...new Set(p.stats.map(x => s.teams[x.teamId]?.abbr).filter(Boolean))] as string[];
  const titles = Object.values(s.leagues).reduce((n, l) => n + l.champions.filter(ch => p.stats.some(x => x.playoffs && x.teamId === ch.team && x.season === ch.season)).length, 0);
  const peak = Math.max(p.ovr, ...p.history.map(h => h.ovr));
  const mvp = aw.filter(a => a.startsWith('MVP')).length, star = aw.filter(a => a.startsWith('All-Star')).length, allLg = aw.filter(a => a.startsWith('All-') && !a.startsWith('All-Star')).length, other = aw.length - mvp - allLg - star;
  const score = c.pts / 1500 + c.reb / 800 + c.ast / 600 + mvp * 4 + allLg * 1.2 + star * 0.5 + other * 1 + titles * 1.5 + Math.max(0, peak - 75) * 0.4;
  const byLeague: Legend['byLeague'] = {};
  for (const x of p.stats) { if (x.playoffs) continue; const b = (byLeague[x.league] ??= { gp: 0, pts: 0, reb: 0, ast: 0 }); b.gp += x.s.gp; b.pts += x.s.pts; b.reb += x.s.orb + x.s.drb; b.ast += x.s.ast; }
  const L: Legend = { byLeague, id: p.id, name: `${p.firstName} ${p.lastName}`, pos: p.pos, nat: p.nat, born: p.born, retired: s.season, teams, ...c, awards: aw, titles, hof: score >= 10, peak };
  const r = records(s);
  r.legends.push(L);
  // Speicher klein halten: nur interessante Karrieren behalten
  if (r.legends.length > 400) { r.legends.sort((a, b) => Number(b.hof) - Number(a.hof) || b.pts - a.pts); r.legends.length = 400; }
  return L;
}
