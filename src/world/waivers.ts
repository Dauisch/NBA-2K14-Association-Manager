import { teamName } from './state';
// Waivers (NBA): Entlassene Spieler stehen 2 Tage auf der Waiver-Liste. Holt ihn ein anderer Klub (schwächste Teams zuerst),
// übernimmt er den Vertrag und dein totes Geld entfällt. Sonst wird er ein normaler Free Agent.
import type { Contract, Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers, leagueTeams, fmtMoney } from './state';
import { Rng } from '../engine/rng';
import { askingSalary, payroll, rosterLimits, freeJersey } from './manage';
import { teamStrength } from './create';
import { addMessage, addNews } from './season';
import { logTx } from './txlog';

export const WAIVER_DAYS = 2;

export function onWaivers(p: Player): boolean { return !!p.waiver; }

/** Beim Entlassen (NBA) aufrufen, nachdem das tote Geld eingetragen ist. */
export function putOnWaivers(s: GameState, p: Player, contract: Contract, fromTeam: string) {
  p.waiver = { until: s.day + WAIVER_DAYS, from: fromTeam, contract: { ...contract } };
  if (s.phase === 'offseason') resolveWaiver(s, p); // in der Offseason laufen keine Tage: sofort entscheiden
}

/** Wer würde ihn holen? Vertrag muss ins Cap passen (oder Minimum), Kaderplatz frei, Vertrag fair. Schwächste Teams zuerst. */
export function waiverClaimer(s: GameState, p: Player, c: Contract): string | null {
  const lg = s.leagues.NBA;
  if (askingSalary(s, p, 'NBA') < c.salary * 0.9) return null; // zu teuer für seine Leistung
  const teams = leagueTeams(s, 'NBA').filter(t => t.id !== s.userTeamId && t.id !== p.waiver?.from)
    .filter(t => teamPlayers(s, t.id).filter(x => !x.youth).length < rosterLimits('NBA').max || !!cutFor(s, t.id, p))
    .filter(t => c.salary <= lg.salaryCap - payroll(s, t.id) || c.salary <= lg.minSalary * 1.6)
    .sort((a, b) => teamStrength(s, a.id) - teamStrength(s, b.id));
  return teams[0]?.id ?? null;
}

/** Voller Kader: der schwächste Ergänzungsspieler mit kleinem Vertrag macht Platz, wenn der Neue klar besser ist. */
function cutFor(s: GameState, teamId: string, p: Player): Player | null {
  const ps = teamPlayers(s, teamId).filter(x => !x.youth).sort((a, b) => a.ovr - b.ovr);
  if (ps.length < rosterLimits('NBA').max) return null;
  return ps.find(x => !x.loan && !x.contract?.rookie && x.contract && x.contract.salary <= s.leagues.NBA.minSalary * 1.5 && x.ovr <= p.ovr - 4) ?? null;
}

export function resolveWaiver(s: GameState, p: Player) {
  const w = p.waiver; if (!w) return;
  p.waiver = undefined;
  if (p.teamId) return;
  const claim = waiverClaimer(s, p, w.contract);
  if (!claim) return; // freier Free Agent
  const t = s.teams[claim];
  const cut = cutFor(s, claim, p);
  if (cut) { cut.teamId = null; cut.contract = null; cut.role = undefined; if (t.tactics.starters?.includes(cut.id)) t.tactics.starters = null; }
  p.teamId = claim; p.contract = { ...w.contract }; p.jersey = freeJersey(s, claim, new Rng(s.day + p.born)); p.morale = 65; p.mood = `Über Waivers zu ${t.name}`;
  const from = s.teams[w.from];
  if (from?.dead) { from.dead = from.dead.filter(d => d.pid !== p.id); if (!from.dead.length) delete from.dead; }
  addNews(s, { league: 'NBA', icon: '📋', text: `${teamName(t)} holt ${p.firstName} ${p.lastName} über Waivers.`, playerId: p.id, teamId: t.id });
  if (w.from === s.userTeamId) {
    addMessage(s, { from: 'Finanzen', subject: `${p.lastName} über Waivers geholt`, body: `${teamName(t)} übernimmt den Vertrag von ${p.lastName} (${fmtMoney(w.contract.salary, '$')} bis ${w.contract.expires}). Das tote Geld verschwindet von deinem Cap.`, kind: 'contract', playerId: p.id });
    logTx(s, '📋', `${p.firstName} ${p.lastName} über Waivers von ${t.name} geholt, totes Geld entfällt`, p.id);
  }
}

/** Täglich: abgelaufene Waiver-Fristen entscheiden. */
export function waiverTick(s: GameState) {
  for (const p of Object.values(s.players)) if (p.waiver && s.day >= p.waiver.until) resolveWaiver(s, p);
}
