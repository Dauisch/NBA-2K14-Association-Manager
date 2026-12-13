import { dec } from './format';
// Gegner-Scouting-Report vor dem Spiel (Match Preparation wie in FM): Spielstil, Form, Stärken/Schwächen, Tipp.
import type { GameState, Game } from './state';
import { leagueTeams, teamPlayers } from './state';
import { teamTotals } from './advanced';
import { coachSystem } from './tactics';
import { SYSTEMS } from '../engine/playbook';

export interface ScoutReport { system: string; form: ('S' | 'N')[]; notes: { good: boolean; text: string }[]; tip: string; thin: boolean }

const rate = (a: number, b: number) => (b > 0 ? a / b : 0);
/** gespielte Spiele (Hauptrunde/Playoffs aller Ligen, wie teamTotals ohne Pokal) */
const gamesOf = (s: GameState, id: string) => Math.max(1, s.games.filter(x => x.played && !x.playoff && !x.cup && (x.home === id || x.away === id)).length);

export function scoutReport(s: GameState, g: Game, oppId: string): ScoutReport {
  const sys = coachSystem(s, oppId);
  const system = SYSTEMS.find(x => x.id === sys)?.name ?? sys;
  const form = s.games.filter(x => x.played && x.score && (x.home === oppId || x.away === oppId)).slice(-5)
    .map(x => ((x.home === oppId) === (x.score![0] > x.score![1]) ? 'S' : 'N') as 'S' | 'N');
  const t = teamTotals(s, oppId, s.season, false);
  const gp = gamesOf(s, oppId);
  const notes: ScoutReport['notes'] = [];
  const thin = t.fga < 200;
  if (!thin) {
    const lgT = leagueTeams(s, g.league).filter(x => x.id !== oppId).map(x => ({ ...teamTotals(s, x.id, s.season, false), _gp: gamesOf(s, x.id) })).filter(x => x.fga > 0);
    const lg = lgT;
    const avg = (f: (x: typeof lgT[0]) => number) => lg.reduce((a, x) => a + f(x), 0) / Math.max(1, lg.length);
    const per = (x: typeof lgT[0]) => x._gp;
    const cmp = (v: number, a: number) => (a > 0 ? v / a - 1 : 0);
    const tpar = rate(t.tpa, t.fga), tparA = avg(x => rate(x.tpa, x.fga));
    const tpp = rate(t.tpm, t.tpa), tppA = avg(x => rate(x.tpm, x.tpa));
    const orb = t.orb / gp, orbA = avg(x => x.orb / per(x));
    const tov = t.tov / gp, tovA = avg(x => x.tov / per(x));
    const ftr = rate(t.fta, t.fga), ftrA = avg(x => rate(x.fta, x.fga));
    const ast = rate(t.ast, t.fgm), astA = avg(x => rate(x.ast, x.fgm));
    const pct = (v: number) => `${Math.round(v * 100)} %`;
    if (cmp(tpar, tparA) > 0.1) notes.push({ good: false, text: `Lebt vom Dreier: ${pct(tpar)} der Würfe von draußen (Liga ${pct(tparA)})${tpp > tppA + 0.02 ? `, und das mit ${pct(tpp)} Treffern` : ''}.` });
    else if (cmp(tpar, tparA) < -0.12) notes.push({ good: true, text: `Wenig Dreier (${pct(tpar)} der Würfe): Zone dicht machen lohnt sich.` });
    if (cmp(orb, orbA) > 0.12) notes.push({ good: false, text: `Stark am offensiven Brett (${dec(orb, 1)} pro Spiel, Liga ${dec(orbA, 1)}): Ausboxen!` });
    if (cmp(tov, tovA) > 0.1) notes.push({ good: true, text: `Viele Ballverluste (${dec(tov, 1)} pro Spiel): Druck auf den Ball zahlt sich aus.` });
    else if (cmp(tov, tovA) < -0.1) notes.push({ good: false, text: `Sehr sicher im Ballvortrag (nur ${dec(tov, 1)} Ballverluste).` });
    if (cmp(ftr, ftrA) > 0.15) notes.push({ good: false, text: `Zieht viele Fouls (Freiwurfrate ${pct(ftr)}): Foulprobleme deiner Bigs möglich.` });
    if (cmp(ast, astA) > 0.1) notes.push({ good: false, text: `Teamorientiert: ${pct(ast)} der Treffer nach Assist.` });
    else if (cmp(ast, astA) < -0.1) notes.push({ good: true, text: `Viel Einzelaktion (${pct(ast)} Assist-Quote): Hilfe-Defense kann greifen.` });
  }
  const star = teamPlayers(s, oppId).filter(p => !p.youth && !(p.injury && p.injury.daysOut > 0)).sort((a, b) => b.ovr - a.ovr)[0];
  const tip = sys === 'pnr' || sys === 'fiveout' ? 'Pick and Roll ist ihr Hauptmittel: Mit einer aggressiven PnR-Verteidigung (Hedge/Blitz) stört man den Ballführer, Switch hilft gegen viele Schützen.'
    : sys === 'post' ? 'Viel Spiel über die Bigs am Brett: Doppeln im Post (Matchplan) oder eine Zone nimmt ihnen die einfachen Punkte.'
    : sys === 'iso' ? `Viele Isolationen${star ? `, meist über ${star.lastName}` : ''}: Den besten Verteidiger auf ihn und notfalls doppeln (Matchplan).`
    : sys === 'motion' || sys === 'princeton' ? 'Viel Bewegung ohne Ball und Backdoor-Cuts: Konzentration in der Mann-Verteidigung, Zone kann den Rhythmus brechen.'
    : 'Ausgewogener Angriff ohne klare Vorliebe: Auf die eigenen Stärken setzen.';
  return { system, form, notes: notes.slice(0, 4), tip, thin };
}
