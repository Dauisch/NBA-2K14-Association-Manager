// Nationale Ligen der EuroLeague-Clubs: werden mit fiktiven Vereinen angelegt und echt ausgespielt.
// Die EuroLeague-Clubs spielen dort zusätzlich mit (Team.domestic), Spiele weichen der EuroLeague aus (resolveDualConflicts).
import { NATIONAL, isNational } from '../data/national';
import { generatePlayer } from '../data/generate';
import { LEAGUE_BASE } from '../data/roster';
import type { Rng } from '../engine/rng';
import type { LeagueId } from '../engine/types';
import { buildTeam } from './create';
import { nameIndex, uniqueName } from './names';
import type { GameState } from './state';

const PALETTE: [string, string][] = [
  ['#c8102e', '#ffffff'], ['#0b3d91', '#ffd100'], ['#006b3f', '#ffffff'], ['#f47b20', '#1d1d1b'], ['#5b2c83', '#f2c230'], ['#111111', '#e4002b'],
  ['#00a3e0', '#ffffff'], ['#7a003c', '#ffffff'], ['#ffd100', '#0b3d91'], ['#00843d', '#ffd100'], ['#1d428a', '#c8102e'], ['#8a1538', '#d4af37'],
  ['#2e2e2e', '#9ea2a2'], ['#e03a3e', '#000000'], ['#008080', '#ffffff'], ['#ff6900', '#ffffff'], ['#00205b', '#ffffff'], ['#6cace4', '#00205b'],
];
const hash = (x: string) => { let h = 2166136261; for (const c of x) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const slug = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

/** Legt fehlende nationale Ligen an (neues Spiel oder älterer Spielstand zum Saisonwechsel). Gibt die neuen Liga-IDs zurück. */
export function addNationalLeagues(s: GameState, rng: Rng): LeagueId[] {
  const added: LeagueId[] = [];
  const usedAbbr = new Set(Object.values(s.teams).map(t => t.abbr));
  const idx = nameIndex(s);
  for (const def of NATIONAL) {
    const id = def.meta.id;
    if (s.leagues[id]) { if (s.leagues[id].phase !== 'playoffs') s.leagues[id].playIn = def.meta.playIn; continue; }
    const els = Object.values(s.teams).filter(t => t.leagueId === 'EL' && t.natLeague === def.natName && !t.domestic);
    if (!els.length) continue; // keine EuroLeague-Clubs aus diesem Land: Liga wird nicht gebraucht
    s.leagues[id] = { ...def.meta, phase: 'pre', ctx: {} as GameState['leagues'][LeagueId]['ctx'], champions: [] };
    added.push(id);
    for (const t of els) t.domestic = id;
    const before = new Set(Object.keys(s.players));
    for (const [city, nick, market] of def.teams) {
      let tid = `${id.toLowerCase()}-${slug(city).slice(0, 6)}`; let k = 2; while (s.teams[tid]) tid = `${id.toLowerCase()}-${slug(city).slice(0, 5)}${k++}`;
      const letters = slug(city).toUpperCase();
      let abbr = letters.slice(0, 3);
      if (usedAbbr.has(abbr)) abbr = (letters.slice(0, 2) + slug(nick).toUpperCase()[0]);
      for (let i = 3; usedAbbr.has(abbr) && i < letters.length; i++) abbr = letters.slice(0, 2) + letters[i];
      usedAbbr.add(abbr);
      const colors = PALETTE[hash(city + nick) % PALETTE.length];
      buildTeam(s, { id: tid, league: id, city, name: nick, abbr, colors, market, arena: `${city} ${market >= 3 ? 'Arena' : 'Sporthalle'}` }, rng, s.season, false);
    }
    // ein paar vereinslose Spieler auf Liga-Niveau
    for (let i = 0; i < 10; i++) {
      const p = generatePlayer({ ovr: LEAGUE_BASE[id] - 4 + rng.int(-6, 4), age: rng.int(21, 34), league: id, season: s.season }, rng);
      p.history.push({ season: s.season, ovr: p.ovr, pot: p.hidden.potential, teamId: null });
      s.players[p.id] = p;
    }
    for (const p of Object.values(s.players)) if (!before.has(p.id)) uniqueName(p, idx, rng);
  }
  return added;
}

/** Liga, deren Nachrichten nicht jede Kleinigkeit in den Feed bringen sollen (nationale Ligen anderer Länder) */
export const quietLeague = (s: GameState, lg: string) => {
  if (!isNational(lg)) return false;
  const u = s.teams[s.userTeamId];
  return u?.leagueId !== lg && u?.domestic !== lg;
};
