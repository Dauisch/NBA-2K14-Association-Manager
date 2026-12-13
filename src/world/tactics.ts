// Taktik-Entscheidungen der Coaches: Angriffssystem nach Kaderpassung, Verteidigung nach Personal und Gegner.
import type { Player, Team, Tactics } from '../engine/types';
import { rankSystems, leagueActAdj, type OffSystem } from '../engine/playbook';
import { skills, type Skills } from '../engine/skills';
import type { GameState } from './state';
import { headCoach } from './season';
import { teamPlayers, leagueTeams } from './state';
import { clamp } from '../engine/rng';

const skCache = new WeakMap<Player, { ovr: number; s: Skills }>();
export function sk(p: Player): Skills { const c = skCache.get(p); if (c && c.ovr === p.ovr) return c.s; const s = skills(p); skCache.set(p, { ovr: p.ovr, s }); return s; }

function hash(str: string) { let h = 0; for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
const avail = (s: GameState, teamId: string) => teamPlayers(s, teamId).filter(p => !p.youth && !(p.injury && p.injury.daysOut > 0));

/** Passung aller Systeme für ein Team (für UI und Coach-Entscheidung) */
export function systemFits(s: GameState, teamId: string) {
  const t = s.teams[teamId];
  return rankSystems(avail(s, teamId), s.leagues[t.leagueId].ctx, sk);
}
export function famOf(t: Team, sys: string) { return t.sysFam?.[sys] ?? (sys === 'balanced' ? 75 : 50); }

/** Coach wählt ein System: gute Taktiker treffen öfter das passende, Eingespieltheit zählt mit */
const choiceCaches = new WeakMap<GameState, Map<string, Exclude<OffSystem, 'auto'>>>();
export function coachSystem(s: GameState, teamId: string): Exclude<OffSystem, 'auto'> {
  const key = `${teamId}|${s.season}|${Math.floor(s.day / 21)}`;
  let choiceCache = choiceCaches.get(s); if (!choiceCache) choiceCaches.set(s, choiceCache = new Map());
  const c = choiceCache.get(key); if (c) return c;
  const t = s.teams[teamId]; const hc = headCoach(s, teamId);
  const fits = systemFits(s, teamId).map(f => ({ ...f, v: f.value + (Math.min(famOf(t, f.id), 100) - 90) * 0.002 }));
  fits.sort((a, b) => b.v - a.v);
  const r = (hash(key) % 1000) / 1000;
  const tact = (hc?.tactical ?? 50) / 100;
  const pick = r < 0.35 + 0.6 * tact ? fits[0] : r < 0.75 + 0.2 * tact ? fits[1] : fits[2];
  if (choiceCache.size > 3000) choiceCache.clear();
  choiceCache.set(key, pick.id);
  return pick.id;
}

/** Verteidigung eines KI-Coaches gegen einen bestimmten Gegner */
export function coachDefense(s: GameState, teamId: string, oppId: string): Pick<Tactics, 'defense' | 'pnrD' | 'helpD' | 'crash'> {
  const t = s.teams[teamId]; const ctx = s.leagues[t.leagueId].ctx; const rs = s.leagues[t.leagueId].ruleset;
  const me = avail(s, teamId).sort((a, b) => b.ovr - a.ovr).slice(0, 8).map(sk);
  const opp = avail(s, oppId).sort((a, b) => b.ovr - a.ovr).slice(0, 8).map(sk);
  if (me.length < 5 || opp.length < 5) return { defense: 'man', pnrD: 'drop', helpD: 'normal', crash: 0 };
  const hc = headCoach(s, teamId); const smart = (hc?.tactical ?? 50) / 100;
  const r = (hash(`${teamId}|${oppId}|${s.day}`) % 1000) / 1000;
  const a = (arr: Skills[], k: keyof Skills, n = arr.length) => arr.slice(0, n).reduce((x, y) => x + y[k], 0) / Math.min(n, arr.length);
  const bigs = [...me].sort((x, y) => y.intD - x.intD);
  const big = bigs[0];
  const perDs = me.slice(0, 5).map(x => x.perD); const spread = Math.max(...perDs) - Math.min(...perDs);
  const oppShoot = a(opp, 'three', 6) - ctx.three; const oppCreate = Math.max(...opp.map(x => x.create)) - ctx.create;
  const oppPassBH = Math.max(...opp.map(x => x.pass)) - ctx.pass;
  // Grundschema
  let defense: Tactics['defense'] = 'man';
  if (rs === 'FIBA' && oppShoot < -3 && r < 0.25 + 0.4 * smart) defense = 'zone';
  else if (spread < 14 && a(me, 'perD', 5) > ctx.perD + 2 && r < 0.5) defense = 'switch';
  else if (a(me, 'steal', 5) > ctx.steal + 5 && r > 0.93) defense = 'zone131';
  // Pick-and-Roll-Coverage nach Personal und Gegner
  let pnrD: Tactics['pnrD'] = 'drop';
  if (oppCreate > 14 && oppPassBH < 8 && r < 0.3 + 0.5 * smart) pnrD = 'blitz';
  else if (big.perD > ctx.perD + 3) pnrD = r < 0.5 ? 'hedge' : 'switch';
  else if (big.intD > ctx.intD + 6 || big.block > ctx.block + 8) pnrD = 'drop';
  else pnrD = r < 0.5 ? 'ice' : 'hedge';
  const helpD: Tactics['helpD'] = oppShoot < -2 ? 'packline' : oppShoot > 3 && smart > 0.5 ? 'normal' : 'normal';
  const crash = clamp(Math.round((a(me, 'oreb', 5) - ctx.oreb) / 6), -1, 1);
  return { defense, pnrD, helpD, crash };
}

/** Taktik fürs Spiel: KI komplett vom Coach, beim User nur die Felder auf „Coach entscheidet“ */
export function gameTactics(s: GameState, t: Team, oppId: string): Tactics {
  const tac = { ...t.tactics };
  if (t.id !== s.userTeamId) {
    return { ...tac, offense: coachSystem(s, t.id), ...coachDefense(s, t.id, oppId) };
  }
  if (!tac.offense || tac.offense === 'auto') tac.offense = coachSystem(s, t.id);
  if (!tac.pnrD || tac.pnrD === 'auto') tac.pnrD = coachDefense(s, t.id, oppId).pnrD;
  return tac;
}

/** Eingespieltheit: das gespielte System wächst, andere verblassen langsam */
export function updateFamiliarity(s: GameState, teamId: string, sys: string) {
  const t = s.teams[teamId]; const hc = headCoach(s, teamId);
  const fam = (t.sysFam ??= {});
  const gain = 2.5 + (hc?.tactical ?? 50) / 50 + (teamId === s.userTeamId && s.teamTraining.focus === 'tactics' ? 1.5 : 0);
  for (const k of Object.keys(fam)) if (k !== sys) fam[k] = Math.max(k === 'balanced' ? 75 : 45, fam[k] - 0.4);
  fam[sys] = Math.min(100, famOf(t, sys) + gain);
}

/** Liga-Ausgleich der Taktikwerte (gecacht, alle drei Wochen neu) */
const adjCaches = new WeakMap<GameState, Map<string, number>>();
export function leagueAdj(s: GameState, lg: string): number {
  const key = `${s.saveId}|${lg}|${s.season}|${Math.floor(s.day / 21)}`;
  let adjCache = adjCaches.get(s); if (!adjCache) adjCaches.set(s, adjCache = new Map());
  let v = adjCache.get(key);
  if (v === undefined) {
    const teams = leagueTeams(s, lg);
    v = leagueActAdj(teams.map(t => avail(s, t.id)), s.leagues[lg as keyof typeof s.leagues].ctx, sk);
    if (adjCache.size > 200) adjCache.clear();
    adjCache.set(key, v);
  }
  return v;
}
