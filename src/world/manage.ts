import { teamName } from './state';
import { prospectsFrom2k } from './ext2k';
import { NBA_PICK_YEARS } from '../data/nba-picks';
import { parseFdc, fromB64 } from '../ros/fdc';
import { makeForecast } from './forecast';
import { scenarioTick } from './scenario';
import { saveRecap } from './recap';
import { autoPick } from './bigboard';
import { maxSalary } from './maxdeal';
import { namingMonth, namingExpiry } from './naming';
import { farmMinShare } from './farm';
import { INTENSITY, trainInjuryChance } from './load';
import { processStaffExpiry } from './staffdeal';
import { foreignLimit, ensureHomegrown } from './foreign';
import { applyProtections } from './protect';
import { applyRfa, offerSheets, rfaCamp } from './rfa';
import { addNationalLeagues } from './domestic';
import { relegationTick } from './relegation';
import { NATIONAL_IDS, NATIONAL } from '../data/national';
import { jobMarket } from './career';
import { checkShortlist } from './shortlist';
import { checkAchievements } from './achievements';
import { facBonus, facilityUpkeep, aiFacilityInvest } from './facilities';
import { merchMonth, cateringMonth, sellJerseys, starPower } from './arena';
import { evaluateBoardGoals, boardDelta } from './board';
import { retirePlayer, updateClubRecords, updateSeasonRecords } from './records';
import { nameIndex, uniqueName } from './names';
import { playSummerTournament, natCoachPay } from './national';
import { jerseyOffer, bigLeapOffers, resolveEvent } from './events';
// Training, Entwicklung, Finanzen, KI-Manager, Saisonwechsel.
import type { LeagueId, Player, RatingKey } from '../engine/types';
import { Rng, clamp } from '../engine/rng';
import { refreshPlayer } from '../engine/ratings';
import { generatePlayer, generateCoach } from '../data/generate';
import { LEAGUE_BASE } from '../data/roster';
import type { GameState } from './state';
import { dayOfDate, teamPlayers, withRosterCache, fmtDate, fmtMoney, leagueTeams } from './state';
import { addMessage, addNews, standings } from './season';
import { salaryFor, startSeason, rosterContext } from './create';
import { tradesClosed, deadlineDay } from './transfers';
import { tradeValue } from './transfers';
import { recordDeal } from './deadline';
import { returnLoans } from './loan';
import { resetTwoWay, twoWayPay } from './twoway';
import { maybeBecomeCoach } from './excoach';
import { logTx } from './txlog';

const PHYS: RatingKey[] = ['speed', 'agility', 'vertical', 'stamina', 'strength'];
const SKILL: RatingKey[] = ['three', 'mid', 'ft', 'shotIQ', 'close', 'dunk', 'post', 'drawFoul', 'handle', 'pass', 'vision', 'speedBall', 'perD', 'intD', 'steal', 'block', 'helpD', 'oreb', 'dreb', 'boxOut'];
const MENTAL: RatingKey[] = ['iq', 'composure', 'clutch', 'leadership'];

export const FOCUS: Record<string, { name: string; keys: RatingKey[] }> = {
  balanced: { name: 'Ausgewogen', keys: [...SKILL, ...PHYS] },
  shooting: { name: 'Wurf', keys: ['three', 'mid', 'ft', 'shotIQ'] },
  finishing: { name: 'Abschluss', keys: ['close', 'dunk', 'post', 'drawFoul'] },
  playmaking: { name: 'Spielaufbau', keys: ['handle', 'pass', 'vision', 'speedBall'] },
  defense: { name: 'Verteidigung', keys: ['perD', 'intD', 'steal', 'block', 'helpD'] },
  rebounding: { name: 'Rebound', keys: ['oreb', 'dreb', 'boxOut'] },
  physical: { name: 'Athletik', keys: ['speed', 'agility', 'strength', 'vertical', 'stamina'] },
  offense: { name: 'Offense', keys: ['three', 'mid', 'close', 'handle', 'pass'] },
  tactics: { name: 'Taktik/IQ', keys: ['iq', 'shotIQ', 'helpD', 'pass'] },
};

/** Erwartete OVR-Veränderung pro Jahr (Development/15). */
export function annualGrowth(p: Player, season: number, coachDev = 50, minutesShare = 0.5, intensity = 2): number {
  let age = season - p.born;
  const t = p.hidden.devType;
  if (t === 'early') age += 2;
  if (t === 'late') age -= 3;
  const curve = age <= 19 ? 5.5 : age <= 20 ? 5 : age === 21 ? 4.2 : age === 22 ? 3.5 : age === 23 ? 2.8 : age === 24 ? 2.1 : age === 25 ? 1.4 : age === 26 ? 0.8 : age === 27 ? 0.3 : age === 28 ? 0 : age === 29 ? -0.6 : age === 30 ? -1.2 : age === 31 ? -1.8 : age === 32 ? -2.5 : age === 33 ? -3.2 : -4.2;
  let g = curve;
  if (g > 0) {
    const gap = p.hidden.potential - p.ovr;
    g = gap <= 0 ? 0 : g * clamp(0.4 + gap / 12, 0.4, 1.6); // am Potenzial angekommen: kein Wachstum mehr
    g *= 0.65 + p.ratings.workEthic / 200 + p.hidden.professionalism / 400;
    g *= 0.85 + coachDev / 330;
    g *= 0.8 + minutesShare * 0.4;
    g *= INTENSITY[intensity]?.growth ?? 1;
    if (t === 'late' && season - p.born < 24) g *= 0.6;
  } else {
    if (t === 'durable') g *= 0.5;
    if (t === 'earlyDecline') g *= 1.6;
    g *= 1.15 - p.ratings.workEthic / 300;
  }
  return g;
}

export function weeklyTraining(s: GameState, rng: Rng) {
  const inSeason = Object.values(s.leagues).some(l => l.phase === 'regular' || l.phase === 'playoffs');
  const devCoaches: Record<string, number> = {};
  for (const c of Object.values(s.coaches)) if (c.teamId && (c.role === 'dev' || c.role === 'head')) devCoaches[c.teamId] = Math.max(devCoaches[c.teamId] ?? 0, c.role === 'dev' ? c.development : c.development * 0.8);
  for (const p of Object.values(s.players)) {
    if (p.injury && p.injury.severity >= 2) continue;
    const isUser = p.teamId === s.userTeamId;
    const tr = isUser ? s.training[p.id] : undefined;
    const intensity = isUser ? (tr?.intensity ?? s.teamTraining.intensity) : 2;
    const focusKey = isUser ? (tr?.focus ?? (s.teamTraining.focus === 'tactics' ? 'tactics' : s.teamTraining.focus)) : 'balanced';
    const st = p.stats.find(x => x.season === s.season && !x.playoffs);
    const minShare0 = st && st.s.gp ? clamp(st.s.min / st.s.gp / 34, 0, 1) : p.youth ? 0.4 : 0.3;
    const minShare = p.twoWay ? Math.max(minShare0, 0.5) : Math.max(minShare0, farmMinShare(p)); // Two-Way/Farmteam: Spielzeit in der G League bzw. ProA
    const annual = annualGrowth(p, s.season, (devCoaches[p.teamId ?? ''] ?? 45) + facBonus(p.teamId ? s.teams[p.teamId] : undefined, 'training') * 4, minShare, intensity);
    const vol = p.hidden.devType === 'volatile' ? 3 : 1;
    // Draft-Prospects entwickeln sich am College langsamer als Profis im Teamtraining
    const delta = (p.draftYear ? 0.5 : 1) * annual / 44 + rng.normal(0, 0.12 * vol);
    // Zufallsschwankung darf niemanden über sein Potenzial heben (sonst wächst die Liga über die Jahre nach oben)
    const atCap = p.ovr >= p.hidden.potential && p.hidden.devType !== 'late';
    const step = atCap && delta > 0 ? 0 : delta;
    const focus = FOCUS[focusKey] ?? FOCUS.balanced;
    const age = s.season - p.born;
    for (const k of [...SKILL, ...PHYS]) {
      let d = step * (focus.keys.includes(k) ? 1.6 : 0.75);
      if (PHYS.includes(k) && age >= 29) d -= 0.03 * (age - 28);
      if (PHYS.includes(k) && age <= 21) d += 0.02;
      p.ratings[k] = Math.round(clamp(p.ratings[k] + d, 15, 99) * 1000) / 1000; // 3 Nachkommastellen halten den Spielstand klein
    }
    for (const k of MENTAL) if (age < 33) p.ratings[k] = Math.round(clamp(p.ratings[k] + 0.04 + (focusKey === 'tactics' ? 0.04 : 0), 15, 99) * 1000) / 1000;
    // Training kostet Fitness, hohe Intensität erhöht Verletzungsrisiko leicht
    if (inSeason && rng.chance(trainInjuryChance(s, p, intensity))) {
      const heavy = intensity >= 4 && rng.chance(0.3);
      p.injury = heavy ? { name: 'Muskelfaserriss (Training)', severity: 2, daysOut: rng.int(14, 28), gamesOut: 0 } : { name: 'Trainingsverletzung (Zerrung)', severity: 1, daysOut: rng.int(3, 10), gamesOut: 0 };
      if (isUser) addMessage(s, { from: 'Medizinische Abteilung', subject: `${p.lastName} im Training verletzt`, body: `${p.firstName} ${p.lastName} hat sich im Training verletzt (${p.injury.name}, etwa ${p.injury.daysOut} Tage). Intensität: ${INTENSITY[intensity]?.name ?? 'Normal'}, Frische vorher ${Math.round(p.fitness)} %.`, kind: 'injury', playerId: p.id });
    }
    const before = p.ovr;
    refreshPlayer(p);
    // Spätzünder dürfen ihr Potenzial in jungen Jahren noch leicht übertreffen (früher unbegrenzt jede Woche +2: NBA-Stars wuchsen auf 97+)
    if (p.ovr > p.hidden.potential && p.hidden.devType === 'late' && age <= 23) p.hidden.potential = p.ovr + 1;
    if (p.ovr > p.hidden.potential) p.hidden.potential = p.ovr;
    void before;
  }
  devDigest(s);
}

/** Alle 4 Wochen ein Entwicklungsbericht statt vieler Einzelmeldungen. */
function devDigest(s: GameState) {
  const mine = teamPlayers(s, s.userTeamId);
  const snap = () => ({ since: s.day, ovr: Object.fromEntries(mine.map(p => [p.id, p.ovr])) });
  if (!s.devDigest) { s.devDigest = snap(); return; }
  if (s.day - s.devDigest.since < 28) return;
  const up = mine.filter(p => s.devDigest!.ovr[p.id] !== undefined && p.ovr > s.devDigest!.ovr[p.id]).sort((a, b) => (b.ovr - s.devDigest!.ovr[b.id]) - (a.ovr - s.devDigest!.ovr[a.id]));
  const down = mine.filter(p => s.devDigest!.ovr[p.id] !== undefined && p.ovr < s.devDigest!.ovr[p.id]);
  if (up.length || down.length) addMessage(s, { from: 'Development-Coach', subject: `Entwicklung der letzten 4 Wochen${up.length ? `: ${up[0].lastName} +${up[0].ovr - s.devDigest.ovr[up[0].id]}` : ''}`,
    body: [...up.map(p => `▲ ${p.firstName} ${p.lastName}: ${s.devDigest!.ovr[p.id]} → ${p.ovr}`), ...down.map(p => `▼ ${p.firstName} ${p.lastName}: ${s.devDigest!.ovr[p.id]} → ${p.ovr}`)].join('\n'), kind: 'staff', playerId: up[0]?.id });
  s.devDigest = snap();
}

export function payroll(s: GameState, teamId: string) {
  return teamPlayers(s, teamId).reduce((x, p) => x + (p.contract?.salary ?? 0), 0) + deadMoney(s, teamId);
}
/** Saison, für die der Cap gerade gilt (in der Offseason schon die nächste). */
export const capSeason = (s: GameState) => s.phase === 'offseason' ? s.season + 1 : s.season;
/** Tote Gehälter, die in dieser Cap-Saison zählen. */
export function deadMoney(s: GameState, teamId: string, season = capSeason(s)) {
  const d = s.teams[teamId]?.dead; if (!d) return 0;
  return d.reduce((x, e) => x + (e.from <= season && season <= e.until ? e.amount : 0), 0);
}
export function staffCost(s: GameState, teamId: string) {
  return Object.values(s.coaches).filter(c => c.teamId === teamId).reduce((x, c) => x + c.salary, 0);
}

/** Monatsabrechnung. Während der Saison monatlich, die Offseason-Monate werden beim Saisonwechsel nachgeholt (12 Monate pro Jahr). */
export const BASE_TICKET: Record<string, number> = { NBA: 95, EL: 45, BBL: 25, ...Object.fromEntries(NATIONAL_IDS.map(id => [id, 25])) };
/** Zuschauer und Ticket-Einnahmen-Faktor (1 = Standardpreis bei normaler Nachfrage). */
export function ticketModel(t: GameState['teams'][string]) {
  const ratio = (t.finances.ticketPrice || BASE_TICKET[t.leagueId]) / BASE_TICKET[t.leagueId];
  const demand = clamp(0.78 + t.fanMood / 400 + (t.market - 3) * 0.04 + facBonus(t, 'arena') * 0.035, 0.5, 1.15); // ausverkauft ab 1
  const attendance = clamp(demand / Math.pow(ratio, 1.4), 0.25, 1);
  const baseAtt = clamp(demand, 0.25, 1);
  return { ratio, attendance, factor: (attendance * ratio) / baseAtt };
}

/** Hallenkapazität (Annahme): NBA 17.500–20.000, EuroLeague 9.000–16.000, BBL 3.500–9.000, nach Marktgröße. */
export function arenaCapacity(t: GameState['teams'][string]): number {
  const [lo, hi] = t.leagueId === 'NBA' ? [17500, 20000] : t.leagueId === 'EL' ? [9000, 16000] : [3500, 9000];
  return Math.round((lo + (hi - lo) * (Math.min(5, Math.max(1, t.market)) - 1) / 4) / 100) * 100;
}

export function monthlyFinances(s: GameState, months = 1) {
  s.finMonths = (s.finMonths ?? 0) + months;
  const starMean: Record<string, number> = {};
  for (const lid of Object.keys(s.leagues)) { const ts = Object.values(s.teams).filter(x => x.leagueId === lid); starMean[lid] = ts.length ? ts.reduce((a, x) => a + starPower(s, x), 0) / ts.length : 1; }
  for (const t of Object.values(s.teams)) {
    const lg = s.leagues[t.leagueId];
    const row = standings(s, t.leagueId).find(r => r.team.id === t.id);
    const pct = row && row.w + row.l ? row.pct : 0.5;
    // Einnahmen ≈ Budget + Betriebskosten bei durchschnittlicher Stimmung, aufgeteilt in Tickets, TV und Sponsoring
    const mood = 0.85 + t.fanMood / 400 + (pct - 0.5) * 0.3;
    const base = months * ((t.finances.budget - (t.finances.budgetRaise ?? 0)) * 1.13 / 12); // vom Vorstand bewilligtes Zusatzbudget bringt keine Mehreinnahmen
    const tk = ticketModel(t);
    // Tickets 30 %, Catering 5 % (nach Zuschauern), TV 40 %, Sponsoren 17 %, Fanartikel 8 % (nach Stars und Preis)
    const tickets = base * 0.30 * mood * tk.factor, tv = base * 0.4, sponsor = base * 0.17 * mood + namingMonth(t, months);
    const mc = merchMonth(s, t, base, mood, starMean[t.leagueId]), ct = cateringMonth(t, base, (tk.factor / tk.ratio) * mood);
    mc.revenue *= 1 + facBonus(t, 'fanzone') * 0.06; // Fanzone
    const revenue = tickets + tv + sponsor + mc.revenue + ct.revenue;
    const sal = months * (payroll(s, t.id) + twoWayPay(s, t.id)) / 12, stf = months * staffCost(s, t.id) / 12, ops = months * (t.finances.budget * 0.01 + facilityUpkeep(t));
    const expenses = sal + stf + ops;
    const b = (t.finances.breakdown ??= { tickets: 0, tv: 0, sponsor: 0, salaries: 0, staff: 0, ops: 0, attendance: 0 });
    b.tickets += tickets; b.tv += tv; b.sponsor += sponsor; b.merch = (b.merch ?? 0) + mc.revenue; b.catering = (b.catering ?? 0) + ct.revenue; sellJerseys(s, t, mc.revenue); b.salaries += sal; b.staff += stf; b.ops += ops; b.attendance = tk.attendance;
    t.fanMood = clamp(t.fanMood - (tk.ratio - 1) * 3 * months - ((t.finances.merch ?? 1) - 1) * 0.8 * months - ((t.finances.catering ?? 1) - 1) * 1.2 * months, 5, 100); // teure Tickets/Fanartikel/Catering kosten Sympathie
    t.finances.revenue += revenue; t.finances.expenses += expenses;
    t.finances.cash += revenue - expenses;
    if (t.id === s.userTeamId) for (const p of teamPlayers(s, t.id)) p.morale = clamp(p.morale + facBonus(t, 'housing') * 0.5 * months, 0, 100); // Spielerunterkunft
    t.fanMood = clamp(t.fanMood + (pct - 0.5) * 10 + facBonus(t, 'arena') * 0.6 * months + facBonus(t, 'fanzone') * 0.3 * months + (t.id !== s.userTeamId ? (55 - t.fanMood) * 0.03 * months : 0), 5, 100); // KI-Fans pendeln langsam zur Mitte
    if (months === 1 && t.id === s.userTeamId && row && row.w + row.l >= 5) {
      const e = s.board.expectation;
      const target = e === 'Meistertitel' ? 0.7 : e === 'Halbfinale erreichen' ? 0.62 : e === 'Playoffs erreichen' ? 0.53 : e === 'Um die Playoffs kämpfen' ? 0.45 : 0.35;
      const before = s.board.confidence;
      s.board.confidence = Math.round(clamp(s.board.confidence + boardDelta(s, (pct - target) * 25 + (t.finances.cash < 0 ? -3 : 0)), 0, 100));
      if (s.board.confidence < 30 && before >= 30) addMessage(s, { from: 'Vorstand', subject: 'Der Vorstand ist besorgt', body: `Die Bilanz (${row.w}–${row.l}) liegt unter der Erwartung („${e}“). Wir erwarten eine Reaktion.`, kind: 'board' });
      if (s.board.confidence >= 80 && before < 80) addMessage(s, { from: 'Vorstand', subject: 'Der Vorstand ist begeistert', body: `Großartige Arbeit! Die Bilanz (${row.w}–${row.l}) übertrifft die Erwartungen.`, kind: 'board' });
    }
    void lg;
  }
}

/** Marktwert-Score eines Spielers (für KI, Trades, Verträge). */
export function playerValue(p: Player, season: number): number {
  const age = season - p.born;
  const potW = age <= 21 ? 0.55 : age <= 24 ? 0.35 : age <= 27 ? 0.15 : 0;
  let v = p.ovr * (1 - potW) + p.hidden.potential * potW;
  if (age >= 31) v -= (age - 30) * 1.2;
  if (p.injury && p.injury.daysOut > 60) v -= 6;
  return v;
}

/** Gehaltsforderung eines Spielers für eine Liga. */
export function askingSalary(s: GameState, p: Player, league: LeagueId): number {
  const lg = s.leagues[league];
  const age = s.season - p.born;
  const v = playerValue(p, s.season) + (age <= 23 ? -2 : 0);
  const base = salaryFor(Math.round(v), league, lg);
  const amb = 0.9 + p.hidden.ambition / 500;
  const ask = Math.max(lg.minSalary, Math.round(base * amb / 10000) * 10000);
  return league === 'NBA' ? Math.min(ask, maxSalary(s, p, p.teamId === s.userTeamId).amount) : ask; // NBA: Maximalgehalt nach Dienstjahren
}

export function rosterLimits(league: LeagueId) { return league === 'NBA' ? { min: 13, max: 15 } : { min: 11, max: 14 }; }

/** KI-Teams über dem Kaderlimit (z. B. nach Draft oder 2-für-1-Trades) entlassen ihre schwächsten Spieler; Rookie-Verträge zuletzt. */
export function trimAIRosters(s: GameState) {
  for (const t of Object.values(s.teams)) {
    if (t.id === s.userTeamId) continue;
    const lim = rosterLimits(t.leagueId);
    const ps = teamPlayers(s, t.id).filter(p => !p.youth && !p.twoWay && !p.loan);
    if (ps.length <= lim.max) continue;
    const order = ps.sort((a, b) => Number(!!a.contract?.rookie) - Number(!!b.contract?.rookie) || playerValue(a, s.season) - playerValue(b, s.season));
    for (const p of order.slice(0, ps.length - lim.max)) { p.teamId = null; p.contract = null; }
  }
}

/** KI-Teams halten ihren Kader voll und tauschen gelegentlich untereinander. */
export function dailyAI(s: GameState, rng: Rng) {
  if (s.day % 7 === 3 && rng.chance(0.35)) aiTrade(s, rng);
  if (s.day % 7 === 4 && rng.chance(0.3)) aiTrade(s, rng, s.teams[s.userTeamId].leagueId);
  // Deadline-Endspurt: in der Woche vor der Deadline täglich zusätzliche KI-Trades möglich
  else if (Object.keys(s.leagues).some(l => { const dl = deadlineDay(s, l); return s.day >= dl - 7 && s.day <= dl; }) && rng.chance(0.2)) aiTrade(s, rng);
  if (s.day % 7 === 5) withRosterCache(s, () => aiTransferList(s, rng));
  if (s.day % 3 !== 0) return;
  trimAIRosters(s);
  const need = withRosterCache(s, () => Object.values(s.teams).filter(t => {
    if (t.id === s.userTeamId) return false;
    const ps = teamPlayers(s, t.id).filter(p => !p.youth);
    const healthy = ps.filter(p => !p.injury || p.injury.daysOut <= 0).length;
    const lim = rosterLimits(t.leagueId);
    // NBA-Teams tragen real fast immer 14–15 Spieler (13 nur kurzzeitig erlaubt)
    const target = t.leagueId === 'NBA' ? 14 : lim.min;
    return ps.length < target || (healthy < 10 && ps.length < lim.max);
  }));
  for (const t of need) signBestFA(s, t.id, rng);
}

/** KI-Teams setzen unzufriedene oder überflüssige Spieler auf den Trade-Block (max. einer pro Team). */
function aiTransferList(s: GameState, rng: Rng) {
  for (const t of Object.values(s.teams)) {
    if (t.id === s.userTeamId) continue;
    const ps = teamPlayers(s, t.id).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr);
    if (ps.some(p => p.transferListed)) { for (const p of ps) if (p.transferListed && p.morale > 55 && rng.chance(0.1)) p.transferListed = false; continue; }
    if (ps.length <= rosterLimits(t.leagueId).min + 1 || !rng.chance(0.12)) continue;
    const cand = ps.slice(3).filter(p => !p.loan).filter(p => p.morale < 40 || (s.season - p.born >= 30 && ps.indexOf(p) >= 9) || (p.contract && p.contract.salary > askingSalary(s, p, t.leagueId) * 1.5));
    if (cand.length) rng.pick(cand).transferListed = true;
  }
}

export function freeAgents(s: GameState): Player[] {
  return Object.values(s.players).filter(p => !p.teamId && !p.draftYear && !p.retired && !p.fpool);
}

/** Europäische Klubs denken kurzfristiger: Sie verpflichten nach aktueller Stärke, erfahrene Spieler sind gefragt (Ø-Alter EuroLeague ~27). */
function winNow(p: Player, season: number): number {
  const age = season - p.born;
  return p.ovr * 0.85 + playerValue(p, season) * 0.15 - (age >= 33 ? (age - 32) * 1.5 : 0);
}

function signBestFA(s: GameState, teamId: string, rng: Rng): Player | null {
  const t = s.teams[teamId];
  const lg = s.leagues[t.leagueId];
  // KI hält sich ans Budget (mit Puffer; bei Schulden strenger). Ohne Spielraum nur Spieler zum Minimum.
  const room = t.finances.budget * (t.finances.cash < 0 ? 0.9 : 0.97) - payroll(s, teamId);
  const cap = room >= lg.minSalary * 1.2 ? room : lg.minSalary * 1.1;
  const cands = freeAgents(s).filter(p => !p.rfa && !p.waiver).map(p => ({ p, ask: askingSalary(s, p, t.leagueId), v: (t.leagueId === 'NBA' ? playerValue(p, s.season) : winNow(p, s.season)) + rng.range(-2, 2) }))
    .filter(c => c.ask <= cap).sort((a, b) => b.v - a.v);
  // Ausländerregel: zu wenige Einheimische? Dann bevorzugt einen Einheimischen (auch mit leichtem Qualitätsabschlag)
  const fr = foreignLimit(t.leagueId);
  if (fr && teamPlayers(s, teamId).filter(p => !p.youth && p.nat === fr.nat).length < fr.size - fr.max + 1) {
    const home = cands.find(c => c.p.nat === fr.nat && c.v >= (cands[0]?.v ?? 0) - 6);
    if (home) cands.unshift(home);
  }
  let c = cands[0];
  // NBA: auch über dem Budget darf immer zum Minimum aufgefüllt werden (Veteranen-Minimum); übrig gebliebene Free Agents nehmen das an
  if (!c && t.leagueId === 'NBA') {
    const vet = freeAgents(s).filter(p => !p.rfa && !p.waiver && askingSalary(s, p, 'NBA') <= lg.minSalary * 2.5).sort((a, b) => playerValue(b, s.season) - playerValue(a, s.season))[0];
    if (vet) c = { p: vet, ask: lg.minSalary, v: 0 };
  }
  if (!c) return null;
  c.p.teamId = teamId;
  c.p.contract = { salary: c.ask, expires: s.season + rng.int(0, 2) };
  c.p.jersey = freeJersey(s, teamId, rng);
  c.p.morale = 70;
  return c.p;
}

export function freeJersey(s: GameState, teamId: string, rng: Rng) {
  const used = new Set([...teamPlayers(s, teamId).map(p => p.jersey), ...(s.teams[teamId].retiredJerseys ?? []).map(j => j.no)]);
  let n = rng.int(0, 55); let guard = 0;
  while (used.has(n) && guard++ < 100) n = rng.int(0, 99);
  return n;
}

// ---------------- Saisonwechsel ----------------

/** NBA-Luxussteuer (vereinfacht, gestaffelt in 5-Mio.-Schritten ab der Tax-Linie = Cap × 1,215). */
export const taxLine = (s: GameState) => s.leagues.NBA.salaryCap * 1.215;
/** Aprons (vereinfacht nach dem CBA 2023): First Apron = Cap × 1,267, Second Apron = Cap × 1,344. */
export const apron1 = (s: GameState) => s.leagues.NBA.salaryCap * 1.267;
export const apron2 = (s: GameState) => s.leagues.NBA.salaryCap * 1.344;
/** Salary Floor: 90 % des Caps, Fehlbetrag wird zum Saisonende an die Spieler ausgezahlt. */
export const salaryFloor = (s: GameState) => s.leagues.NBA.salaryCap * 0.9;
export function luxuryTax(s: GameState, teamId: string, pay = payroll(s, teamId)): number {
  if (s.teams[teamId].leagueId !== 'NBA') return 0;
  let over = pay - taxLine(s), tax = 0;
  const rates = [1.5, 1.75, 2.5, 3.25];
  for (let i = 0; over > 0; i++) { const part = Math.min(over, 5e6); tax += part * (rates[i] ?? 3.25 + 0.5 * (i - 3)); over -= part; }
  return Math.round(tax);
}

export function enterOffseason(s: GameState) {
  returnLoans(s);
  resetTwoWay(s);
  for (const t of Object.values(s.teams)) if (t.dead) { t.dead = t.dead.filter(d => d.until > s.season); if (!t.dead.length) delete t.dead; }
  const rng = new Rng(s.rng);
  s.phase = 'offseason';
  // Luxussteuer wird zum Saisonende fällig
  for (const t of Object.values(s.teams)) {
    const tax = luxuryTax(s, t.id);
    if (!tax) continue;
    t.finances.cash -= tax; t.finances.expenses += tax;
    if (t.finances.breakdown) t.finances.breakdown.tax = tax;
    if (t.id === s.userTeamId) addMessage(s, { from: 'NBA', subject: 'Luxussteuer fällig', body: `Deine Gehälter liegen über der Tax-Linie. Fällig sind ${fmtMoney(tax, '$')} Luxussteuer.`, kind: 'board' });
  }
  // Salary Floor (90 % des Caps): wer darunter bleibt, zahlt die Differenz an seine Spieler aus
  for (const t of Object.values(s.teams)) {
    if (t.leagueId !== 'NBA') continue;
    const short = Math.round(salaryFloor(s) - payroll(s, t.id));
    if (short <= 0) continue;
    t.finances.cash -= short; t.finances.expenses += short;
    if (t.id === s.userTeamId) addMessage(s, { from: 'NBA', subject: 'Salary Floor verfehlt', body: `Deine Gehälter lagen unter der Mindestgrenze von ${fmtMoney(salaryFloor(s), '$')} (90 % des Salary Caps). Die Differenz von ${fmtMoney(short, '$')} wird an deine Spieler ausgezahlt.`, kind: 'board' });
  }
  s.offseasonStep = 'draft';
  // Saison-Rekorde (beste Schnitte, beste Bilanz) je Liga
  for (const n of updateSeasonRecords(s, lg => standings(s, lg as LeagueId))) addMessage(s, { from: 'Statistik', subject: 'Neuer Saison-Rekord', body: n, kind: 'info' });
  for (const n of updateClubRecords(s, lg => standings(s, lg as LeagueId))) addMessage(s, { from: 'Statistik', subject: 'Neuer Vereinsrekord', body: n, kind: 'info' });
  // Saisonbilanz des Nutzers
  const user = s.teams[s.userTeamId];
  const row = standings(s, user.leagueId, user.conf).find(r => r.team.id === user.id);
  const lg = s.leagues[user.leagueId];
  const champ = lg.playoffs?.champion === user.id;
  const series = lg.playoffs?.series.filter(x => x.a === user.id || x.b === user.id) ?? [];
  const lastSeries = series[series.length - 1];
  const result = champ ? 'Meister' : lastSeries ? (lastSeries.round === 0 ? 'Play-In' : `Aus in: ${lastSeries.label}`) : 'Keine Playoffs';
  s.history.push({ season: s.season, league: user.leagueId, wins: row?.w ?? 0, losses: row?.l ?? 0, result });
  scenarioTick(s);
  relegationTick(s);
  { const f = s.forecast; if (f && f.season === s.season && f.league === user.leagueId) { const tip = f.order.indexOf(user.id) + 1; const all = standings(s, user.leagueId).map(r => r.team.id); const real = all.indexOf(user.id) + 1;
    if (tip && real) addMessage(s, { from: 'Presse', subject: `Prognose: Platz ${tip}, geworden: Platz ${real}`, body: real < tip ? `Die Experten hatten euch auf Platz ${tip} gesehen. ${tip - real >= 5 ? 'Eine der Überraschungen der Saison!' : 'Besser als erwartet.'}` : real > tip ? `Die Experten hatten euch auf Platz ${tip} gesehen. ${real - tip >= 5 ? 'Eine der Enttäuschungen der Saison.' : 'Etwas schlechter als erwartet.'}` : 'Genau wie von den Experten vorhergesagt.', kind: 'info' }); } }
  checkAchievements(s);
  // Vorstand bewertet die Saison am Saisonziel
  const maxRound = Math.max(0, ...(lg.playoffs?.series.map(x => x.round) ?? [0]));
  const reached = champ ? 4 : !lastSeries ? 0 : lastSeries.round === 0 ? 1 : lastSeries.round >= maxRound - 1 ? 3 : 2;
  const goal = ({ 'Meistertitel': 4, 'Halbfinale erreichen': 3, 'Playoffs erreichen': 2, 'Um die Playoffs kämpfen': 1 } as Record<string, number>)[s.board.expectation] ?? 0;
  const diff = reached - goal;
  const before = s.board.confidence;
  s.board.confidence = Math.round(clamp(before + boardDelta(s, diff >= 0 ? 8 + diff * 6 : diff * 12), 0, 100));
  const extra = evaluateBoardGoals(s);
  addMessage(s, { from: 'Vorstand', subject: diff >= 0 ? 'Saisonziel erreicht' : 'Saisonziel verfehlt', kind: 'board',
    body: `Ziel war „${s.board.expectation}“, erreicht: ${result}. ${diff > 0 ? 'Mehr, als wir erwartet haben – hervorragend!' : diff === 0 ? 'Genau wie geplant. Gute Arbeit.' : diff === -1 ? 'Knapp daneben. Wir erwarten nächste Saison einen Schritt nach vorn.' : 'Das war deutlich zu wenig.'} Vertrauen: ${before}% → ${s.board.confidence}%.${extra}` });
  // Draftklasse erzeugen (NBA) und Lotterie ziehen
  generateDraftClass(s, rng);
  runLottery(s, rng);
  // Sponsor-Erfolgsprämie
  const sd = s.sponsorDeal;
  if (sd && sd.taken && sd.season === s.season) {
    const madePO = !!lg.playoffs?.series.some(x => x.round > 0 && (x.a === user.id || x.b === user.id));
    if (madePO) { user.finances.cash += sd.bonus; user.finances.revenue += sd.bonus; }
    addMessage(s, { from: 'Marketing', subject: madePO ? 'Sponsor zahlt die Erfolgsprämie' : 'Keine Sponsor-Prämie', body: madePO ? `Playoffs erreicht: ${fmtMoney(sd.bonus, lg.currency)} sind eingegangen.` : 'Die Playoffs wurden verpasst, die Erfolgsprämie entfällt.', kind: 'board' });
  }
  s.sponsorDeal = undefined;
  // Playoff-Prämien aus Spielerverträgen
  {
    const madePO = !!lg.playoffs?.series.some(x => x.round > 0 && (x.a === user.id || x.b === user.id));
    const bon = teamPlayers(s, user.id).filter(p => p.contract?.poBonus);
    const sum = bon.reduce((a, p) => a + p.contract!.poBonus!, 0);
    if (sum > 0) {
      if (madePO) { user.finances.cash -= sum; user.finances.expenses += sum; for (const p of bon) p.morale = clamp(p.morale + 4, 0, 100); }
      addMessage(s, { from: 'Finanzen', subject: madePO ? 'Playoff-Prämien ausgezahlt' : 'Keine Playoff-Prämien fällig', kind: 'info', body: madePO ? `${bon.length} Spieler bekommen ihre Prämie für die Playoffs: zusammen ${fmtMoney(sum, lg.currency)}.` : `Die Playoffs wurden verpasst. ${fmtMoney(sum, lg.currency)} an Prämien bleiben in der Kasse.` });
    }
  }
  saveRecap(s);
  jobMarket(s, rng);
  bigLeapOffers(s, rng);
  teamOptionDecisions(s);
  contractOptions(s);
  addMessage(s, { from: 'Liga', subject: 'Die Offseason beginnt', body: `Die Saison ${s.season - 1}/${String(s.season).slice(2)} ist vorbei (${result}). Als Nächstes: Draft, Vertragsverlängerungen und Free Agency. Unter „Offseason“ siehst du die Schritte.`, kind: 'info', action: { label: 'Zur Offseason', route: '#/offseason' } });
  s.rng = rng.state;
}

export function generateDraftClass(s: GameState, rng: Rng) {
  const year = s.season;
  if (Object.values(s.players).some(p => p.draftYear === year)) return;
  const fdc = s.ext2k?.fdc?.[year];
  if (fdc && s.ext2k) { // echte Draft-Klasse aus der Datei des Nutzers
    for (const p of prospectsFrom2k(parseFdc(fromB64(fdc)), year, s.ext2k.map, s.ext2k.cal, rng)) {
      p.draftYear = year;
      p.history.push({ season: year, ovr: p.ovr, pot: p.hidden.potential, teamId: null });
      s.players[p.id] = p;
    }
    return;
  }
  const idx = nameIndex(s);
  for (let i = 0; i < 70; i++) {
    const tier = i < 5 ? 10 : i < 14 ? 6 : i < 30 ? 3 : 0;
    const age = rng.weighted([19, 20, 21, 22], [40, 25, 20, 15]);
    const p = generatePlayer({ ovr: Math.round(47 + tier + rng.normal(0, 3) + (age - 19) * 1.5), age, league: rng.chance(0.25) ? 'EL' : 'NBA', season: year }, rng);
    // Ausnahmetalente: die Spitze eines Jahrgangs kann zum Superstar reifen (sonst sterben die 90er nach einigen Saisons aus; Luis: 6–10 Spieler mit 90+)
    const gem = i < 6 && rng.chance(0.55) ? rng.range(4, 10) : 0;
    const raw = p.ovr + rng.range(6, 22) + tier * 1.1 + gem - (age - 19) * 2;
    p.hidden.potential = Math.round(clamp(raw, p.ovr + 2, 97));
    p.draftYear = year;
    p.history.push({ season: year, ovr: p.ovr, pot: p.hidden.potential, teamId: null });
    uniqueName(p, idx, rng);
    s.players[p.id] = p;
  }
}

/** NBA-Draft-Lotterie (Regeln seit 2019): die 14 schlechtesten Teams, vier Picks werden gezogen. */
const LOTTO_ODDS = [140, 140, 140, 125, 105, 90, 75, 60, 45, 30, 20, 15, 10, 5];
export function runLottery(s: GameState, rng: Rng) {
  const worst = standings(s, 'NBA').slice().reverse().slice(0, 14).map(r => r.team.id);
  const pool = worst.map((id, i) => ({ id, w: LOTTO_ODDS[i] }));
  const top: string[] = [];
  for (let k = 0; k < 4; k++) { const pick = rng.weighted(pool, pool.map(x => x.w)); top.push(pick.id); pool.splice(pool.indexOf(pick), 1); }
  const order = [...top, ...worst.filter(id => !top.includes(id))];
  s.lottery = { season: s.season, order, pre: worst };
  applyProtections(s, order);
  const u = order.indexOf(s.userTeamId);
  if (u >= 0) {
    const before = worst.indexOf(s.userTeamId);
    addMessage(s, { from: 'NBA', subject: `Draft-Lotterie: Pick #${u + 1} für dich`, body: `Die Lotterie ist gezogen. Dein Team wählt an Position ${u + 1}${u < before ? ` und springt von ${before + 1} nach oben – Glück gehabt!` : u > before ? ` und rutscht von ${before + 1} ab.` : '.'}`, kind: 'info', action: { label: 'Zur Offseason', route: '#/offseason' } });
  }
}

export function draftOrder(s: GameState): { pick: number; round: 1 | 2; owner: string; original: string; id: string }[] {
  const base = standings(s, 'NBA').slice().reverse();
  const out: { pick: number; round: 1 | 2; owner: string; original: string; id: string }[] = [];
  const lot = s.lottery?.season === s.season ? s.lottery.order : null;
  for (const round of [1, 2] as const) {
    const st = round === 1 && lot ? [...lot.map(id => base.find(r => r.team.id === id)!), ...base.filter(r => !lot.includes(r.team.id))] : base;
    st.forEach((r, i) => {
    const pk = s.picks.find(p => p.season === s.season && p.round === round && p.originalTeam === r.team.id);
    if (pk) out.push({ pick: (round - 1) * 30 + i + 1, round, owner: pk.owner, original: r.team.id, id: pk.id });
    });
  }
  return out;
}

export function draftProspects(s: GameState) {
  return Object.values(s.players).filter(p => p.draftYear === s.season && !p.teamId);
}

/** Führt den Draft durch. userChoice: Spieler-ID für den nächsten eigenen Pick (sonst Auto). */
export function runDraft(s: GameState, userPicks: Record<number, string> = {}) {
  const rng = new Rng(s.rng);
  const order = draftOrder(s);
  const log: NonNullable<GameState['draftLog']>['picks'] = [];
  for (const o of order) {
    const pool = draftProspects(s);
    if (!pool.length) break;
    let p = userPicks[o.pick] ? s.players[userPicks[o.pick]] : undefined;
    if ((!p || p.teamId) && o.owner === s.userTeamId) p = autoPick(s);
    if (!p || p.teamId) p = pool.map(x => ({ x, v: playerValue(x, s.season) + rng.range(-3, 3) })).sort((a, b) => b.v - a.v)[0].x;
    p.teamId = o.owner; p.draftYear = undefined;
    const lg = s.leagues.NBA;
    const scale = o.round === 1 ? clamp(10_500_000 * Math.pow(0.93, o.pick - 1), 2_200_000, 12_000_000) : lg.minSalary;
    p.contract = { salary: Math.round(scale / 10000) * 10000, expires: s.season + (o.round === 1 ? 4 : 2), rookie: true, option: o.round === 1 ? 'team' : undefined };
    p.jersey = freeJersey(s, o.owner, rng);
    p.mood = `Gedraftet an Position ${o.pick}`;
    log.push({ pick: o.pick, round: o.round, team: o.owner, ...(o.original !== o.owner ? { from: o.original } : {}), pid: p.id, name: `${p.firstName} ${p.lastName}`, pos: p.pos, age: s.season - p.born, ovr: p.ovr });
    if (o.owner === s.userTeamId) logTx(s, '🎓', `Draft Pick #${o.pick}: ${p.firstName} ${p.lastName} (${p.pos}, ${s.season - p.born} J.)`, p.id);
    if (o.owner === s.userTeamId) addMessage(s, { from: 'Draft', subject: `Pick ${o.pick}: ${p.firstName} ${p.lastName}`, body: `Ihr habt ${p.firstName} ${p.lastName} (${p.pos}, ${s.season - p.born} J., OVR ${p.ovr}) gedraftet.`, kind: 'transfer', playerId: p.id });
  }
  // nicht gedraftete Spieler werden Free Agents
  for (const p of draftProspects(s)) { p.draftYear = undefined; }
  s.picks = s.picks.filter(pk => pk.season !== s.season);
  s.draftLog = { season: s.season, picks: log };
  s.offseasonStep = 'resign';
  s.rng = rng.state;
}

/** Abgelaufene Verträge: KI verlängert teils, Rest wird Free Agent. Nutzer-Spieler mit abgelaufenem Vertrag gehen, wenn nicht verlängert. */
export function processExpiring(s: GameState) {
  const rng = new Rng(s.rng);
  // offene Teamoptionen des Nutzers: ohne Entscheidung wird die Option gezogen
  for (const m of s.inbox) if (m.event?.kind === 'teamOption' && !m.event.done) resolveEvent(s, m, 0);
  applyRfa(s);
  processStaffExpiry(s);
  // Gehälter, die nächste Saison schon fest stehen (für die Budgetgrenze der KI beim Verlängern)
  const nextPay: Record<string, number> = {};
  for (const p of Object.values(s.players)) if (p.teamId && p.contract && p.contract.expires > s.season) nextPay[p.teamId] = (nextPay[p.teamId] ?? 0) + p.contract.salary;
  for (const p of Object.values(s.players)) {
    if (!p.teamId || !p.contract) continue;
    if (p.contract.expires > s.season) continue;
    const t = s.teams[p.teamId];
    if (t.id === s.userTeamId) {
      addMessage(s, { from: 'Verträge', subject: `${p.firstName} ${p.lastName} verlässt das Team`, body: `Der Vertrag ist ausgelaufen, ${p.lastName} ist jetzt Free Agent.`, kind: 'contract', playerId: p.id });
      logTx(s, '👋', `${p.firstName} ${p.lastName}: Vertrag ausgelaufen, Free Agent`, p.id);
      p.teamId = null; p.contract = null; p.twoWay = undefined; continue;
    }
    const age = s.season - p.born;
    const ask = askingSalary(s, p, t.leagueId);
    const limit = t.leagueId === 'NBA' ? s.leagues.NBA.salaryCap * 1.25 : t.finances.budget * (t.finances.cash < 0 ? 0.85 : 0.95);
    const keep = p.youth || (playerValue(p, s.season) >= LEAGUE_BASE[t.leagueId] && age < 34 && (nextPay[t.id] ?? 0) + ask <= limit && rng.chance(0.6));
    if (keep) { const exp = s.season + rng.int(1, 4); p.contract = { salary: p.youth ? p.contract.salary : ask, expires: exp, option: aiOption(t.leagueId, p, exp - s.season, rng), noTrade: (t.id !== s.userTeamId && s.season - p.born >= 30 && p.ovr >= 70 && rng.chance(0.35)) || undefined }; nextPay[t.id] = (nextPay[t.id] ?? 0) + p.contract.salary; }
    else { p.teamId = null; p.contract = null; }
  }
  s.offseasonStep = 'freeagency';
  s.rng = rng.state;
  offerSheets(s);
  checkShortlist(s);
}

/** KI-Verträge in der NBA: Stars bekommen öfter eine Spieleroption, Rollenspieler gelegentlich eine Teamoption. */
function aiOption(lg: LeagueId, p: Player, years: number, rng: Rng): 'player' | 'team' | undefined {
  if (lg !== 'NBA' || years < 2) return undefined;
  if (p.ovr >= 74 && rng.chance(0.3)) return 'player';
  if (p.ovr < 70 && rng.chance(0.12)) return 'team';
  return undefined;
}

/** Optionen auf das letzte Vertragsjahr: Spieler steigen aus, wenn der Markt mehr zahlt; KI-Teams ziehen Teamoptionen, wenn der Spieler sein Geld wert ist. */
export function contractOptions(s: GameState) {
  for (const p of Object.values(s.players)) {
    const c = p.contract;
    if (!p.teamId || !c?.option || c.expires !== s.season + 1) continue;
    const t = s.teams[p.teamId], user = t.id === s.userTeamId;
    const market = askingSalary(s, p, t.leagueId), age = s.season + 1 - p.born;
    const name = `${p.firstName} ${p.lastName}`, cur = s.leagues[t.leagueId].currency;
    if (c.option === 'player') {
      if (market > c.salary * 1.15 && age < 33) {
        c.expires = s.season; c.option = undefined;
        if (user) addMessage(s, { from: 'Verträge', subject: `${name} zieht seine Spieleroption nicht`, body: `${p.lastName} steigt aus dem letzten Vertragsjahr aus. Auf dem Markt kann er mehr verdienen (ca. ${fmtMoney(market, cur)} statt ${fmtMoney(c.salary, cur)}). Er wird Free Agent.`, kind: 'contract', playerId: p.id });
      } else {
        c.option = undefined;
        if (user) addMessage(s, { from: 'Verträge', subject: `${name} zieht seine Spieleroption`, body: `${p.lastName} bleibt ein weiteres Jahr zu ${fmtMoney(c.salary, cur)}.`, kind: 'contract', playerId: p.id });
      }
    } else if (!user) {
      if (p.youth || market >= c.salary * 0.9) c.option = undefined; else { c.expires = s.season; c.option = undefined; }
    }
  }
}

/** Offseason-Beginn: für jede Teamoption des Nutzers eine Entscheidung im Posteingang. */
export function teamOptionDecisions(s: GameState) {
  for (const p of teamPlayers(s, s.userTeamId)) {
    const c = p.contract;
    if (!c || c.option !== 'team' || c.expires !== s.season + 1) continue;
    const t = s.teams[s.userTeamId], cur = s.leagues[t.leagueId].currency;
    const market = askingSalary(s, p, t.leagueId);
    addMessage(s, { from: 'Verträge', subject: `Teamoption: ${p.firstName} ${p.lastName}`, body: `Für die nächste Saison hast du eine Teamoption auf ${p.lastName} (${fmtMoney(c.salary, cur)}). Sein Marktwert liegt bei etwa ${fmtMoney(market, cur)}. Entscheide vor der Free Agency, sonst wird die Option gezogen.`, kind: 'contract', playerId: p.id, event: { kind: 'teamOption', done: false, choices: [
      { label: 'Option ziehen', hint: `er bleibt ein Jahr zu ${fmtMoney(c.salary, cur)}`, effect: 'optYes' },
      { label: 'Option nicht ziehen', hint: 'er wird Free Agent', effect: 'optNo' },
    ] } });
  }
}

/** Sommertraining: bis zu 3 eigene Spieler arbeiten gezielt an einem Bereich (Fleiß, Alter und Development-Coach zählen). */
export function applySummerTraining(s: GameState, rng: Rng) {
  const dev = Object.values(s.coaches).filter(c => c.teamId === s.userTeamId && (c.role === 'dev' || c.role === 'head')).reduce((m, c) => Math.max(m, c.role === 'dev' ? c.development : c.development * 0.8), 45);
  const lines: string[] = [];
  for (const p of teamPlayers(s, s.userTeamId).filter(x => x.summerFocus).slice(0, 3)) {
    const f = FOCUS[p.summerFocus!]; p.summerFocus = undefined;
    if (!f) continue;
    const age = s.season - p.born, before = p.ovr;
    const k = (0.6 + p.ratings.workEthic / 150) * (0.8 + dev / 250) * (age > 30 ? 0.5 : age <= 23 ? 1.2 : 1);
    for (const key of f.keys) p.ratings[key] = Math.round(clamp(p.ratings[key] + rng.range(1, 2.5) * k, 15, 99) * 1000) / 1000;
    refreshPlayer(p);
    lines.push(`${p.firstName} ${p.lastName} (${f.name}): OVR ${before} → ${p.ovr}`);
  }
  if (lines.length) addMessage(s, { from: 'Development-Coach', subject: 'Bilanz des Sommertrainings', body: lines.join('\n'), kind: 'staff' });
}

/** KI-Free-Agency, Rücktritte, Jugend, neuer Spielplan. */
export function startNewSeason(s: GameState) {
  rfaCamp(s);
  namingExpiry(s);
  s.vacancies = undefined;
  const rng = new Rng(s.rng);
  // Offseason-Monate abrechnen, damit jedes Jahr 12 Monate Einnahmen und Ausgaben hat
  monthlyFinances(s, Math.max(0, 12 - (s.finMonths ?? 0)));
  s.finMonths = 0;
  // offene Ausstiegsklausel-Anfragen: ohne Entscheidung greift die Klausel
  for (const m of s.inbox) if (m.event?.kind === 'bigLeap' && !m.event.done) resolveEvent(s, m, 0);
  // Abwanderung nach oben: Spieler, die für ihre Liga zu gut sind, nutzen ihre Ausstiegsklausel (nur KI-Teams)
  const UP: Partial<Record<LeagueId, LeagueId>> = { BBL: 'EL', EL: 'NBA', ...Object.fromEntries(NATIONAL_IDS.map(id => [id, 'EL'])) };
  for (const p of Object.values(s.players)) {
    if (!p.teamId || p.youth || p.teamId === s.userTeamId) continue;
    const lgId = s.teams[p.teamId].leagueId, up = UP[lgId];
    if (!up || s.season - p.born > 31) continue;
    if (p.ovr >= LEAGUE_BASE[up] + 1 && rng.chance(0.6)) {
      const from = s.teams[p.teamId];
      addNews(s, { league: lgId, icon: '✈️', text: `${p.firstName} ${p.lastName} (OVR ${p.ovr}) verlässt ${teamName(from)} Richtung ${s.leagues[up].name}.`, playerId: p.id, teamId: from.id });
      if (lgId === s.teams[s.userTeamId].leagueId) addMessage(s, { from: 'Liga-News', subject: `${p.firstName} ${p.lastName} verlässt ${teamName(from)}`, body: `${p.lastName} (OVR ${p.ovr}) zieht per Ausstiegsklausel weiter und sucht eine Herausforderung in einer stärkeren Liga.`, kind: 'info' });
      p.teamId = null; p.contract = null;
    }
  }
  // KI-Free-Agency: stärkere Ligen zuerst; obere Ligen werten ihren Kader mit guten Free Agents auf
  const ORDER = (Object.keys(s.leagues) as LeagueId[]).sort((a, b) => (LEAGUE_BASE[b] ?? 0) - (LEAGUE_BASE[a] ?? 0));
  for (let round = 0; round < 6; round++) {
    for (const lgId of ORDER) for (const t of rng.shuffle(Object.values(s.teams).filter(x => x.leagueId === lgId))) {
      if (t.id === s.userTeamId) continue;
      const roster = teamPlayers(s, t.id).filter(p => !p.youth);
      const lim = rosterLimits(t.leagueId);
      const want = lgId === 'NBA' ? (round < 3 ? 15 : 14) : lim.min + (round < 2 ? 1 : 0); // NBA: volle 15er-Kader wie in echt
      if (roster.length < want) { signBestFA(s, t.id, rng); continue; }
      if ((lgId === 'NBA' || lgId === 'EL') && round < 3) {
        const worst = roster.sort((a, b) => playerValue(a, s.season) - playerValue(b, s.season))[0];
        const best = freeAgents(s).sort((a, b) => playerValue(b, s.season) - playerValue(a, s.season))[0];
        if (worst && best && playerValue(best, s.season) > playerValue(worst, s.season) + 4 && !worst.contract?.rookie) {
          worst.teamId = null; worst.contract = null;
          if (!signBestFA(s, t.id, rng)) { worst.teamId = t.id; worst.contract = { salary: s.leagues[lgId].minSalary, expires: s.season }; }
        }
      }
    }
  }
  // KI-Klubs über dem Budget trennen sich von ihrem teuersten Ergänzungsspieler (Vertragsauflösung)
  for (const t of Object.values(s.teams)) {
    if (t.id === s.userTeamId || t.leagueId === 'NBA') continue;
    const lim = rosterLimits(t.leagueId);
    for (let k = 0; k < 3 && payroll(s, t.id) > t.finances.budget * 0.95; k++) {
      const roster = teamPlayers(s, t.id).filter(p => !p.youth && p.contract && !p.loan);
      if (roster.length <= lim.min + 1) break;
      const top8 = new Set([...roster].sort((a, b) => b.ovr - a.ovr).slice(0, 8).map(p => p.id));
      const cut = roster.filter(p => !top8.has(p.id)).sort((a, b) => b.contract!.salary - a.contract!.salary)[0];
      if (!cut) break;
      cut.teamId = null; cut.contract = null;
    }
  }
  // KI-Finanzen stabilisieren: Eigentümer gleichen hohe Schulden aus, sehr hohe Gewinne fließen ab
  for (const t of Object.values(s.teams)) {
    if (t.id === s.userTeamId) continue;
    const b = t.finances.budget;
    if (t.finances.cash < -0.05 * b) t.finances.cash = 0; // Eigentümer gleichen Verluste aus (vorher erst ab −15 %)
    if (t.finances.cash > 0.6 * b) t.finances.cash = Math.round(0.6 * b);
  }
  // Eigener Kader unter dem Minimum: die Liga stellt Notverträge (Minimum-Gehalt, 1 Jahr) aus
  {
    const u = s.teams[s.userTeamId];
    const lim = rosterLimits(u.leagueId);
    let n = teamPlayers(s, u.id).filter(p => !p.youth).length;
    const signed: string[] = [];
    while (n < lim.min) {
      const fa = freeAgents(s).sort((a, b) => playerValue(b, s.season) - playerValue(a, s.season)).find(p => askingSalary(s, p, u.leagueId) <= s.leagues[u.leagueId].minSalary * 1.2) ?? freeAgents(s).sort((a, b) => a.ovr - b.ovr)[0];
      if (!fa) break;
      fa.teamId = u.id; fa.contract = { salary: s.leagues[u.leagueId].minSalary, expires: s.season + 1 }; fa.jersey = freeJersey(s, u.id, rng); fa.morale = 60;
      signed.push(`${fa.firstName} ${fa.lastName} (${fa.pos}, OVR ${fa.ovr})`); n++;
    }
    if (signed.length) addMessage(s, { from: 'Liga', subject: 'Notverträge für deinen Kader', body: `Dein Kader hatte zu wenige Spieler. Die Liga hat Spieler zum Minimum-Gehalt verpflichtet: ${signed.join(', ')}.`, kind: 'contract' });
  }
  // Rücktritte
  for (const p of Object.values(s.players)) {
    const age = s.season - p.born;
    if (age >= 33 && (!p.teamId || age >= 38) && rng.chance(age >= 37 ? 0.8 : (age - 32) * 0.12)) {
      if (p.teamId === s.userTeamId) addMessage(s, { from: 'Team', subject: `${p.firstName} ${p.lastName} beendet seine Karriere`, body: `Mit ${age} Jahren hängt ${p.lastName} die Schuhe an den Nagel.`, kind: 'player', playerId: p.id });
      const lastLg = p.teamId ? s.teams[p.teamId].leagueId : null;
      if (p.teamId === s.userTeamId) jerseyOffer(s, p);
      const L = retirePlayer(s, p);
      maybeBecomeCoach(s, p, p.teamId, rng);
      if (L?.hof && lastLg) addNews(s, { league: lastLg, icon: '🏛️', text: `${L.name} beendet die Karriere – ein künftiges Hall-of-Fame-Mitglied.` });
      if (L?.hof) addMessage(s, { from: 'Liga', subject: `${L.name} – künftiges Hall-of-Fame-Mitglied`, body: `${L.name} beendet seine Karriere: ${L.gp} Spiele, ${L.pts} Punkte, ${L.reb} Rebounds, ${L.ast} Assists${L.titles ? `, ${L.titles} Titel` : ''}.`, kind: 'info' });
      p.retired = true; p.teamId = null; p.contract = null;
    }
  }
  // alte Free Agents ohne Chance aufräumen
  for (const p of Object.values(s.players)) if (p.retired || (!p.teamId && s.season - p.born > 35)) delete s.players[p.id];
  // Karriereenden reißen nach der Free Agency Lücken: KI-Teams füllen nach (NBA auf 14, sonst aufs Minimum)
  for (const t of Object.values(s.teams)) {
    if (t.id === s.userTeamId) continue;
    const want = t.leagueId === 'NBA' ? 14 : rosterLimits(t.leagueId).min;
    for (let k = 0; k < 4 && teamPlayers(s, t.id).filter(p => !p.youth).length < want; k++) if (!signBestFA(s, t.id, rng)) break;
  }
  // Free-Agent-Pool begrenzen (Spielstand klein halten): die schwächsten Vereinslosen verlassen den Profibasketball
  const fas = Object.values(s.players).filter(p => !p.teamId && !p.draftYear && !p.youth).sort((a, b) => playerValue(b, s.season) - playerValue(a, s.season));
  for (const p of fas.slice(120 + 20 * Object.keys(s.leagues).length)) { retirePlayer(s, p); delete s.players[p.id]; }
  s.season++;
  // Älterer Spielstand: nationale Ligen der EuroLeague-Clubs ab dieser Saison echt ausspielen
  { const added = addNationalLeagues(s, rng); if (added.length) addMessage(s, { from: 'Liga-Verband', subject: 'Nationale Ligen werden jetzt ausgespielt', kind: 'info', body: `Ab dieser Saison laufen auch die nationalen Ligen der EuroLeague-Clubs mit Spielplan, Tabelle und Playoffs: ${added.map(id => s.leagues[id].name).join(', ')}.` }); }
  for (const p of Object.values(s.players)) for (const pr of p.promises ?? []) pr.base = { gp: 0, gs: 0, min: 0 }; // neue Saison, neue Statistik
  for (const p of Object.values(s.players)) if (p.transferListed && p.teamId !== s.userTeamId) p.transferListed = false;
  // Jugend: Aufstieg mit 19, neue Jugendspieler in Europa
  for (const p of Object.values(s.players)) if (p.youth && s.season - p.born >= 19) {
    p.youth = false;
    // KI-Klubs übernehmen nur Talente, die nah am Liga-Niveau sind; die anderen suchen sich einen kleineren Verein (wie in echt schaffen es nur wenige)
    const t = p.teamId ? s.teams[p.teamId] : undefined;
    if (t && t.id !== s.userTeamId && (p.ovr < (LEAGUE_BASE[t.leagueId] ?? 55) - 8 || teamPlayers(s, t.id).filter(x => !x.youth).length > rosterLimits(t.leagueId).max)) { p.teamId = null; p.contract = null; }
  }
  trimAIRosters(s);
  const idx = nameIndex(s);
  for (const t of Object.values(s.teams)) {
    if (t.leagueId === 'NBA') continue;
    for (let i = 0, n = rng.chance(0.35) ? 2 : 1; i < n; i++) {
      const y = generatePlayer({ ovr: LEAGUE_BASE[t.leagueId] - 17 + rng.int(-3, 5) + Math.round(facBonus(t, 'youth') * 1.5), age: 16, league: t.leagueId, season: s.season }, rng);
      y.teamId = t.id; y.youth = true; y.contract = { salary: s.leagues[t.leagueId].minSalary * 0.3, expires: s.season + 2 };
      y.jersey = freeJersey(s, t.id, rng);
      uniqueName(y, idx, rng);
      s.players[y.id] = y;
      if (t.id === s.userTeamId) addMessage(s, { from: 'Jugend', subject: `Neues Talent: ${y.firstName} ${y.lastName}`, body: `${y.firstName} ${y.lastName} (16, ${y.pos}) rückt in die Jugend auf.`, kind: 'scout', playerId: y.id });
    }
  }
  // Neue Free Agents (Nachschub)
  for (const lid of Object.keys(s.leagues) as LeagueId[]) {
    for (let i = 0; i < 15; i++) {
      const p = generatePlayer({ ovr: LEAGUE_BASE[lid] - 5 + rng.int(-6, 4), age: rng.int(21, 30), league: lid, season: s.season }, rng);
      uniqueName(p, idx, rng);
      s.players[p.id] = p;
    }
  }
  // Trainerkarussell: KI-Teams mit schwacher Saison tauschen den Head Coach
  for (const t of Object.values(s.teams)) {
    if (t.id === s.userTeamId) continue;
    const last = s.games.filter(g => g.played && !g.playoff && (g.home === t.id || g.away === t.id));
    if (last.length < 10) continue;
    const pct = last.filter(g => (g.home === t.id) === (g.score![0] > g.score![1])).length / last.length;
    const hc = Object.values(s.coaches).find(x => x.teamId === t.id && x.role === 'head');
    if (!hc || pct >= 0.38 || !rng.chance(0.55)) continue;
    const pool = Object.values(s.coaches).filter(x => !x.teamId && x.role === 'head').sort((a, b) => b.rating - a.rating);
    let nc = pool.find(x => x.rating >= hc.rating - 3);
    if (!nc) { nc = generateCoach('head', s.season, rng, Math.min(80, hc.rating + rng.range(-2, 8))); s.coaches[nc.id] = nc; }
    hc.teamId = null;
    nc.teamId = t.id; nc.salary = coachSalary(nc, t.leagueId); nc.expires = s.season + 2;
    addNews(s, { league: t.leagueId, icon: '🔁', text: `${teamName(t)} trennt sich nach ${Math.round(pct * 100)} % Siegen von Head Coach ${hc.name}. Nachfolger: ${nc.name}.`, teamId: t.id });
  }
  // Starke freie Head Coaches bleiben nicht lange arbeitslos: KI-Klubs (zuerst NBA, dann EuroLeague) holen sie, wenn sie klar besser sind
  const lgOrder = (id: string) => id === 'NBA' ? 0 : id === 'EL' ? 1 : 2;
  for (const fc of Object.values(s.coaches).filter(x => !x.teamId && x.role === 'head' && x.rating >= 70).sort((a, b) => b.rating - a.rating).slice(0, 4)) {
    const cand = Object.values(s.teams).filter(t => t.id !== s.userTeamId && s.leagues[t.leagueId]).map(t => ({ t, hc: Object.values(s.coaches).find(x => x.teamId === t.id && x.role === 'head') }))
      .filter(x => !x.hc || x.hc.rating <= fc.rating - 8).sort((a, b) => lgOrder(a.t.leagueId) - lgOrder(b.t.leagueId) || (a.hc?.rating ?? 0) - (b.hc?.rating ?? 0))[0];
    if (!cand || !rng.chance(0.7)) continue;
    if (cand.hc) cand.hc.teamId = null;
    fc.teamId = cand.t.id; fc.salary = coachSalary(fc, cand.t.leagueId); fc.expires = s.season + 2;
    addNews(s, { league: cand.t.leagueId, icon: '🔁', text: `${teamName(cand.t)} holt Head Coach ${fc.name}${cand.hc ? ` und trennt sich von ${cand.hc.name}` : ''}.`, teamId: cand.t.id });
  }
  aiFacilityInvest(s);
  applySummerTraining(s, rng);
  // KI-Trainergehälter im Rahmen der Liga halten (repariert auch ältere Spielstände)
  for (const c of Object.values(s.coaches)) {
    if (!c.teamId || c.teamId === s.userTeamId || !s.teams[c.teamId]) continue;
    const top = coachSalary({ rating: 99, role: c.role }, s.teams[c.teamId].leagueId);
    if (c.salary > top) c.salary = top;
  }
  // Freie Trainer nachfüllen
  if (Object.values(s.coaches).filter(c => !c.teamId).length < 10) for (let i = 0; i < 6; i++) { const c = generateCoach(rng.pick(['head', 'assistant', 'dev', 'scout', 'medical']), s.season, rng, rng.range(40, 72)); c.salary = rng.int(2, 30) * 1e5; s.coaches[c.id] = c; }
  // Zustand zurücksetzen
  for (const p of Object.values(s.players)) {
    p.fitness = 100; p.form = 0; p.lastGames = [];
    p.history.push({ season: s.season, ovr: p.ovr, pot: p.hidden.potential, teamId: p.teamId });
    if (p.history.length > 25) p.history.shift();
  }
  natCoachPay(s); playSummerTournament(s, rng, s.season - 1);
  for (const t of Object.values(s.teams)) { t.finances.revenue = 0; t.finances.expenses = 0; t.finances.breakdown = undefined; t.tactics.starters = t.tactics.starters?.filter(id => s.players[id]?.teamId === t.id) ?? null; if (t.tactics.starters && t.tactics.starters.length !== 5) t.tactics.starters = null; }
  // Draftpicks für ein weiteres Jahr
  for (const t of Object.values(s.teams).filter(t => t.leagueId === 'NBA')) for (const r of [1, 2] as const) {
    const y = s.season + NBA_PICK_YEARS - 1;
    if (!s.picks.some(p => p.season === y && p.round === r && p.originalTeam === t.id)) s.picks.push({ id: `pk-${y}-${r}-${t.id}`, league: 'NBA', season: y, round: r, originalTeam: t.id, owner: t.id });
  }
  ensureHomegrown(s, new Rng(s.seed + s.season * 13));
  s.games = [];
  const keep = Object.keys(s.stored).slice(-10);
  for (const k of Object.keys(s.stored)) if (!keep.includes(k)) delete s.stored[k];
  s.phase = 'preseason'; s.offseasonStep = undefined;
  makeForecast(s);
  s.day = Math.max(s.day, dayOfDate(s, s.season - 1, 9, 15));
  for (const lg of Object.values(s.leagues)) lg.ctx = rosterContext(Object.values(s.players), leagueTeams(s, lg.id).map(t => t.id));
  startSeason(s, rng);
  s.rng = rng.state;
  checkShortlist(s);
}

function aiTrade(s: GameState, rng: Rng, only?: string) {
  const lg = only ? s.leagues[only as LeagueId] : rng.pick(Object.values(s.leagues));
  if (lg.phase !== 'regular' || tradesClosed(s, lg.id)) return;
  const teams = Object.values(s.teams).filter(t => t.leagueId === lg.id && t.id !== s.userTeamId);
  const A = rng.pick(teams); const B = rng.pick(teams.filter(t => t.id !== A.id));
  const ra = teamPlayers(s, A.id).filter(p => !p.youth && !p.loan && !p.contract?.noTrade).sort((x, y) => y.ovr - x.ovr).slice(3, 12);
  const rb = teamPlayers(s, B.id).filter(p => !p.youth && !p.loan && !p.contract?.noTrade).sort((x, y) => y.ovr - x.ovr).slice(3, 12);
  if (!ra.length || !rb.length) return;
  const pa = rng.pick(ra);
  const va = tradeValue(pa, s.season);
  const cand = rb.filter(p => p.pos !== pa.pos && Math.abs(tradeValue(p, s.season) - va) / va < 0.15);
  if (!cand.length) return;
  const pb = rng.pick(cand);
  pa.teamId = B.id; pb.teamId = A.id;
  pa.jersey = freeJersey(s, B.id, rng); pb.jersey = freeJersey(s, A.id, rng);
  pa.mood = `Getradet zu ${B.name}`; pb.mood = `Getradet zu ${A.name}`;
  for (const t of [A, B]) if (t.tactics.starters) t.tactics.starters = null;
  recordDeal(s, lg.id, A.id, [pb], B.id, [pa]);
  addNews(s, { league: lg.id, icon: '🔄', text: `Trade: ${pa.firstName} ${pa.lastName} geht zu ${teamName(B)}, ${pb.firstName} ${pb.lastName} zu ${teamName(A)}.`, playerId: pa.id });
  if (lg.id === s.teams[s.userTeamId].leagueId) {
    s.inbox.unshift({ id: `m${Date.now().toString(36)}${rng.int(0, 9999)}`, day: s.day, date: fmtDate(s, s.day), from: 'Liga-News', subject: `Trade: ${pa.lastName} ↔ ${pb.lastName}`, body: `${teamName(A)} schickt ${pa.firstName} ${pa.lastName} (${pa.pos}, OVR ${pa.ovr}) zu ${teamName(B)} und bekommt ${pb.firstName} ${pb.lastName} (${pb.pos}, OVR ${pb.ovr}).`, read: true, kind: 'transfer' });
  }
}

/** Marktgehalt eines Trainers je Liga: Head Coach NBA bis ca. 10 Mio., EuroLeague 1,5 Mio., BBL 0,4 Mio.; übriger Staff ein Viertel davon. */
export function coachSalary(c: { rating: number; role: string }, league: string): number {
  const top = league === 'NBA' ? 10e6 : league === 'EL' ? 1.5e6 : league === 'BBL' ? 0.4e6 : 0.25 * (NATIONAL.find(n => n.meta.id === league)?.meta.maxSalary ?? 1.6e6);
  const f = Math.pow(Math.min(1.1, Math.max(0.1, (c.rating - 35) / 55)), 1.5);
  return Math.max(30000, Math.round((top * f * (c.role === 'head' ? 1 : 0.25)) / 10000) * 10000);
}
