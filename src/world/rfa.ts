import { teamName } from './state';
// Restricted Free Agency (NBA): Läuft der Rookie-Vertrag eines eigenen Spielers aus, kannst du ihm ein Qualifying Offer machen.
// Dann darf er zwar mit anderen Klubs verhandeln, du kannst ein Offer Sheet aber matchen. Unterschreibt er bis zur neuen Saison nirgends, nimmt er das Qualifying Offer an (1 Jahr).
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers, fmtMoney } from './state';
import { Rng } from '../engine/rng';
import { freeJersey, rosterLimits } from './manage';
import { addMessage, addNews } from './season';
import { rivalOffers } from './rivals';
import { logTx } from './txlog';

/** Eigene NBA-Spieler, deren Rookie-Vertrag nach dieser Saison ausläuft. */
export function rfaCandidates(s: GameState): Player[] {
  if (s.teams[s.userTeamId].leagueId !== 'NBA') return [];
  return teamPlayers(s, s.userTeamId).filter(p => p.contract?.rookie && p.contract.expires <= s.season && !p.youth && !p.loan);
}

export function qoAmount(s: GameState, p: Player): number {
  const min = s.leagues.NBA.minSalary;
  return Math.round(Math.max(min * 1.2, (p.contract?.salary ?? min) * 1.25) / 10000) * 10000;
}

export function qoTendered(s: GameState, p: Player): boolean {
  return !(s.noQo ?? []).includes(p.id);
}
export function toggleQo(s: GameState, p: Player) {
  const l = (s.noQo ??= []);
  const i = l.indexOf(p.id);
  if (i >= 0) l.splice(i, 1); else l.push(p.id);
}

/** In processExpiring vor dem Vertragsende: QO-Spieler werden Restricted Free Agents. */
export function applyRfa(s: GameState) {
  const cand = rfaCandidates(s).filter(p => qoTendered(s, p));
  s.noQo = [];
  for (const p of cand) {
    p.rfa = { team: s.userTeamId, qo: qoAmount(s, p), season: s.season };
    p.teamId = null; p.contract = null;
    logTx(s, '🔒', `${p.firstName} ${p.lastName}: Qualifying Offer über ${fmtMoney(p.rfa.qo, '$')}, Restricted Free Agent`, p.id);
  }
}

/** Nach dem Wechsel in die Free Agency: Konkurrenten legen Offer Sheets vor. */
export function offerSheets(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (!p.rfa || p.teamId || p.rfa.season !== s.season || p.rfa.sheet) continue;
    const best = rivalOffers(s, p, true)[0];
    if (!best || best.amount < p.rfa.qo * 1.1) continue;
    const years = s.season - p.born <= 24 ? 4 : 3;
    p.rfa.sheet = { teamId: best.teamId, salary: best.amount, years };
    const t = s.teams[best.teamId];
    addMessage(s, { from: 'Verträge', subject: `Offer Sheet für ${p.firstName} ${p.lastName}`, body: `${teamName(t)} bietet ${p.lastName} ${fmtMoney(best.amount, '$')} pro Saison über ${years} Jahre. Du kannst matchen (dann bleibt er zu diesen Bedingungen) oder ihn ziehen lassen. Ohne Entscheidung geht er zum Saisonstart.`, kind: 'contract', playerId: p.id, action: { label: 'Entscheiden', route: '#/offseason' } });
  }
}

/** Offene Restricted Free Agents des Nutzers. */
export function myRfas(s: GameState): Player[] {
  return Object.values(s.players).filter(p => p.rfa && p.rfa.team === s.userTeamId && !p.teamId && p.rfa.season === s.season);
}

function sign(s: GameState, p: Player, teamId: string, salary: number, years: number) {
  p.teamId = teamId;
  p.contract = { salary, expires: s.season + years };
  p.jersey = freeJersey(s, teamId, new Rng(s.rng + p.born));
  p.mood = teamId === s.userTeamId ? 'Bleibt im Team' : `Neu bei ${s.teams[teamId].name}`;
  p.rfa = undefined;
}

export function matchSheet(s: GameState, p: Player): string {
  const sh = p.rfa?.sheet; if (!sh) return '';
  if (teamPlayers(s, s.userTeamId).filter(x => !x.youth).length >= rosterLimits('NBA').max) return 'Dein Kader ist voll (max. 15). Gib vorher einen Spieler ab.';
  sign(s, p, s.userTeamId, sh.salary, sh.years);
  p.morale = Math.min(100, p.morale + 5);
  logTx(s, '🤝', `Offer Sheet gematcht: ${p.firstName} ${p.lastName} bleibt, ${fmtMoney(sh.salary, '$')} × ${sh.years} J.`, p.id);
  return `${p.lastName} bleibt: Du hast das Angebot von ${s.teams[sh.teamId].name} gematcht.`;
}

export function declineSheet(s: GameState, p: Player): string {
  const sh = p.rfa?.sheet; if (!sh) return '';
  const t = s.teams[sh.teamId];
  sign(s, p, sh.teamId, sh.salary, sh.years);
  p.morale = 75;
  logTx(s, '👋', `${p.firstName} ${p.lastName} wechselt per Offer Sheet zu ${t.name} (${fmtMoney(sh.salary, '$')} × ${sh.years} J.)`, p.id);
  addNews(s, { league: 'NBA', icon: '✍️', text: `${p.firstName} ${p.lastName} unterschreibt ein Offer Sheet bei ${teamName(t)}, sein alter Klub matcht nicht.`, playerId: p.id, teamId: t.id });
  return `${p.lastName} geht zu ${teamName(t)}.`;
}

/** Zu Beginn von startNewSeason (vor dem Saisonwechsel und den KI-Verpflichtungen). */
export function rfaCamp(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (!p.rfa) continue;
    if (p.teamId || p.rfa.season !== s.season) { p.rfa = undefined; continue; }
    if (p.rfa.sheet) { declineSheet(s, p); continue; }
    const full = teamPlayers(s, p.rfa.team).filter(x => !x.youth).length >= rosterLimits('NBA').max;
    if (full) { p.rfa = undefined; continue; } // wird normaler Free Agent
    const qo = p.rfa.qo;
    sign(s, p, s.userTeamId, qo, 1);
    logTx(s, '🔒', `${p.firstName} ${p.lastName} nimmt das Qualifying Offer an (${fmtMoney(qo, '$')}, 1 Jahr)`, p.id);
    addMessage(s, { from: 'Verträge', subject: `${p.firstName} ${p.lastName} nimmt das Qualifying Offer an`, body: `Kein anderer Klub hat ihm genug geboten. ${p.lastName} spielt ein weiteres Jahr für ${fmtMoney(qo, '$')} bei euch und wird danach Free Agent ohne Einschränkung.`, kind: 'contract', playerId: p.id });
  }
}
