import { facBonus } from './facilities';
import { teamName } from './state';
import { askFactor, tradeBar } from './difficulty';
import { maxSalary } from './maxdeal';
import { releaseTenDay } from './tenday';
import { protFactor } from './protect';
import { putOnWaivers } from './waivers';
import { unlock } from './achievements';
import { negotiate, type ContractOption } from './agent';
import { promiseBase } from './chat';
// Free Agency, Trades, Ablöse (Europa), Vertragsverlängerungen.
import type { Player } from '../engine/types';
import { Rng, clamp } from '../engine/rng';
import type { GameState, TransferOffer } from './state';
import { teamPlayers, fmtMoney, dayOfDate } from './state';
import { rivalOffers } from './rivals';
import { buyoutFactor } from './buyout';
import { pitchFactor } from './pitch';
import { logTx } from './txlog';
import { ntcConsent, ntcEligible } from './notrade';
import { askingSalary, payroll, playerValue, rosterLimits, freeJersey, apron1, apron2, capSeason } from './manage';
import { addMessage } from './season';
import { recordDeal } from './deadline';

export const tradeValue = (p: Player, season: number) => Math.exp((playerValue(p, season) - 60) / 6);
export const pickValue = (round: 1 | 2) => (round === 1 ? 2.2 : 0.45);

/** Ablösesumme (Europa/Buyout) in Liga-Währung. */
export function transferFee(s: GameState, p: Player): number {
  if (!p.teamId || !p.contract) return 0;
  const lg = s.leagues[s.teams[p.teamId].leagueId];
  const yrs = Math.max(0, p.contract.expires - s.season);
  const base = p.contract.salary * (0.6 + yrs * 0.45) + tradeValue(p, s.season) * (lg.id === 'NBA' ? 400000 : lg.id === 'EL' ? 150000 : 40000);
  return Math.round(base * (p.transferListed ? 0.8 : 1) / 10000) * 10000;
}

export interface Verdict { ok: boolean; reason: string; exc?: 'mle' | 'tp'; mood?: number; counter?: { salary: number; years: number }; patience?: number }

/** Wechselbereitschaft: Liga-Niveau, Prestige, Gehalt. Faktor auf die Gehaltsforderung. */
export function willingness(s: GameState, p: Player, toTeamId: string): number {
  const to = s.teams[toTeamId];
  const from = p.teamId ? s.teams[p.teamId] : null;
  let f = 1;
  const lvl = (id: string) => s.leagues[id as 'NBA'].level;
  if (from && lvl(to.leagueId) < lvl(from.leagueId)) f += 0.25 + (lvl(from.leagueId) - lvl(to.leagueId));
  f += (55 - to.prestige) / 200;
  if (p.hidden.ambition > 70 && to.prestige < 50) f += 0.1;
  f -= facBonus(to, 'housing') * 0.03; // Spielerunterkunft
  { const HOME: Record<string, string> = { BBL: 'GER', ACB: 'ESP', BSL: 'TUR', GBL: 'GRE', LKL: 'LTU', LBA: 'ITA', LNB: 'FRA', ISR: 'ISR' }; if (HOME[to.leagueId] === p.nat) f -= 0.08; } // Heimatliga reizt
  return clamp(f, 0.75, 2.2);
}

/** Forderung eines Free Agents an dein Team, inklusive Konkurrenzangeboten anderer Klubs. */
export function faAsk(s: GameState, p: Player): number {
  const lg = s.leagues[s.teams[s.userTeamId].leagueId];
  const base = Math.max(lg.minSalary, askingSalary(s, p, lg.id) * willingness(s, p, s.userTeamId) * buyoutFactor(s, p) * pitchFactor(s, p) * askFactor(s));
  const best = rivalOffers(s, p)[0];
  if (!best) return base;
  return Math.max(base, best.amount * willingness(s, p, s.userTeamId) / willingness(s, p, best.teamId) * pitchFactor(s, p));
}

export function capSpace(s: GameState, teamId: string): number {
  const t = s.teams[teamId];
  const lg = s.leagues[t.leagueId];
  const limit = t.leagueId === 'NBA' ? lg.salaryCap : t.finances.budget;
  return limit - payroll(s, teamId);
}

/** Mid-Level-Exceptions der laufenden Cap-Saison: ein Topf, aufteilbar auf mehrere Spieler. Wer die volle MLE nutzt, hat keine Taxpayer-MLE mehr und umgekehrt. */
export const MLE = 14_100_000, TPMLE = 5_700_000;
export function exceptionsLeft(s: GameState): { mle: number; tp: number } {
  const e = s.exc && s.exc.season === capSeason(s) ? s.exc : { season: capSeason(s), mle: 0, tp: 0 };
  if (e.tp > 0) return { mle: 0, tp: Math.max(0, TPMLE - e.tp) };
  if (e.mle > 0) return { mle: Math.max(0, MLE - e.mle), tp: 0 };
  return { mle: MLE, tp: TPMLE };
}
function useException(s: GameState, kind: 'mle' | 'tp', salary: number) {
  if (!s.exc || s.exc.season !== capSeason(s)) s.exc = { season: capSeason(s), mle: 0, tp: 0 };
  s.exc[kind] += salary;
}
export function canAfford(s: GameState, teamId: string, salary: number): Verdict {
  const t = s.teams[teamId];
  const lg = s.leagues[t.leagueId];
  const space = capSpace(s, teamId);
  if (t.leagueId === 'NBA') {
    if (salary <= space) return { ok: true, reason: '' };
    if (salary <= lg.minSalary * 1.6) return { ok: true, reason: 'Minimum-Ausnahme' };
    const after = payroll(s, teamId) + salary;
    const ex = exceptionsLeft(s);
    if (salary <= ex.mle && after < apron1(s)) return { ok: true, reason: 'Mid-Level-Exception', exc: 'mle' };
    if (salary <= ex.tp && after < apron2(s)) return { ok: true, reason: 'Taxpayer-Mid-Level', exc: 'tp' };
    return { ok: false, reason: `Kein Platz unter dem Salary Cap. Möglich sind Minimum-Verträge, die Mid-Level-Exception (noch ${fmtMoney(ex.mle, '$')} frei, unter dem First Apron) oder die Taxpayer-MLE (noch ${fmtMoney(ex.tp, '$')} frei, unter dem Second Apron). Pro Saison gibt es nur eine der beiden.` };
  }
  if (salary <= space + t.finances.cash * 0.3) return { ok: true, reason: '' };
  return { ok: false, reason: 'Das Gehaltsbudget reicht nicht.' };
}

export function signFreeAgent(s: GameState, p: Player, salary: number, years: number, promiseStarter = false, option?: ContractOption, bonus = 0, ntc = false): Verdict {
  if (ntc && !ntcEligible(s, p)) ntc = false;
  const team = s.teams[s.userTeamId];
  const lim = rosterLimits(team.leagueId);
  if (teamPlayers(s, team.id).filter(x => !x.youth).length >= lim.max) return { ok: false, reason: `Kader ist voll (max. ${lim.max}).` };
  if (team.leagueId === 'NBA' && salary > maxSalary(s, p).amount) return { ok: false, reason: `Mehr als das Maximalgehalt ist nicht erlaubt: ${maxSalary(s, p).label} = ${fmtMoney(maxSalary(s, p).amount, '$')}.` };
  if (p.waiver) return { ok: false, reason: `${p.lastName} steht noch auf der Waiver-Liste. Erst wenn ihn niemand holt, ist er frei.` };
  if (p.rfa?.sheet) return { ok: false, reason: `Ein Offer Sheet von ${s.teams[p.rfa.sheet.teamId].name} liegt vor. Matche es oder lass ihn ziehen (Offseason-Seite).` };
  const aff = canAfford(s, team.id, salary);
  if (!aff.ok) return aff;
  const ask = faAsk(s, p) * 0.94;
  const ratio = salary / ask;
  const neg = negotiate(s, p, ask, salary, years, promiseStarter, s.leagues[team.leagueId].currency, option, bonus, ntc);
  if (!neg.ok) return { ok: false, reason: neg.reason, mood: ratio, counter: neg.counter, patience: neg.patience };
  if (promiseStarter) p.promises.push({ kind: 'starter', due: s.day + 60, text: 'Startplatz', base: promiseBase(s, p) });
  if (aff.exc) useException(s, aff.exc, salary);
  p.teamId = team.id;
  p.contract = { salary, expires: (s.phase === 'offseason' ? s.season + 1 : s.season) + years - 1, option: years >= 2 ? option : undefined, poBonus: bonus || undefined, noTrade: ntc || undefined };
  p.jersey = freeJersey(s, team.id, new Rng(s.rng + 7));
  p.morale = clamp(65 + (ratio - 1) * 40, 40, 95);
  p.mood = 'Neu im Team';
  p.rfa = undefined;
  unlock(s, 'fa');
  logTx(s, '✍️', `${p.firstName} ${p.lastName} verpflichtet: ${fmtMoney(salary, s.leagues[team.leagueId].currency)} × ${years} J.${aff.exc ? ` (${aff.exc === 'mle' ? 'MLE' : 'Taxpayer-MLE'})` : ''}`, p.id);
  addMessage(s, { from: 'Trades', subject: `${p.firstName} ${p.lastName} unterschreibt`, body: `${p.firstName} ${p.lastName} unterschreibt für ${years} Saison(en) bei euch (${fmtMoney(salary, s.leagues[team.leagueId].currency)} pro Saison).`, kind: 'transfer', playerId: p.id });
  return { ok: true, reason: 'Vertrag unterschrieben!' };
}

export function extendContract(s: GameState, p: Player, salary: number, years: number, promiseStarter = false, option?: ContractOption, bonus = 0, ntc = false): Verdict {
  if (ntc && !ntcEligible(s, p)) ntc = false;
  const team = s.teams[s.userTeamId];
  if (team.leagueId === 'NBA' && salary > maxSalary(s, p, true).amount) return { ok: false, reason: `Mehr als das Maximalgehalt ist nicht erlaubt: ${maxSalary(s, p, true).label} = ${fmtMoney(maxSalary(s, p, true).amount, '$')}.` };
  const ask = askingSalary(s, p, team.leagueId) * askFactor(s) * (1.05 - p.hidden.loyalty / 400) * (p.morale < 40 ? 1.25 : p.morale > 75 ? 0.95 : 1) * 0.95;
  if (p.morale < 25) return { ok: false, reason: `${p.lastName} ist unzufrieden und will nicht verlängern.` };
  const neg = negotiate(s, p, ask, salary, years, promiseStarter, s.leagues[team.leagueId].currency, option, bonus, ntc);
  if (!neg.ok) return { ok: false, reason: neg.reason, counter: neg.counter, patience: neg.patience };
  if (promiseStarter) p.promises.push({ kind: 'starter', due: s.day + 60, text: 'Startplatz', base: promiseBase(s, p) });
  const raise = salary - (p.contract?.salary ?? 0);
  if (raise > 0 && team.leagueId !== 'NBA' && raise > capSpace(s, team.id) + team.finances.cash * 0.3) return { ok: false, reason: 'Das Gehaltsbudget reicht nicht für diese Erhöhung.' };
  const base = Math.max(p.contract?.expires ?? s.season, s.season);
  p.contract = { salary, expires: base + years, rookie: false, option: base + years - s.season >= 2 ? option : undefined, poBonus: bonus || undefined, noTrade: ntc || undefined };
  p.morale = clamp(p.morale + 8, 0, 100);
  p.mood = 'Vertrag verlängert';
  logTx(s, '📝', `${p.firstName} ${p.lastName} verlängert bis ${base + years}: ${fmtMoney(salary, s.leagues[s.teams[s.userTeamId].leagueId].currency)} pro Saison`, p.id);
  return { ok: true, reason: `${p.lastName} verlängert bis ${base + years}.` };
}

/** NBA: Restgehalt bleibt als totes Geld auf dem Cap. Stretch verteilt es auf doppelt so viele Jahre plus eins. */
export function releaseTerms(s: GameState, p: Player, stretch: boolean) {
  const from = capSeason(s), c = p.contract!;
  const yrs = Math.max(1, c.expires - from + 1);
  const total = c.salary * yrs;
  const n = stretch ? 2 * yrs + 1 : yrs;
  return { from, until: from + n - 1, amount: Math.round(total / n / 10000) * 10000, years: n, total };
}
export function releasePlayer(s: GameState, p: Player, stretch = false) {
  if (p.tenDay) { releaseTenDay(s, p); logTx(s, '✂️', `${p.firstName} ${p.lastName}: Zehn-Tages-Vertrag beendet`, p.id); return; }
  const team = s.teams[s.userTeamId];
  if (p.contract && team.leagueId === 'NBA') {
    const r = releaseTerms(s, p, stretch);
    (team.dead ??= []).push({ pid: p.id, name: `${p.firstName} ${p.lastName}`, amount: r.amount, from: r.from, until: r.until, stretch: stretch || undefined });
    addMessage(s, { from: 'Finanzen', subject: `${p.lastName} entlassen`, kind: 'contract', playerId: p.id,
      body: `${stretch ? 'Mit Stretch-Klausel: ' : ''}${fmtMoney(r.amount, '$')} pro Saison bleiben als totes Gehalt auf dem Cap, ${r.years === 1 ? `nur ${r.from - 1}/${String(r.from).slice(2)}` : `von ${r.from - 1}/${String(r.from).slice(2)} bis ${r.until - 1}/${String(r.until).slice(2)}`}.` });
    logTx(s, '✂️', `${p.firstName} ${p.lastName} entlassen${stretch ? ' (Stretch)' : ''}: ${fmtMoney(r.amount, '$')} totes Geld pro Saison bis ${r.until - 1}/${String(r.until).slice(2)}`, p.id);
    const old = p.contract;
    p.teamId = null; p.contract = null; p.morale = 40; p.role = undefined;
    putOnWaivers(s, p, old, team.id);
    return;
  }
  if (p.contract) {
    const yrs = Math.max(1, p.contract.expires - s.season + 1);
    const cost = Math.round(p.contract.salary * yrs * (team.leagueId === 'NBA' ? 1 : 0.5));
    team.finances.cash -= cost;
    addMessage(s, { from: 'Finanzen', subject: `${p.lastName} entlassen`, body: `Abfindung: ${fmtMoney(cost, s.leagues[team.leagueId].currency)}.`, kind: 'contract' });
    logTx(s, '✂️', `${p.firstName} ${p.lastName} entlassen, Abfindung ${fmtMoney(cost, s.leagues[team.leagueId].currency)}`, p.id);
  }
  p.teamId = null; p.contract = null; p.morale = 40; p.role = undefined;
}

export interface TradeProposal { give: string[]; get: string[]; givePicks: string[]; getPicks: string[]; fee: number; prot?: Record<string, number> }

export interface MultiTradeAsset { id: string; from: string; to: string; prot?: number }
export interface MultiTradeProposal {
  teams: string[]; // 3 oder 4 eindeutige Team-IDs; teams[0] = eigenes Team
  players: MultiTradeAsset[];
  picks: MultiTradeAsset[];
}
export interface MultiTeamEval { ok: boolean; score: number; reason: string; inSal: number; outSal: number }
export interface MultiTradeVerdict { ok: boolean; reason: string; perTeam: Record<string, MultiTeamEval> }

/** KI bewertet ein Tauschangebot aus ihrer Sicht. */
/** Trade-Deadline: NBA Anfang Februar, Europa Ende Februar (Meldeschluss). In der Offseason ist alles offen. */
export function deadlineDay(s: GameState, league: string): number {
  return league === 'NBA' ? dayOfDate(s, s.season, 2, 6) : dayOfDate(s, s.season, 2, 28);
}
export function tradesClosed(s: GameState, league: string): boolean {
  return s.phase !== 'offseason' && s.day > deadlineDay(s, league);
}

export function evaluateTrade(s: GameState, otherTeamId: string, t: TradeProposal): Verdict & { score: number } {
  const me = s.teams[s.userTeamId], other = s.teams[otherTeamId];
  if (tradesClosed(s, me.leagueId) || tradesClosed(s, other.leagueId)) return { ok: false, reason: 'Die Trade-Deadline ist vorbei. Trades sind erst wieder in der Offseason möglich.', score: 0 };
  if ([...t.get, ...t.give].some(id => s.players[id]?.loan)) return { ok: false, reason: 'Leihspieler können nicht getauscht werden.', score: 0 };
  const val = (ids: string[]) => ids.reduce((a, id) => a + tradeValue(s.players[id], s.season) * (s.players[id].transferListed && s.players[id].teamId !== s.userTeamId ? 0.8 : 1), 0);
  const pv = (ids: string[]) => ids.reduce((a, id) => { const k = s.picks.find(p => p.id === id)!; return a + pickValue(k.round) * protFactor(s, k, t.prot?.[id] ?? k.prot ?? 0); }, 0);
  const cur = s.leagues[other.leagueId];
  const feeVal = t.fee / (cur.id === 'NBA' ? 400000 : cur.id === 'EL' ? 150000 : 40000);
  const receive = val(t.give) + pv(t.givePicks) + feeVal;
  const lose = val(t.get) + pv(t.getPicks);
  // Kadergrößen prüfen
  const lim = rosterLimits(other.leagueId), limMe = rosterLimits(me.leagueId);
  const otherN = teamPlayers(s, otherTeamId).filter(p => !p.youth).length - t.get.length + t.give.length;
  const meN = teamPlayers(s, me.id).filter(p => !p.youth).length + t.get.length - t.give.length;
  if (otherN > lim.max + 1) return { ok: false, reason: `${other.name}: zu viele Spieler im Kader.`, score: 0 };
  if (meN > limMe.max) return { ok: false, reason: `Dein Kader wäre zu groß (max. ${limMe.max}).`, score: 0 };
  if (otherN < lim.min - 2) return { ok: false, reason: `${other.name}: zu wenige Spieler übrig.`, score: 0 };
  // Gehälter (NBA: Matching wenn über dem Cap)
  const sal = (ids: string[]) => ids.reduce((a, id) => a + (s.players[id].contract?.salary ?? 0), 0);
  const inSal = sal(t.get), outSal = sal(t.give);
  if (me.leagueId === 'NBA' && other.leagueId === 'NBA') {
    const after = payroll(s, me.id) - outSal + inSal;
    if (after > apron2(s) && t.give.length > 1 && t.get.some(id => (s.players[id].contract?.salary ?? 0) > Math.max(0, ...t.give.map(g => s.players[g].contract?.salary ?? 0)))) return { ok: false, reason: 'Über dem Second Apron dürfen keine Gehälter gebündelt werden (kein Spieler, der mehr verdient als dein teuerster abgegebener).', score: 0 };
    if (after > apron1(s) && inSal > outSal) return { ok: false, reason: 'Über dem First Apron darfst du nicht mehr Gehalt aufnehmen, als du abgibst.', score: 0 };
    if (after > cur.salaryCap && inSal > outSal * 1.25 + 250000) return { ok: false, reason: 'Gehälter passen nicht (über dem Cap max. 125 % des abgegebenen Gehalts).', score: 0 };
  } else if (inSal - outSal > capSpace(s, me.id) + me.finances.cash * 0.3 && inSal > outSal) return { ok: false, reason: 'Dein Budget reicht nicht für die Gehälter.', score: 0 };
  if (t.fee > me.finances.cash) return { ok: false, reason: 'Nicht genug Geld auf dem Konto für die Ablöse.', score: 0 };
  // Spieler-Zustimmung bei Wechsel in schwächere Liga
  for (const id of t.get) {
    const p = s.players[id];
    if (me.leagueId !== other.leagueId && willingness(s, p, me.id) > 1.35 && (p.contract?.salary ?? 0) < askingSalary(s, p, me.leagueId) * 1.3) {
      return { ok: false, reason: `${p.lastName} möchte nicht in die ${s.leagues[me.leagueId].name} wechseln.`, score: 0 };
    }
  }
  // No-Trade-Klauseln: der Spieler muss zustimmen
  for (const id of t.give) { const c = ntcConsent(s, s.players[id], otherTeamId); if (!c.ok) return { ok: false, reason: c.reason, score: 0 }; }
  for (const id of t.get) { const c = ntcConsent(s, s.players[id], me.id); if (!c.ok) return { ok: false, reason: c.reason, score: 0 }; }
  const score = receive / Math.max(0.01, lose);
  if (lose === 0) return { ok: receive > 0, reason: receive > 0 ? 'Angenommen' : 'Leeres Angebot', score };
  if (score >= tradeBar(s)) return { ok: true, reason: `${teamName(other)} nimmt an!`, score };
  if (score >= tradeBar(s) - 0.23) return { ok: false, reason: 'Knapp daneben – leg noch etwas drauf.', score };
  return { ok: false, reason: 'Abgelehnt. Das Angebot ist deutlich zu niedrig.', score };
}

export function executeTrade(s: GameState, otherTeamId: string, t: TradeProposal) {
  const me = s.userTeamId;
  if (s.phase !== 'offseason') recordDeal(s, s.teams[me].leagueId, me, t.get.map(id => s.players[id]), otherTeamId, t.give.map(id => s.players[id]), { fee: t.fee, aPicks: t.getPicks.map(id => s.picks.find(k => k.id === id)!.round), bPicks: t.givePicks.map(id => s.picks.find(k => k.id === id)!.round), user: true });
  const rng = new Rng(s.rng + 13);
  for (const id of [...t.give, ...t.get]) if (s.players[id].contract?.noTrade) delete s.players[id].contract!.noTrade; // Klausel erlischt beim Trade
  for (const id of t.give) { const p = s.players[id]; p.farm = undefined; p.teamId = otherTeamId; p.transferListed = false; p.role = undefined; p.jersey = freeJersey(s, otherTeamId, rng); p.mood = `Abgegeben an ${s.teams[otherTeamId].name}`; }
  for (const id of t.get) {
    const p = s.players[id]; p.teamId = me; p.jersey = freeJersey(s, me, rng); p.mood = 'Neu im Team'; p.morale = 65;
    if (s.teams[me].leagueId !== s.teams[otherTeamId].leagueId && p.contract) p.contract.salary = Math.max(p.contract.salary, Math.round(askingSalary(s, p, s.teams[me].leagueId) / 10000) * 10000);
  }
  for (const id of t.givePicks) { const k = s.picks.find(p => p.id === id)!; k.owner = otherTeamId; if (t.prot?.[id]) k.prot = t.prot[id]; }
  for (const id of t.getPicks) s.picks.find(p => p.id === id)!.owner = me;
  if (t.fee) { s.teams[me].finances.cash -= t.fee; s.teams[otherTeamId].finances.cash += t.fee; }
  const team = s.teams[me];
  team.tactics.starters = team.tactics.starters?.filter(id => s.players[id]?.teamId === me) ?? null;
  if (team.tactics.starters && team.tactics.starters.length !== 5) team.tactics.starters = null;
  const names = (ids: string[]) => ids.map(id => `${s.players[id].firstName} ${s.players[id].lastName}`).join(', ') || '–';
  unlock(s, 'trade');
  logTx(s, '🔄', `Trade mit ${s.teams[otherTeamId].name}: Neu ${names(t.get)}${t.getPicks.length ? ` + ${t.getPicks.length} Pick(s)` : ''}, abgegeben ${names(t.give)}${t.givePicks.length ? ` + ${t.givePicks.length} Pick(s)` : ''}${t.fee ? `, Ablöse ${fmtMoney(Math.abs(t.fee), s.leagues[team.leagueId].currency)} ${t.fee > 0 ? 'gezahlt' : 'erhalten'}` : ''}`, t.get[0] ?? t.give[0]);
  addMessage(s, { from: 'Trades', subject: `Trade mit ${teamName(s.teams[otherTeamId])}`, body: `Neu: ${names(t.get)}${t.getPicks.length ? ` + ${t.getPicks.length} Pick(s)` : ''}. Abgegeben: ${names(t.give)}${t.givePicks.length ? ` + ${t.givePicks.length} Pick(s)` : ''}${t.fee ? `. Ablöse: ${fmtMoney(t.fee, s.leagues[team.leagueId].currency)}` : ''}.`, kind: 'transfer' });
}

/** Bewertet einen 3- oder 4-Team-Trade für jedes beteiligte Team (Cap, Aprons, Kader, NTC, KI-Gegenwert). */
export function evaluateMultiTrade(s: GameState, mt: MultiTradeProposal): MultiTradeVerdict {
  const perTeam: Record<string, MultiTeamEval> = {};
  const uniq = new Set(mt.teams);
  if (mt.teams.length < 3 || mt.teams.length > 4 || uniq.size !== mt.teams.length || mt.teams[0] !== s.userTeamId) {
    return { ok: false, reason: 'Ein Multi-Team-Trade braucht 3 oder 4 verschiedene Teams (inkl. deinem Team).', perTeam };
  }
  for (const tid of mt.teams) {
    const t = s.teams[tid];
    if (!t) return { ok: false, reason: 'Unbekanntes Team im Trade.', perTeam };
    if (tradesClosed(s, t.leagueId)) return { ok: false, reason: 'Die Trade-Deadline ist vorbei. Trades sind erst wieder in der Offseason möglich.', perTeam };
  }
  const seenP = new Set<string>(), seenK = new Set<string>();
  for (const a of mt.players) {
    if (seenP.has(a.id)) return { ok: false, reason: 'Ein Spieler ist doppelt im Trade eingetragen.', perTeam };
    seenP.add(a.id);
    const p = s.players[a.id];
    if (!p || p.teamId !== a.from || !uniq.has(a.from) || !uniq.has(a.to) || a.from === a.to) {
      return { ok: false, reason: 'Ungültige Spieler-Zuordnung im Multi-Team-Trade.', perTeam };
    }
    if (p.loan) return { ok: false, reason: 'Leihspieler können nicht getauscht werden.', perTeam };
  }
  for (const a of mt.picks) {
    if (seenK.has(a.id)) return { ok: false, reason: 'Ein Draft-Pick ist doppelt im Trade eingetragen.', perTeam };
    seenK.add(a.id);
    const k = s.picks.find(x => x.id === a.id);
    if (!k || k.owner !== a.from || !uniq.has(a.from) || !uniq.has(a.to) || a.from === a.to) {
      return { ok: false, reason: 'Ungültige Draft-Pick-Zuordnung im Multi-Team-Trade.', perTeam };
    }
  }

  const sal = (ids: string[]) => ids.reduce((acc, id) => acc + (s.players[id]?.contract?.salary ?? 0), 0);
  const pVal = (ids: string[], ownerDiscount: boolean) => ids.reduce((acc, id) => {
    const p = s.players[id];
    return acc + tradeValue(p, s.season) * (ownerDiscount && p.transferListed ? 0.8 : 1);
  }, 0);
  const kVal = (items: MultiTradeAsset[]) => items.reduce((acc, a) => {
    const k = s.picks.find(x => x.id === a.id)!;
    return acc + pickValue(k.round) * protFactor(s, k, a.prot ?? k.prot ?? 0);
  }, 0);

  let firstFail = '';
  for (const tid of mt.teams) {
    const t = s.teams[tid];
    const lg = s.leagues[t.leagueId];
    const isMe = tid === s.userTeamId;
    const outP = mt.players.filter(a => a.from === tid);
    const inP = mt.players.filter(a => a.to === tid);
    const outK = mt.picks.filter(a => a.from === tid);
    const inK = mt.picks.filter(a => a.to === tid);
    const outPIds = outP.map(a => a.id), inPIds = inP.map(a => a.id);
    const inSal = sal(inPIds), outSal = sal(outPIds);

    const fail = (reason: string, score = 0) => {
      perTeam[tid] = { ok: false, score, reason, inSal, outSal };
      if (!firstFail) firstFail = reason;
    };

    if (outP.length + outK.length === 0 || inP.length + inK.length === 0) {
      fail(`${teamName(t)}: jedes Team muss mindestens einen Spieler oder Pick abgeben und erhalten.`);
      continue;
    }

    // Kadergrößen
    const lim = rosterLimits(t.leagueId);
    const afterN = teamPlayers(s, tid).filter(p => !p.youth).length - outP.length + inP.length;
    if (isMe && afterN > lim.max) { fail(`Dein Kader wäre zu groß (max. ${lim.max}).`); continue; }
    if (!isMe && afterN > lim.max + 1) { fail(`${t.abbr}: zu viele Spieler im Kader.`); continue; }
    if (afterN < lim.min - 2) { fail(`${isMe ? 'Dein Team' : t.abbr}: zu wenige Spieler übrig.`); continue; }

    // Gehälter / Cap / Aprons
    if (t.leagueId === 'NBA') {
      const after = payroll(s, tid) - outSal + inSal;
      const maxOut = Math.max(0, ...outPIds.map(id => s.players[id]?.contract?.salary ?? 0));
      if (after > apron2(s) && outPIds.length > 1 && inPIds.some(id => (s.players[id]?.contract?.salary ?? 0) > maxOut)) {
        fail(`${isMe ? 'Dein Team' : t.abbr}: Über dem Second Apron dürfen keine Gehälter gebündelt werden.`); continue;
      }
      if (after > apron1(s) && inSal > outSal) {
        fail(`${isMe ? 'Dein Team' : t.abbr}: Über dem First Apron darf nicht mehr Gehalt aufgenommen als abgegeben werden.`); continue;
      }
      if (after > lg.salaryCap && inSal > outSal * 1.25 + 250000) {
        fail(`${isMe ? 'Dein Team' : t.abbr}: Gehälter passen nicht (über dem Cap max. 125 % + 250k).`); continue;
      }
    } else if (inSal - outSal > capSpace(s, tid) + t.finances.cash * 0.3 && inSal > outSal) {
      fail(`${isMe ? 'Dein Team' : t.abbr}: Gehaltsbudget reicht nicht.`); continue;
    }

    // No-Trade-Klauseln für abgehende Spieler
    let ntcErr = '';
    for (const a of outP) {
      const c = ntcConsent(s, s.players[a.id], a.to);
      if (!c.ok) { ntcErr = c.reason; break; }
    }
    if (ntcErr) { fail(ntcErr); continue; }

    if (isMe) {
      perTeam[tid] = { ok: true, score: 1, reason: 'Regeln erfüllt', inSal, outSal };
      continue;
    }

    // KI-Fairness-Bewertung aus Sicht dieses Teams
    const receive = pVal(inPIds, false) + kVal(inK);
    const lose = pVal(outPIds, true) + kVal(outK);
    const score = lose <= 0.001 ? (receive > 0 ? 2 : 0) : receive / Math.max(0.01, lose);
    const bar = tradeBar(s);
    if (score >= bar) {
      perTeam[tid] = { ok: true, score, reason: `${t.abbr} nimmt an!`, inSal, outSal };
    } else if (score >= bar - 0.23) {
      fail(`${t.abbr}: knapp daneben – braucht noch etwas mehr Gegenwert.`, score);
    } else {
      fail(`${t.abbr}: abgelehnt – Gegenwert deutlich zu niedrig.`, score);
    }
  }

  const allOk = mt.teams.every(tid => perTeam[tid]?.ok);
  return { ok: allOk, reason: allOk ? 'Alle beteiligten Teams nehmen an!' : firstFail || 'Trade nicht möglich.', perTeam };
}

/** Führt einen 3- oder 4-Team-Trade atomar aus. */
export function executeMultiTrade(s: GameState, mt: MultiTradeProposal) {
  const me = s.userTeamId;
  const rng = new Rng(s.rng + 17);

  // Deal für die Saison-Übersicht festhalten (eigene Zu-/Abgänge + Hauptpartner)
  if (s.phase !== 'offseason') {
    const myInP = mt.players.filter(a => a.to === me).map(a => s.players[a.id]);
    const myOutP = mt.players.filter(a => a.from === me).map(a => s.players[a.id]);
    const myInK = mt.picks.filter(a => a.to === me).map(a => s.picks.find(k => k.id === a.id)!.round);
    const myOutK = mt.picks.filter(a => a.from === me).map(a => s.picks.find(k => k.id === a.id)!.round);
    const partner = mt.teams[1];
    recordDeal(s, s.teams[me].leagueId, me, myInP, partner, myOutP, { aPicks: myInK, bPicks: myOutK, user: true });
  }

  for (const a of mt.players) {
    const p = s.players[a.id];
    if (p.contract?.noTrade) delete p.contract.noTrade;
    p.farm = undefined;
    p.teamId = a.to;
    p.transferListed = false;
    p.role = undefined;
    p.jersey = freeJersey(s, a.to, rng);
    p.morale = a.to === me ? 65 : clamp(p.morale - 4, 30, 90);
    p.mood = a.to === me ? 'Neu im Team' : `Getradet zu ${s.teams[a.to].name}`;
  }
  for (const a of mt.picks) {
    const k = s.picks.find(x => x.id === a.id)!;
    k.owner = a.to;
    if (a.prot) k.prot = a.prot;
  }
  for (const tid of mt.teams) {
    const tm = s.teams[tid];
    tm.tactics.starters = tm.tactics.starters?.filter(id => s.players[id]?.teamId === tid) ?? null;
    if (tm.tactics.starters && tm.tactics.starters.length !== 5) tm.tactics.starters = null;
  }

  const summaryParts = mt.teams.map(tid => {
    const tm = s.teams[tid];
    const inP = mt.players.filter(a => a.to === tid).map(a => `${s.players[a.id].firstName} ${s.players[a.id].lastName}`);
    const inK = mt.picks.filter(a => a.to === tid).length;
    const items = [...inP, ...(inK ? [`${inK} Pick${inK > 1 ? 's' : ''}`] : [])];
    return `${tm.abbr} erhält ${items.join(', ') || '–'}`;
  });
  const summary = summaryParts.join(' · ');
  const firstPid = mt.players.find(a => a.to === me)?.id ?? mt.players[0]?.id;
  unlock(s, 'trade');
  logTx(s, '🔄', `${mt.teams.length}-Team-Trade: ${summary}`, firstPid);
  addMessage(s, {
    from: 'Trades',
    subject: `${mt.teams.length}-Team-Trade abgeschlossen`,
    body: summary,
    kind: 'transfer',
  });
}

/** KI-Teams machen gelegentlich Angebote für eigene Spieler. */
export function aiOffers(s: GameState, rng: Rng) {
  if (tradesClosed(s, s.teams[s.userTeamId].leagueId)) return;
  const mine = teamPlayers(s, s.userTeamId).filter(p => !p.youth);
  const listed = mine.filter(p => p.transferListed);
  // Deadline-Endspurt: in der letzten Woche vor der Trade-Deadline fragen KI-Teams dreimal so oft an
  const dl = deadlineDay(s, s.teams[s.userTeamId].leagueId);
  const rush = s.phase !== 'offseason' && s.day >= dl - 7 && s.day <= dl ? 3 : 1;
  if (!rng.chance((0.03 + listed.length * 0.04) * rush)) return;
  if (mine.length < 9) return;
  const target = listed.length && rng.chance(0.7) ? rng.pick(listed) : rng.pick(mine.sort((a, b) => b.ovr - a.ovr).slice(0, 10));
  const lg = s.teams[s.userTeamId].leagueId;
  const others = Object.values(s.teams).filter(t => t.leagueId === lg && t.id !== s.userTeamId);
  const other = rng.pick(others);
  if (!ntcConsent(s, target, other.id).ok) return; // Veto: Klub fragt gar nicht erst an
  const v = tradeValue(target, s.season);
  // passendes Gegenangebot aus deren Kader
  const theirs = teamPlayers(s, other.id).filter(p => !p.youth).sort((a, b) => Math.abs(tradeValue(a, s.season) - v * 0.9) - Math.abs(tradeValue(b, s.season) - v * 0.9));
  const offer: TransferOffer = { id: `o${s.day}${rng.int(0, 9999)}`, fromTeam: other.id, toTeam: s.userTeamId, playerIds: [target.id], getPlayerIds: theirs[0] ? [theirs[0].id] : [], status: 'open', day: s.day };
  if (lg !== 'NBA') { offer.getPlayerIds = []; offer.fee = Math.round(transferFee(s, target) * rng.range(0.85, 1.2) / 10000) * 10000; }
  s.offers.unshift(offer);
  s.offers = s.offers.slice(0, 20);
  addMessage(s, { from: `${teamName(other)}`, subject: `Anfrage für ${target.firstName} ${target.lastName}`, body: offer.fee ? `Wir bieten ${fmtMoney(offer.fee, s.leagues[lg].currency)} Ablöse für ${target.lastName}.` : `Wir bieten ${offer.getPlayerIds.map(id => s.players[id].firstName + ' ' + s.players[id].lastName).join(', ')} im Tausch für ${target.lastName}.`, kind: 'transfer', action: { label: 'Angebot ansehen', route: '#/market/offers' } });
}

export function acceptOffer(s: GameState, o: TransferOffer) {
  if (o.status !== 'open') return;
  if (tradesClosed(s, s.teams[s.userTeamId].leagueId)) { o.status = 'rejected'; return; }
  if (!o.playerIds.every(id => s.players[id]?.teamId === s.userTeamId) || !o.getPlayerIds.every(id => s.players[id]?.teamId === o.fromTeam)) { o.status = 'rejected'; return; }
  if (o.fee && s.teams[o.fromTeam].finances.cash < o.fee) s.teams[o.fromTeam].finances.cash += o.fee; // KI hat immer genug Geld
  executeTrade(s, o.fromTeam, { give: o.playerIds, get: o.getPlayerIds, givePicks: [], getPicks: [], fee: -(o.fee ?? 0) });
  o.status = 'accepted';
}

/**
 * Trade-Finder: ergänzt ein Angebot so, dass die KI zustimmt.
 * - Wenn schon Spieler/Picks gewünscht sind: günstigstes Paket aus dem eigenen Kader (1–2 Teile, bei Europa auch Ablöse).
 * - Wenn nur angeboten wird: das Beste, was die KI dafür hergibt.
 */
export function suggestTrade(s: GameState, otherTeamId: string, t: TradeProposal): { prop: TradeProposal; text: string } | null {
  const me = s.userTeamId;
  const euro = s.teams[me].leagueId !== 'NBA' || s.teams[otherTeamId].leagueId !== 'NBA';
  const sc = (p: TradeProposal) => { const r = evaluateTrade(s, otherTeamId, p); return r.ok ? r.score : 0; };
  type Asset = { kind: 'p' | 'k'; id: string; v: number };
  const pickAssets = (owner: string, used: string[]): Asset[] => s.picks.filter(k => k.owner === owner && !used.includes(k.id)).map(k => ({ kind: 'k', id: k.id, v: pickValue(k.round) * protFactor(s, k) }));
  const best = (assets: Asset[], build: (a: Asset[]) => TradeProposal, better: (a: number, b: number, na: number, nb: number) => boolean) => {
    let found: { prop: TradeProposal; score: number; n: number } | null = null;
    const tryCombo = (combo: Asset[]) => {
      const prop = build(combo); const score = sc(prop);
      if (score && (!found || better(score, found.score, combo.length, found.n))) found = { prop, score, n: combo.length };
    };
    for (let i = 0; i < assets.length; i++) { tryCombo([assets[i]]); for (let j = i + 1; j < assets.length; j++) tryCombo([assets[i], assets[j]]); }
    return found as { prop: TradeProposal; score: number; n: number } | null;
  };
  if (t.get.length || t.getPicks.length) {
    if (sc(t)) return { prop: t, text: 'Das Angebot passt bereits.' };
    const mine: Asset[] = teamPlayers(s, me).filter(p => !t.give.includes(p.id) && !p.youth).map((p): Asset => ({ kind: 'p', id: p.id, v: tradeValue(p, s.season) }))
      .concat(pickAssets(me, t.givePicks)).sort((a, b) => a.v - b.v).slice(0, 18);
    const build = (a: Asset[]): TradeProposal => ({ ...t, give: [...t.give, ...a.filter(x => x.kind === 'p').map(x => x.id)], givePicks: [...t.givePicks, ...a.filter(x => x.kind === 'k').map(x => x.id)] });
    // geringste Überzahlung, bei Gleichstand weniger Teile
    let f = best(mine, build, (a, b, na, nb) => a < b - 0.03 || (Math.abs(a - b) <= 0.03 && na < nb));
    if (!f && euro) {
      // Mit Ablöse auffüllen
      for (let fee = 50000; fee <= s.teams[me].finances.cash; fee = Math.round(fee * 1.25 / 10000) * 10000) {
        const p = { ...t, fee: t.fee + fee }; const score = sc(p);
        if (score) { f = { prop: p, score, n: 0 }; break; }
      }
    }
    if (!f) return null;
    return { prop: f.prop, text: 'So könnte es klappen. Das ist das günstigste Paket, das die KI annimmt.' };
  }
  if (t.give.length || t.givePicks.length) {
    const theirs: Asset[] = teamPlayers(s, otherTeamId).filter(p => !p.youth).map((p): Asset => ({ kind: 'p', id: p.id, v: tradeValue(p, s.season) }))
      .concat(pickAssets(otherTeamId, [])).sort((a, b) => b.v - a.v).slice(0, 16);
    const build = (a: Asset[]): TradeProposal => ({ ...t, get: a.filter(x => x.kind === 'p').map(x => x.id), getPicks: a.filter(x => x.kind === 'k').map(x => x.id) });
    const val = (p: TradeProposal) => p.get.reduce((x, id) => x + tradeValue(s.players[id], s.season), 0) + p.getPicks.reduce((x, id) => { const k = s.picks.find(q => q.id === id)!; return x + pickValue(k.round) * protFactor(s, k); }, 0);
    let f: { prop: TradeProposal; v: number } | null = null;
    for (let i = 0; i < theirs.length; i++) for (let j = i; j < theirs.length; j++) {
      const combo = i === j ? [theirs[i]] : [theirs[i], theirs[j]];
      const prop = build(combo);
      if (!sc(prop)) continue;
      const v = val(prop);
      if (!f || v > f.v) f = { prop, v };
    }
    if (!f && euro) {
      // Reine Ablöse: die KI zahlt (negative Gebühr = wir bekommen Geld) – über Angebote der KI abgebildet, hier nur Hinweis
      return null;
    }
    return f ? { prop: f.prop, text: 'Das Beste, was dieses Team dafür hergeben würde.' } : null;
  }
  return null;
}
