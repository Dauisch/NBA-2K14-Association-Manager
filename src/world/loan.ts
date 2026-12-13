import { teamName } from './state';
import { dec } from './format';
// Leihgeschäfte: junge Spieler sammeln bei kleineren Klubs Spielzeit und kommen zum Saisonende zurück.
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers, fmtDate } from './state';
import { rosterLimits, freeJersey, askingSalary } from './manage';
import { firstOfficial } from './friendly';
import { logTx } from './txlog';
import { rosterNeeds } from './needs';
import { tradesClosed } from './transfers';
import { addMessage } from './season';
import { Rng } from '../engine/rng';

const LEVEL: Record<string, number> = { NBA: 4, EL: 3 };
const HOME_LEAGUE: Record<string, string> = { ESP: 'ACB', TUR: 'BSL', GRE: 'GBL', SRB: 'ABA', CRO: 'ABA', SLO: 'ABA', MNE: 'ABA', BIH: 'ABA', LTU: 'LKL', ITA: 'LBA', FRA: 'LNB', ISR: 'ISR', GER: 'BBL' };
const level = (lid: string) => LEVEL[lid] ?? 2; // BBL und nationale Ligen

export function canLoan(s: GameState, p: Player): string {
  const me = s.teams[s.userTeamId];
  if (p.teamId !== me.id || p.youth) return 'Nur Profis aus dem eigenen Kader';
  if (me.leagueId === 'NBA') return canStash(s, p);
  if (s.season - p.born > 23) return 'Nur Spieler bis 23';
  if (tradesClosed(s, me.leagueId)) return 'Nach der Trade-Deadline sind keine Leihen mehr möglich';
  if (!p.contract || p.contract.expires <= s.season && s.phase !== 'offseason') return 'Der Vertrag läuft aus: erst verlängern';
  const ps = teamPlayers(s, me.id).filter(x => !x.youth);
  if (ps.length - 1 < rosterLimits(me.leagueId).min) return 'Sonst ist der Kader zu klein';
  if (ps.sort((a, b) => b.ovr - a.ovr).indexOf(p) < 6) return 'Stammspieler werden nicht verliehen';
  return '';
}

/** Bis zu 3 Klubs, bei denen er zu den besten 7 gehören würde (Spielzeit garantiert). */
export function loanOffers(s: GameState, p: Player): { teamId: string; rank: number; need: boolean }[] {
  const me = s.teams[s.userTeamId];
  const out: { teamId: string; rank: number; need: boolean; score: number }[] = [];
  for (const t of Object.values(s.teams)) {
    if (t.id === me.id || level(t.leagueId) > level(me.leagueId) || t.leagueId === 'NBA') continue;
    const ps = teamPlayers(s, t.id).filter(x => !x.youth);
    if (ps.length >= rosterLimits(t.leagueId).max) continue;
    const rank = ps.filter(x => x.ovr > p.ovr).length + 1;
    if (rank > 7) continue;
    const need = rosterNeeds(s, t.id).some(n => n.pos === p.pos);
    const home = HOME_LEAGUE[p.nat] === t.leagueId ? 4 : 0; // in der Heimat spielen sie am liebsten
    out.push({ teamId: t.id, rank, need, score: home + (need ? 3 : 0) + (8 - rank) + (t.leagueId === me.leagueId || t.leagueId === me.natLeague || t.leagueId === me.domestic ? 3 : 0) + (p.nat && s.leagues[t.leagueId]?.name && t.leagueId === (me.natLeague ?? '') ? 1 : 0) - Math.abs(level(t.leagueId) - level(me.leagueId)) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 3).map(({ teamId, rank, need }) => ({ teamId, rank, need }));
}

/** Draft-and-Stash (NBA): frisch gedraftete Spieler ohne NBA-Erfahrung, die nicht aus den USA kommen, spielen ein Jahr in Europa. */
export function canStash(s: GameState, p: Player): string {
  if (p.nat === 'USA') return 'Amerikaner werden nicht in Europa geparkt (dafür wäre die G League da)';
  if (!p.contract?.rookie) return 'Nur Spieler mit Rookie-Vertrag';
  if (p.stats.some(x => x.league === 'NBA' && x.s.gp > 0)) return 'Nur Spieler ohne NBA-Einsatz';
  if (s.season - p.born > 23) return 'Nur Spieler bis 23';
  if (s.phase === 'offseason' && (s.offseasonStep ?? 'draft') === 'draft') return 'Erst nach dem Draft';
  if (s.phase !== 'offseason' && s.day >= firstOfficial(s)) return 'Nur bis zum ersten Saisonspiel';
  return '';
}
export const isNBA = (s: GameState) => s.teams[s.userTeamId].leagueId === 'NBA';

export function loanOut(s: GameState, p: Player, teamId: string): { ok: boolean; text: string } {
  const why = canLoan(s, p); if (why) return { ok: false, text: why };
  if (!loanOffers(s, p).some(o => o.teamId === teamId)) return { ok: false, text: 'Dieser Klub will ihn nicht mehr' };
  const t = s.teams[teamId];
  if (isNBA(s)) {
    // Rechte bleiben beim NBA-Team, der Rookie-Vertrag ruht und verlängert sich um das Jahr in Europa
    const prev = { ...p.contract! };
    const sal = Math.round(Math.max(s.leagues[t.leagueId].minSalary, Math.min(askingSalary(s, p, t.leagueId), s.leagues[t.leagueId].minSalary * 4)) / 10000) * 10000;
    p.loan = { from: s.userTeamId, until: s.phase === 'offseason' ? s.season + 1 : s.season, since: s.day, gp: 0, min: 0, stash: prev };
    p.contract = { salary: sal, expires: p.loan.until };
    p.teamId = teamId; p.jersey = freeJersey(s, teamId, new Rng(s.rng + 17)); p.role = undefined; p.transferListed = false;
    p.mood = `In Europa geparkt (${t.name})`;
    const me = s.teams[s.userTeamId];
    if (me.tactics.starters?.includes(p.id)) me.tactics.starters = null;
    addMessage(s, { from: 'Transfers', subject: `${p.lastName} spielt ein Jahr in Europa`, kind: 'transfer', playerId: p.id,
      body: `${p.firstName} ${p.lastName} spielt die nächste Saison für ${teamName(t)}. Die Draft-Rechte bleiben bei uns, sein Rookie-Vertrag ruht und zählt nicht zum Cap. Zum Saisonende kommt er zurück und du entscheidest neu.` });
    logTx(s, '🌍', `${p.firstName} ${p.lastName} in Europa geparkt: ${teamName(t)}`, p.id);
    return { ok: true, text: `${p.lastName} ist in Europa geparkt.` };
  }
  p.loan = { from: s.userTeamId, until: s.phase === 'offseason' ? s.season + 1 : s.season, since: s.day, gp: 0, min: 0 };
  p.teamId = teamId; p.jersey = freeJersey(s, teamId, new Rng(s.rng + 17)); p.role = undefined; p.transferListed = false;
  p.mood = `Leihe zu ${t.name}`;
  p.morale = Math.min(100, p.morale + 6); // Spielzeit in Aussicht
  const me = s.teams[s.userTeamId];
  if (me.tactics.starters?.includes(p.id)) me.tactics.starters = null;
  addMessage(s, { from: 'Transfers', subject: `${p.lastName} an ${teamName(t)} verliehen`, kind: 'transfer', playerId: p.id,
    body: `${p.firstName} ${p.lastName} spielt bis zum Saisonende für ${teamName(t)}. Der Klub zahlt sein Gehalt. Zum Saisonende kommt er zurück.` });
  logTx(s, '🔁', `${p.firstName} ${p.lastName} an ${teamName(t)} verliehen`, p.id);
  return { ok: true, text: `${p.lastName} ist an ${t.name} verliehen.` };
}

export const loanedOut = (s: GameState) => Object.values(s.players).filter(p => p.loan?.from === s.userTeamId);

/** Zum Saisonende: alle Leihspieler zurück zu ihrem Klub, mit Bilanz. */
export function returnLoans(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (!p.loan) continue;
    const from = p.loan.from, host = p.teamId ? s.teams[p.teamId] : undefined;
    const st = p.stats.filter(x => x.season === s.season && x.teamId === p.teamId && !x.playoffs);
    const gp = st.reduce((a, x) => a + x.s.gp, 0), min = st.reduce((a, x) => a + x.s.min, 0), pts = st.reduce((a, x) => a + x.s.pts, 0);
    const h = p.history.find(x => x.season === s.season);
    const gain = h ? Math.round(p.ovr - h.ovr) : 0;
    const stash = p.loan.stash;
    if (stash) p.contract = { ...stash, expires: stash.expires + 1 }; // das Jahr in Europa zählt nicht
    p.teamId = from; p.loan = undefined; p.jersey = freeJersey(s, from, new Rng(s.rng + 19)); p.mood = 'Zurück von der Leihe';
    if (from === s.userTeamId) addMessage(s, { from: 'Development-Coach', subject: stash ? `${p.lastName} kehrt aus Europa zurück` : `${p.lastName} kehrt von der Leihe zurück`, kind: 'info', playerId: p.id,
      body: `${p.firstName} ${p.lastName} kommt von ${host ? `${teamName(host)}` : 'seinem Leihklub'} zurück: ${gp} Spiele, ${gp ? dec((min / gp), 1) : 0} Minuten und ${gp ? dec((pts / gp), 1) : 0} Punkte im Schnitt. Entwicklung in dieser Saison: ${gain >= 0 ? '+' : ''}${gain} OVR.${stash ? `\n\nSein Rookie-Vertrag läuft jetzt bis ${p.contract?.expires}. Du kannst ihn in den Kader nehmen oder bis zum ersten Saisonspiel noch ein Jahr in Europa parken (Spielerprofil → In Europa parken).` : ''}` });
  }
}

export const loanText = (s: GameState, p: Player) => p.loan?.stash ? `Draft-Rechte bei ${s.teams[p.loan.from]?.name ?? '?'}, spielt bis Saisonende in Europa` : p.loan ? `Leihe von ${s.teams[p.loan.from]?.name ?? '?'} bis Saisonende (seit ${fmtDate(s, p.loan.since)})` : '';
