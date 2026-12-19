import { teamName, teamShort, toMini } from './state';
import { dec } from './format';
import { combineTick } from './combine';
import { euroTick, isEuroGame } from './euro';
import { weeklyPoach } from './poach';
import { inFarmOut, weeklyFarm } from './farm';
import { foreignLimit } from './foreign';
import { tenDayTick } from './tenday';
import { waiverTick } from './waivers';
import { pressAfterGame, expirePress } from './press';
import { socialAfterGame, socialWeekly, socialDaily } from './social';
import { noteHighlight } from './highlight';
import { gameTactics, updateFamiliarity, leagueAdj } from './tactics';
import { teamChemistry } from './chemistry';
import { checkShortlist } from './shortlist';
import { checkAchievements, unlock } from './achievements';
import { facBonus } from './facilities';
import { roleOf, ROLE_MIN } from './roles';
import { processScouting } from './scouting';
import { injuryDecision, weeklyEvents } from './events';
import { dailyEvents } from './daily';
import { trainingDrain, fitnessCap } from './load';
import { checkSeriesWins, finalsWon } from './trophy';
import { updateGameRecords, career } from './records';
import { pickKeyPlay } from './keyplay';
import { ultimatumAfterGame } from './board';
import { pressBeforeSeries } from './press';
import { natCupTick } from './natcup';
import { nationalDef } from '../data/national';
import { quietLeague } from './domestic';
import { leagueJerseyTop } from './arena';
// Tagesablauf: Spiele simulieren, Tabellen, Playoffs, Zustand der Spieler.
import type { LeagueId, Player, Team } from '../engine/types';
import { emptyStats } from '../engine/types';
import { Rng, clamp } from '../engine/rng';
import { RULES } from '../engine/rules';
import { teamStrength } from './create';
import { refreshPlayer } from '../engine/ratings';
import { simulateGame, STYLE_FIBA, STYLE_NBA, type GameResult, type BoxLine } from '../engine/sim';
import type { Game, GameState, LeagueState, Message, NewsItem, Series } from './state';
import { fmtDate, fmtMoney, dayOfDate, teamPlayers, withRosterCache, leagueTeams } from './state';
import { gameId } from './schedule';
import { weeklyTraining, monthlyFinances, dailyAI, arenaCapacity, ticketModel } from './manage';
import { aiOffers, deadlineDay } from './transfers';
import { deadlineTick, seasonDeals } from './deadline';
import { trackGame } from './analytics';
import { friendlyGate } from './friendly';
import { weeklyMentoring } from './mentor';
import { weeklyRumors } from './rumors';
import { userRested, clearRestNext } from './medical';
import { calledUp, countTwoWayGames } from './twoway';
import { missionTick } from './missions';
import { buyoutTick } from './buyout';
import { travelInfo } from './travel';
import { contractYearTick } from './motivation';
import { cupTick } from './cup';
import { playerOfMonth } from './monthly';
import { checkPromises } from './chat';

/** Spieler, die heute wegen Load Management pausieren (nur Hauptrunde, zweites Spiel eines Back-to-Back). */
export function restedToday(s: GameState, teamId: string, g?: Game): Player[] {
  const t = s.teams[teamId];
  // KI-Clubs mit Doppelbelastung schonen in der nationalen Hauptrunde regelmäßig Leistungsträger (wie in echt)
  if (g && !g.playoff && t.domestic === g.league && teamId !== s.userTeamId) {
    let h = 0; for (const ch of g.id + teamId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    if (h % 100 < 55) {
      const ps = teamPlayers(s, teamId).filter(p => !p.youth && (!p.injury || p.injury.daysOut <= 0)).sort((a, b) => b.ovr - a.ovr).slice(0, 6);
      const n = h % 100 < 20 ? 3 : h % 100 < 40 ? 2 : 1;
      return Array.from({ length: n }, (_, i) => ps[(h >> (3 + i * 3)) % ps.length]).filter((p, i, a) => p && a.indexOf(p) === i);
    }
  }
  // Nutzer mit Doppelbelastung: auf Wunsch in der nationalen Hauptrunde müde Leistungsträger schonen, wenn ein Spiel im Hauptwettbewerb naht
  if (g && !g.playoff && !g.cup && t.domestic === g.league && t.tactics.restDomestic) {
    const near = s.games.some(x => x.league === t.leagueId && Math.abs(x.day - g.day) <= 2 && x.day !== g.day && (x.home === teamId || x.away === teamId));
    const ps = teamPlayers(s, teamId).filter(p => !p.youth && (!p.injury || p.injury.daysOut <= 0)).sort((a, b) => b.ovr - a.ovr).slice(0, 6);
    const tired = ps.filter(p => p.fitness < 97 || s.season - p.born >= 31).sort((a, b) => a.fitness - b.fitness);
    return near ? [...ps].sort((a, b) => a.fitness - b.fitness || (a.born - b.born)).slice(0, 2) : tired.slice(0, 1);
  }
  if (t.tactics.rest !== 'b2b' || !g || g.playoff) return [];
  const b2b = s.games.some(x => x.played && x.day === g.day - 1 && (x.home === teamId || x.away === teamId));
  if (!b2b) return [];
  const ps = teamPlayers(s, teamId).filter(p => !p.youth && (!p.injury || p.injury.daysOut <= 0)).sort((a, b) => b.ovr - a.ovr);
  return ps.slice(0, 4).filter(p => (s.season - p.born >= 30 && p.fitness < 95) || p.fitness < 80).slice(0, 2);
}

export function activeRoster(s: GameState, teamId: string, g?: Game): Player[] {
  const t = s.teams[teamId];
  const rest = new Set([...restedToday(s, teamId, g).map(p => p.id), ...userRested(s, teamId, g)]);
  const ps = [...teamPlayers(s, teamId).filter(p => !p.youth && !rest.has(p.id) && !inFarmOut(s, p)), ...calledUp(s, teamId, !!g?.playoff).filter(p => !rest.has(p.id))];
  const max = t.leagueId === 'NBA' ? 13 : 12;
  const healthy = ps.filter(p => (!p.injury || p.injury.daysOut <= 0) && !p.suspended).sort((a, b) => b.ovr - a.ovr);
  // Vorgegebene Starter müssen dabei sein
  const pref = t.tactics.starters ?? [];
  const chosen = healthy.filter(p => pref.includes(p.id));
  for (const p of healthy) if (chosen.length < max && !chosen.includes(p)) chosen.push(p);
  // Ausländerregel (BBL 6+6): höchstens 6 Nicht-Deutsche im Spieltagskader
  const lim = isEuroGame(g) ? null : foreignLimit(g?.league ?? t.leagueId);
  if (lim) {
    const order = [...healthy.filter(p => pref.includes(p.id)), ...healthy.filter(p => !pref.includes(p.id))];
    const ok: Player[] = []; let f = 0;
    for (const p of order) { if (ok.length >= max) break; const home = p.nat === lim.nat; if (home || f < lim.max) { ok.push(p); if (!home) f++; } }
    chosen.length = 0; chosen.push(...ok);
  }
  // Falls zu wenige gesunde Spieler: Jugendspieler auffüllen
  if (chosen.length < 8) {
    const youth = teamPlayers(s, teamId).filter(p => p.youth && (!p.injury || p.injury.daysOut <= 0)).sort((a, b) => b.ovr - a.ovr);
    chosen.push(...youth.slice(0, 8 - chosen.length));
  }
  return chosen;
}

const hcMemo = new Map<string, string>();
export function headCoach(s: GameState, teamId: string) {
  // gemerkte Zuordnung prüfen (Trainerwechsel machen sie ungültig, dann neu suchen)
  const id = hcMemo.get(teamId); const m = id ? s.coaches[id] : undefined;
  if (m && m.teamId === teamId && m.role === 'head') return m;
  const c = Object.values(s.coaches).find(c => c.teamId === teamId && c.role === 'head') ?? null;
  if (c) hcMemo.set(teamId, c.id);
  return c;
}

/** Coach fürs Spiel: Head Coach, unterstützt vom Co-Trainer (springt ein, wenn kein Head Coach da ist). */
export function gameCoach(s: GameState, teamId: string) {
  const head = headCoach(s, teamId);
  const asst = Object.values(s.coaches).find(c => c.teamId === teamId && c.role === 'assistant');
  if (!head) return asst ? { ...asst, rating: asst.rating * 0.9 } : null;
  if (!asst) return head;
  return { ...head, rating: Math.min(99, head.rating + Math.max(0, asst.rating - head.rating) * 0.25 + (asst.rating - 50) * 0.04) };
}

/** Team mit Matchplan (nur fürs geplante Spiel des Nutzers). */
export function withPlan(s: GameState, t0: Team, g: Game): Team {
  const t = { ...t0, tactics: gameTactics(s, t0, g.home === t0.id ? g.away : g.home) };
  if (t.id !== s.userTeamId) { const ai = aiPlan(s, t, g); return ai ? { ...t, tactics: { ...t.tactics, stop: ai } } : t; }
  const gp = s.gamePlan;
  if (!gp || gp.gameId !== g.id || !gp.stop) return t;
  return { ...t, tactics: { ...t.tactics, stop: gp.stop } };
}

/** KI-Coach gegen dein Team: doppelt manchmal deinen Topscorer, wenn er das Spiel dominiert (gute Coaches öfter). */
export function aiPlan(s: GameState, t: Team, g: Game): string | undefined {
  const oppId = g.home === t.id ? g.away : g.home;
  if (oppId !== s.userTeamId) return undefined;
  const hc = headCoach(s, t.id);
  let h = 0; for (const ch of g.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  if ((h % 100) / 100 >= clamp(((hc?.rating ?? 50) - 45) / 80, 0.05, 0.5)) return undefined;
  const nba = s.leagues[g.league].ruleset === 'NBA';
  let best: { id: string; ppg: number } | null = null;
  for (const p of teamPlayers(s, oppId)) {
    if (p.injury && p.injury.daysOut > 0) continue;
    const st = p.stats.find(x => x.season === s.season && !x.playoffs && x.teamId === oppId);
    if (!st || st.s.gp < 3) continue;
    const ppg = st.s.pts / st.s.gp;
    if (!best || ppg > best.ppg) best = { id: p.id, ppg };
  }
  return best && best.ppg >= (nba ? 24 : 17) ? best.id : undefined;
}

/** Spielvorbereitung (Taktik, Kader, Coach) – gemeinsam für Schnellsimulation und Live-Spiel */
/** Nationale Ligen (inkl. BBL): engeres Feld, weil EuroLeague-Clubs dort in echt nicht fast jedes Spiel gewinnen (Rotation, Motivation, Reisen). */
export let DOM_PARITY = 0.55;
export function setDomParity(v: number) { DOM_PARITY = v; }
export function styleFor(lg: string, ruleset: string) { return ruleset === 'NBA' ? STYLE_NBA : lg === 'EL' ? STYLE_FIBA : { ...STYLE_FIBA, parity: DOM_PARITY }; }
export function prepareGame(s: GameState, g: Game, rng: Rng) {
  const lg = s.leagues[g.league];
  const home = s.teams[g.home], away = s.teams[g.away];
  const isUser = g.home === s.userTeamId || g.away === s.userTeamId;
  if (isUser) { const ai = aiPlan(s, s.teams[g.home === s.userTeamId ? g.away : g.home], g); if (ai) g.oppPlan = ai; }
  const HT = withPlan(s, home, g), AT = withPlan(s, away, g);
  const A = { team: HT, players: activeRoster(s, home.id, g), coach: gameCoach(s, home.id), chem: teamChemistry(s, home.id).chem, travel: g.friendly ? 0 : travelInfo(s, g, home.id).pen };
  const B = { team: AT, players: activeRoster(s, away.id, g), coach: gameCoach(s, away.id), chem: teamChemistry(s, away.id).chem, travel: g.friendly ? 0 : travelInfo(s, g, away.id).pen };
  const opts = { rules: RULES[lg.ruleset], style: styleFor(lg.id, lg.ruleset), ctx: lg.ctx, actAdj: leagueAdj(s, g.league), rng, record: isUser, neutral: isNeutral(g) };
  return { A, B, opts, HT, AT, isUser };
}
/** Ergebnisse von live gespielten Partien (werden beim Tageswechsel übernommen statt neu simuliert) */
/** Final Four / Top Four / Final Eight werden am neutralen Ort gespielt */
export const isNeutral = (g: Game) => !!(g.playoff?.label.includes('Final Four') || g.cup?.includes('Top Four') || g.cup?.includes('Final Eight'));
export const liveResults = new Map<string, GameResult>();

export function playGame(s: GameState, g: Game, rng: Rng): GameResult {
  const lg = s.leagues[g.league];
  const home = s.teams[g.home], away = s.teams[g.away];
  if (g.home === s.userTeamId || g.away === s.userTeamId) expirePress(s, g);
  const { A, B, opts, HT, AT, isUser } = prepareGame(s, g, rng);
  const live = liveResults.get(g.id);
  const res = live ?? simulateGame(A, B, opts);
  if (live) liveResults.delete(g.id);
  g.played = true; g.score = res.score; g.ot = res.ot;
  updateFamiliarity(s, home.id, HT.tactics.offense ?? 'balanced'); updateFamiliarity(s, away.id, AT.tactics.offense ?? 'balanced');
  if (isUser) { const me = g.home === s.userTeamId ? 0 : 1; g.tac = { sys: [HT.tactics.offense ?? 'balanced', AT.tactics.offense ?? 'balanced'], acts: res.acts, end: res.tacEnd, start: [{ pnrD: HT.tactics.pnrD, defense: HT.tactics.defense }, { pnrD: AT.tactics.pnrD, defense: AT.tactics.defense }] }; void me; }
  if (s.gamePlan?.gameId === g.id) {
    g.plan = s.gamePlan.stop; s.gamePlan = undefined;
    const side = g.home === s.userTeamId ? 0 : 1;
    const sb = res.box[1 - side].find(b => b.id === g.plan);
    if (sb && sb.sec >= 900 && res.score[side] > res.score[1 - side] && sb.pts < 10) unlock(s, 'plan');
  }
  { const cap = arenaCapacity(home); const fill = g.playoff || g.cup?.includes('Finale') || isDerby(s, g) ? 1 : Math.min(1, ticketModel(home).attendance * (0.95 + rng.next() * 0.07)); g.att = isNeutral(g) ? Math.round(cap * 0.9) : Math.round(cap * fill); }
  const top = (box: BoxLine[]) => {
    const b = [...box].sort((x, y) => gameScore(y) - gameScore(x))[0];
    return b ? `${b.name} ${b.pts} Pkt, ${b.orb + b.drb} Reb, ${b.ast} Ast` : '';
  };
  g.top = [top(res.box[0]), top(res.box[1])];
  if (!isUser && !g.friendly) { g.mini = [res.box[0].filter(b => b.sec > 0).map(toMini), res.box[1].filter(b => b.sec > 0).map(toMini)]; g.qs = res.quarters; }
  noteHighlight(s, g, res);
  applyResult(s, g, res, rng);
  if (isDerby(s, g)) { const w = res.score[0] > res.score[1] ? home : away, l = w === home ? away : home; addNews(s, { league: g.league, icon: '⚔️', text: `Derby in ${home.city}: ${w.name} schlägt ${l.name} ${Math.max(...res.score)}:${Math.min(...res.score)}${g.att ? ` vor ${g.att.toLocaleString('de-DE')} Zuschauern` : ''}.`, teamId: w.id }); }
  if (!g.cup) for (const n of updateGameRecords(s, g, res)) { addMessage(s, { from: 'Statistik', subject: 'Neuer Liga-Rekord!', body: n, kind: 'info' }); addNews(s, { league: g.league, icon: '📈', text: n }); }
  // Glanzleistungen
  for (const side of [0, 1] as const) for (const b of res.box[side]) {
    const reb = b.orb + b.drb;
    const big = b.pts >= (lg.ruleset === 'NBA' ? 50 : 40);
    const td = [b.pts, reb, b.ast, b.stl, b.blk].filter(x => x >= 10).length >= 3;
    if (b.pts >= 40 && (side === 0 ? g.home : g.away) === s.userTeamId) unlock(s, 'big');
    if (big || td) {
      const t = s.teams[side === 0 ? g.home : g.away], o = s.teams[side === 0 ? g.away : g.home];
      addNews(s, { league: g.league, icon: big ? '🔥' : '💎', text: `${b.name} (${t.abbr}) ${big ? 'explodiert' : 'mit Triple-Double'}: ${b.pts} Pkt, ${reb} Reb, ${b.ast} Ast gegen ${teamName(o)}.`, playerId: b.id, teamId: t.id });
    }
  }
  if (isUser) {
    g.key = pickKeyPlay(res);
    if (!g.friendly) trackGame(s, g, res);
    clearRestNext(s);
    if (!g.friendly) countTwoWayGames(s, res.box[g.home === s.userTeamId ? 0 : 1].map(b => b.id));
    // Trainingslager ohne Entscheidung: mit dem ersten Pflichtspiel verfällt die Frage
    for (const m of s.inbox) if (m.event?.kind === 'camp' && !m.event.done) { m.event.done = true; m.event.result = 'Keine Entscheidung getroffen: Das Team hat normal trainiert.'; }
    s.stored[g.id] = { id: g.id, box: res.box, quarters: res.quarters, pbp: res.pbp, shots: res.shots, coach: res.coach, poss: res.poss };
    const keys = Object.keys(s.stored);
    if (keys.length > 40) delete s.stored[keys[0]];
    // Play-by-Play und Wurfdaten nur für die letzten 12 Spiele behalten (Spielstand bleibt klein)
    for (const k of keys.slice(0, -12)) { const st = s.stored[k]; if (st && st.pbp.length) { st.pbp = []; st.shots = []; } }
    if (!g.friendly) { pressAfterGame(s, g, res, rng); socialAfterGame(s, g, res, rng); }
    else { const gate = friendlyGate(s, g); if (gate) { s.teams[s.userTeamId].finances.cash += gate; s.teams[s.userTeamId].finances.revenue += gate; } }
    if (!g.cup) ultimatumAfterGame(s, (g.home === s.userTeamId) === (res.score[0] > res.score[1]));
  }
  return res;
}

/** Stadtderby: beide Teams aus derselben Stadt und Liga. */
export const isDerby = (s: GameState, g: Game) => s.teams[g.home].city === s.teams[g.away].city && s.teams[g.home].leagueId === s.teams[g.away].leagueId;
/** Revanche: Gegner, der dein Team in den Playoffs rausgeworfen hat (gilt die folgende Saison). */
export const isRevenge = (s: GameState, g: Game) => { const opp = g.home === s.userTeamId ? g.away : g.away === s.userTeamId ? g.home : null; return !!opp && (s.rivals?.[opp] ?? 0) >= s.season; };

export function gameScore(b: { pts: number; fgm: number; fga: number; fta: number; ftm: number; orb: number; drb: number; stl: number; ast: number; blk: number; pf: number; tov: number }) {
  return b.pts + 0.4 * b.fgm - 0.7 * b.fga - 0.4 * (b.fta - b.ftm) + 0.7 * b.orb + 0.3 * b.drb + b.stl + 0.7 * b.ast + 0.7 * b.blk - 0.4 * b.pf - b.tov;
}

/** Spielnote 2–10 (wie im Fußball-Manager): Game Score gegenüber dem, was die Minuten erwarten lassen. */
export function grade(b: BoxLine): number | null {
  const min = b.sec / 60;
  if (min < 6) return null;
  return Math.round(Math.max(2, Math.min(10, 6 + (gameScore(b) - min * 0.3) / 5)) * 2) / 2;
}
export const avgGrade = (p: Player, season: number) => (p.grades && p.grades.season === season && p.grades.n ? p.grades.sum / p.grades.n : null);

export const CONCUSSION = 'Gehirnerschütterung';
export const PROTOCOL_STAGES = ['Ruhe', 'leichtes Ausdauertraining', 'basketballspezifisches Training', 'Kontakttraining', 'Freigabe durch den Neurologen'];
/** Anzeige einer Verletzung, beim Protokoll mit Stufe */
export const injuryLabel = (inj: { name: string; protocol?: number }) => inj.protocol ? `${inj.name} · Protokoll ${inj.protocol}/5 (${PROTOCOL_STAGES[inj.protocol - 1]})` : inj.name;
const INJURIES: [string, 1 | 2 | 3, number, number][] = [
  ['Prellung', 1, 1, 4], ['Umgeknickter Knöchel', 1, 2, 8], ['Rückenprobleme', 1, 2, 6], ['Fingerverletzung', 1, 1, 5],
  ['Oberschenkelzerrung', 2, 7, 21], ['Bänderdehnung Knie', 2, 10, 28], ['Leistenzerrung', 2, 7, 18], ['Gehirnerschütterung', 2, 7, 14],
  ['Wadenzerrung', 2, 10, 24], ['Bänderriss Sprunggelenk', 3, 30, 60], ['Ermüdungsbruch Fuß', 3, 45, 100], ['Meniskusriss', 3, 40, 90],
  ['Achillessehnenriss', 3, 240, 330], ['Kreuzbandriss', 3, 230, 320],
];

const MILESTONES: [key: 'pts' | 'reb' | 'ast' | 'gp', label: string, marks: number[]][] = [
  ['pts', 'Punkte', [1000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 30000]],
  ['reb', 'Rebounds', [2500, 5000, 7500, 10000]],
  ['ast', 'Assists', [2500, 5000, 7500, 10000]],
  ['gp', 'Spiele', [500, 750, 1000, 1250]],
];

/** Karriere-Meilensteine (Hauptrunde, alle Ligen): News ab großen Marken, Nachricht für eigene Spieler. */
export function milestones(s: GameState, p: Player, b: BoxLine, teamId: string) {
  // nur Spieler, deren ganze Profikarriere im Spielstand liegt (beim Start höchstens 22)
  if ((s.records?.since ?? s.season) - p.born > 22) return;
  const add = { pts: b.pts, reb: b.orb + b.drb, ast: b.ast, gp: 1 };
  let c: ReturnType<typeof career> | null = null;
  for (const [k, label, marks] of MILESTONES) {
    if (!add[k]) continue;
    c ??= career(p);
    const now = c[k], before = now - add[k];
    const m = marks.find(x => before < x && now >= x);
    if (!m) continue;
    const t = s.teams[teamId], name = `${p.firstName} ${p.lastName}`, mine = teamId === s.userTeamId;
    const big = k === 'pts' ? m >= 5000 : k === 'gp' ? m >= 750 : m >= 5000;
    if (big || mine) addNews(s, { league: t.leagueId, icon: '🎯', text: `Meilenstein: ${name} (${t.abbr}) knackt die Marke von ${m.toLocaleString('de-DE')} Karriere-${label}.`, playerId: p.id, teamId });
    if (mine) { p.morale = clamp(p.morale + 3, 0, 100); addMessage(s, { from: 'Team', subject: `${name}: ${m.toLocaleString('de-DE')} Karriere-${label}`, body: `${name} hat heute die Marke von ${m.toLocaleString('de-DE')} ${label} in seiner Profikarriere geknackt (Hauptrunde, alle Ligen).`, kind: 'player', playerId: p.id }); }
  }
}

function applyResult(s: GameState, g: Game, res: GameResult, rng: Rng) {
  const playoffs = !!g.playoff;
  // Sperren: wer gesperrt war und nicht gespielt hat, hat ein Spiel abgesessen
  for (const tid of [g.home, g.away]) for (const p of teamPlayers(s, tid)) if (p.suspended && !res.box.some(bx => bx.some(b => b.id === p.id && b.sec > 0))) { p.suspended--; if (!p.suspended) delete p.suspended; }
  for (const id of res.ejected ?? []) {
    const p = s.players[id]; if (!p) continue;
    p.suspended = 1;
    if (p.teamId === s.userTeamId) {
      const cur = s.leagues[s.teams[p.teamId].leagueId].currency;
      const fine = Math.round(Math.max(2000, (p.contract?.salary ?? 0) * 0.004) / 500) * 500;
      p.morale = clamp(p.morale - 3, 0, 100);
      addMessage(s, { from: 'Liga', subject: `Sperre: ${p.firstName} ${p.lastName}`, kind: 'player', playerId: p.id, body: `${p.firstName} ${p.lastName} ist nach zwei Technischen Fouls vom Platz geflogen. Die Liga sperrt ihn für das nächste Spiel und verhängt eine Geldstrafe von ${fmtMoney(fine, cur)} (zahlt der Spieler).` });
    }
  }
  const derby = isDerby(s, g) || isRevenge(s, g);
  for (const side of [0, 1] as const) {
    const teamId = side === 0 ? g.home : g.away;
    const won = res.score[side] > res.score[1 - side];
    for (const b of res.box[side]) {
      const p = s.players[b.id];
      if (!p) continue;
      if (!g.cup) {
      let st = p.stats.find(x => x.season === s.season && x.teamId === teamId && x.playoffs === playoffs && x.league === g.league);
      if (!st) { st = { season: s.season, teamId, league: g.league, playoffs, s: emptyStats() }; p.stats.push(st); }
      const t = st.s;
      const gr = grade(b);
      if (gr !== null) { if (!p.grades || p.grades.season !== s.season) p.grades = { season: s.season, sum: 0, n: 0 }; p.grades.sum += gr; p.grades.n++; }
      if (b.sec > 0) t.gp++;
      if (b.starter) t.gs++;
      t.min = Math.round((t.min + b.sec / 60) * 10) / 10; t.pts += b.pts; t.fgm += b.fgm; t.fga += b.fga; t.tpm += b.tpm; t.tpa += b.tpa;
      t.ftm += b.ftm; t.fta += b.fta; t.orb += b.orb; t.drb += b.drb; t.ast += b.ast; t.stl += b.stl; t.blk += b.blk;
      t.tov += b.tov; t.pf += b.pf; t.pm += b.pm;
      if (!playoffs && b.sec > 0) milestones(s, p, b, teamId);
      }
      // Zustand
      p.fitness = clamp(p.fitness - (b.sec / 60) * 0.33, 40, 100);
      if (b.sec > 0) {
        const gs = gameScore(b);
        const exp = Math.max(0, (p.ovr - 45) / 3.2) * (b.sec / 60) / 30;
        p.lastGames.push(+(gs - exp).toFixed(1));
        if (p.lastGames.length > 5) p.lastGames.shift();
        const avg = p.lastGames.reduce((x, y) => x + y, 0) / p.lastGames.length;
        p.form = clamp(Math.round(avg / 3), -3, 3);
      }
      p.morale = clamp(p.morale + (won ? 0.8 : -0.8) * (playoffs ? 2 : derby ? 1.75 : 1), 0, 100);
    }
  }
  for (const inj of res.injuries) {
    const p = s.players[inj.pid];
    if (!p) continue;
    const sev = inj.severity ?? rng.weighted([1, 2, 3], [65, 28, 7 * (0.6 + p.hidden.injuryProne / 100)]);
    const opts = INJURIES.filter(x => x[1] === sev);
    const [randomName, severity, lo, hi] = rng.pick(opts);
    const name = inj.name || randomName;
    const days = inj.daysOut ?? rng.int(lo, hi);
    p.injury = { name, severity, daysOut: days, gamesOut: 0 };
    if (name === CONCUSSION) { p.injury.protocol = 1; p.injury.daysOut = 8; }
    (p.injuryLog ??= []).push({ season: s.season, day: s.day, name, days });
    // Schwere Verletzungen hinterlassen bei älteren Spielern Spuren in der Athletik
    if (days >= 60 && s.season - p.born >= 27) {
      const loss = Math.min(4, 1 + (s.season - p.born - 27) * 0.3) * (days >= 150 ? 1.5 : 1);
      for (const k of ['speed', 'agility', 'vertical'] as const) p.ratings[k] = Math.max(15, Math.round((p.ratings[k] - loss * rng.range(0.5, 1)) * 1000) / 1000);
      refreshPlayer(p);
    }
    if (p.injuryLog.length > 20) p.injuryLog.shift();
    if (p.teamId && p.teamId !== s.userTeamId && days >= 14) {
      const rank = teamPlayers(s, p.teamId).filter(x => x.ovr > p.ovr).length;
      const t = s.teams[p.teamId];
      if (rank <= 1) addNews(s, { league: t.leagueId, icon: '🚑', text: `${teamName(t)} muss ${days <= 60 ? `rund ${Math.round(days / 7)} Wochen` : `rund ${Math.round(days / 30)} Monate`} auf ${p.firstName} ${p.lastName} verzichten (${name}).`, playerId: p.id, teamId: t.id });
    }
    if (p.teamId === s.userTeamId) {
      if (p.injury.protocol) {
        const prev = (p.injuryLog ?? []).filter(x => x.name === CONCUSSION).length - 1;
        addMessage(s, { from: 'Medizinische Abteilung', subject: `${p.firstName} ${p.lastName}: Gehirnerschütterung`, kind: 'injury', playerId: p.id,
          body: `${p.firstName} ${p.lastName} hat eine Gehirnerschütterung und geht ins Protokoll. Er durchläuft fünf Stufen: ${PROTOCOL_STAGES.join(' → ')}. Jede Stufe dauert mindestens einen Tag; kehren Symptome zurück, geht es eine Stufe zurück. Spielen darf er erst nach der Freigabe durch den Neurologen.${prev > 0 ? `\n\nAchtung: Es ist schon seine ${prev + 1}. Gehirnerschütterung, die Rückkehr dauert meist länger.` : ''}\n\nEine schnelle Reha gibt es hier nicht.` });
        continue;
      }
      addMessage(s, { from: 'Medizinische Abteilung', subject: `${p.firstName} ${p.lastName} verletzt`, body: `${p.firstName} ${p.lastName} hat sich verletzt: ${name}. Voraussichtliche Ausfallzeit: ${days <= 7 ? `${days} Tage` : days <= 60 ? `${Math.round(days / 7)} Wochen` : `${Math.round(days / 30)} Monate`}.${days >= 60 && s.season - p.born >= 27 ? ' Die Ärzte befürchten, dass er etwas Schnelligkeit und Sprungkraft verliert.' : ''}`, kind: 'injury', playerId: p.id });
      injuryDecision(s, p);
    }
  }
}

/** Liga-News (für alle Ligen, die Übersicht filtert). */
export function addNews(s: GameState, n: Omit<NewsItem, 'day'>) {
  // Nationale Ligen anderer Länder: nur Meister und Wechsel (sonst läuft der Feed über)
  if (quietLeague(s, n.league) && n.icon !== '🏆' && n.icon !== '✈️') return;
  (s.news ??= []).unshift({ ...n, day: s.day });
  if (s.news.length > 150) s.news.length = 150;
}

export function addMessage(s: GameState, m: Omit<Message, 'id' | 'day' | 'date' | 'read'>) {
  s.inbox.unshift({ ...m, id: `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, day: s.day, date: fmtDate(s, s.day), read: m.kind === 'game' });
  if (s.inbox.length > 200) s.inbox.length = 200;
}

// ---------- Tabellen ----------
export interface StandingRow { team: Team; w: number; l: number; pf: number; pa: number; home: [number, number]; away: [number, number]; streak: string; last10: [number, number]; gb: number; pct: number }

export function standings(s: GameState, league: LeagueId, conf?: string): StandingRow[] {
  const teams = leagueTeams(s, league).filter(t => !conf || t.conf === conf);
  const rows: Record<string, StandingRow> = {};
  for (const t of teams) rows[t.id] = { team: t, w: 0, l: 0, pf: 0, pa: 0, home: [0, 0], away: [0, 0], streak: '', last10: [0, 0], gb: 0, pct: 0 };
  const results: Record<string, boolean[]> = {};
  for (const g of s.games) {
    if (g.league !== league || !g.played || g.playoff || g.cup || !g.score) continue;
    const h = rows[g.home], a = rows[g.away];
    const hw = g.score[0] > g.score[1];
    if (h) { h.pf += g.score[0]; h.pa += g.score[1]; if (hw) { h.w++; h.home[0]++; } else { h.l++; h.home[1]++; } (results[g.home] ??= []).push(hw); }
    if (a) { a.pf += g.score[1]; a.pa += g.score[0]; if (!hw) { a.w++; a.away[0]++; } else { a.l++; a.away[1]++; } (results[g.away] ??= []).push(!hw); }
  }
  const list = Object.values(rows);
  for (const r of list) {
    const res = results[r.team.id] ?? [];
    r.pct = r.w + r.l ? r.w / (r.w + r.l) : 0;
    const l10 = res.slice(-10); r.last10 = [l10.filter(x => x).length, l10.filter(x => !x).length];
    if (res.length) { const last = res[res.length - 1]; let n = 0; for (let i = res.length - 1; i >= 0 && res[i] === last; i--) n++; r.streak = `${last ? 'W' : 'L'}${n}`; }
  }
  list.sort((a, b) => b.pct - a.pct || (b.w - a.w) || ((b.pf - b.pa) - (a.pf - a.pa)));
  const top = list[0];
  for (const r of list) r.gb = top ? ((top.w - r.w) + (r.l - top.l)) / 2 : 0;
  return list;
}

// ---------- Playoffs ----------
const ROUND_LABELS: Partial<Record<LeagueId, string[]>> = {
  NBA: ['Erste Runde', 'Conference Halbfinale', 'Conference Finals', 'NBA Finals'],
  EL: ['Playoffs', 'Final Four – Halbfinale', 'Final Four – Finale'],
  BBL: ['Viertelfinale', 'Halbfinale', 'Finale'],
};
const ROUND_BESTOF: Partial<Record<LeagueId, number[]>> = { NBA: [7, 7, 7, 7], EL: [5, 1, 1], BBL: [5, 5, 5] };
const roundLabels = (id: LeagueId) => ROUND_LABELS[id] ?? nationalDef(id)?.rounds.map(r => r[0]) ?? ['Viertelfinale', 'Halbfinale', 'Finale'];
const roundBestOf = (id: LeagueId) => ROUND_BESTOF[id] ?? nationalDef(id)?.rounds.map(r => r[1]) ?? [5, 5, 5];

/** Deterministischer Zufallswert aus Spielstand-Seed, Tag und Salz (statt Math.random) */
export function sRand(s: GameState, salt: string): number {
  let h = (s.rng ^ Math.imul(s.day + 1, 2654435761) ^ Math.imul(s.season, 40503)) >>> 0;
  for (let i = 0; i < salt.length; i++) h = Math.imul(h ^ salt.charCodeAt(i), 16777619) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13; h = Math.imul(h, 3266489909) >>> 0; h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function newSeries(lg: LeagueState, round: number, a: string, b: string, seedA: number, seedB: number, bestOf: number, label: string, conf?: string): Series {
  return { id: `${lg.id}-s${lg.champions.length}-${round}-${a}-${b}`, round, label, a, b, seedA, seedB, winsA: 0, winsB: 0, bestOf, games: [], conf };
}

function startPlayoffs(s: GameState, lg: LeagueState) {
  lg.phase = 'playoffs';
  withRosterCache(s, () => giveAwards(s, lg));
  const confs = lg.id === 'NBA' ? ['East', 'West'] : [undefined];
  const series: Series[] = [];
  const seeds: Record<string, string[]> = {};
  for (const conf of confs) {
    const st = standings(s, lg.id, conf).map(r => r.team.id);
    seeds[conf ?? 'all'] = st;
    // Play-in: 7v8, 9v10
    if (!lg.playIn) { for (const [i, j] of [[0, 7], [3, 4], [2, 5], [1, 6]]) series.push(newSeries(lg, 1, st[i], st[j], i + 1, j + 1, roundBestOf(lg.id)[0], roundLabels(lg.id)[0], conf)); continue; }
    series.push(newSeries(lg, 0, st[6], st[7], 7, 8, 1, 'Play-In 7/8', conf));
    series.push(newSeries(lg, 0, st[8], st[9], 9, 10, 1, 'Play-In 9/10', conf));
  }
  lg.playoffs = { stage: lg.playIn ? 'playin' : 'series', series, playinSeeds: seeds };
  const user = s.teams[s.userTeamId];
  if (user.leagueId === lg.id || user.domestic === lg.id) {
    const all = Object.values(seeds).flat();
    const conf = user.conf ?? 'all';
    const pos = (seeds[conf] ?? []).indexOf(user.id) + 1;
    addMessage(s, { from: 'Liga', subject: `${lg.name}: Hauptrunde beendet`, body: pos <= (lg.playIn ? 6 : 8) ? `Glückwunsch! Ihr seid als ${pos}. direkt für die Playoffs qualifiziert.` : pos <= 10 && lg.playIn ? `Ihr seid ${pos}. und müsst ins Play-In.` : `Die Saison ist für euch beendet (Platz ${pos}).`, kind: 'info' });
    void all;
  }
}

function seriesDone(se: Series) { return !!se.winner; }

function advancePlayoffs(s: GameState, lg: LeagueState, rng: Rng) {
  const po = lg.playoffs!;
  const confs = lg.id === 'NBA' ? ['East', 'West'] : [undefined];
  if (po.stage === 'playin') {
    for (const conf of confs) {
      const key = conf ?? 'all';
      const pi = po.series.filter(x => x.round === 0 && x.conf === conf);
      const s78 = pi.find(x => x.label === 'Play-In 7/8')!, s910 = pi.find(x => x.label === 'Play-In 9/10')!;
      let last = pi.find(x => x.label === 'Play-In 8');
      if (seriesDone(s78) && seriesDone(s910) && !last) {
        const loser78 = s78.winner === s78.a ? s78.b : s78.a;
        po.series.push(newSeries(lg, 0, loser78, s910.winner!, 8, 9, 1, 'Play-In 8', conf));
      }
      last = po.series.find(x => x.label === 'Play-In 8' && x.conf === conf);
      if (last && last.winner) {
        const st = po.playinSeeds![key];
        po.playinSeeds![key] = [...st.slice(0, 6), s78.winner!, last.winner];
      }
    }
    const ready = confs.every(c => po.series.some(x => x.label === 'Play-In 8' && x.conf === c && x.winner));
    if (ready) {
      po.stage = 'series';
      for (const conf of confs) {
        const sd = po.playinSeeds![conf ?? 'all'];
        const pairs = [[0, 7], [3, 4], [2, 5], [1, 6]];
        for (const [i, j] of pairs) po.series.push(newSeries(lg, 1, sd[i], sd[j], i + 1, j + 1, roundBestOf(lg.id)[0], roundLabels(lg.id)[0], conf));
      }
    }
    return;
  }
  if (po.stage !== 'series') return;
  checkSeriesWins(s, lg, roundBestOf(lg.id).length);
  const maxRound = Math.max(...po.series.map(x => x.round));
  const cur = po.series.filter(x => x.round === maxRound);
  if (!cur.every(seriesDone)) return;
  const nRounds = roundBestOf(lg.id).length;
  if (maxRound >= nRounds) {
    const fin = cur[0];
    po.stage = 'done'; po.champion = fin.winner; lg.phase = 'done';
    const champ = s.teams[fin.winner!];
    lg.champions.push({ season: s.season, team: champ.id, name: `${teamName(champ)}` });
    addNews(s, { league: lg.id, icon: '🏆', text: `${teamName(champ)} gewinnt die ${lg.name}!`, teamId: champ.id });
    finalsWon(s, lg, fin);
    if (!quietLeague(s, lg.id)) {
      const u = s.userTeamId, mine = s.teams[u].leagueId === lg.id || s.teams[u].domestic === lg.id;
      let own = '';
      if (mine) {
        const out = po.series.filter(x => x.a === u || x.b === u).sort((a, b) => b.round - a.round)[0];
        const rank = standings(s, lg.id).findIndex(r => r.team.id === u) + 1;
        own = fin.winner === u ? '\n\nIhr seid Meister! Glückwunsch an Team und Staff.'
          : out ? `\n\nEuer Weg endete in der Runde „${out.label}“ (${Math.max(out.winsA, out.winsB)}–${Math.min(out.winsA, out.winsB)} gegen ${teamShort(s.teams[out.a === u ? out.b : out.a])}).`
          : rank ? `\n\nIhr habt die Playoffs als ${rank}. der Hauptrunde verpasst.` : '';
      }
      if (fin.winner === u && s.teams[u].domestic === lg.id) { s.board.confidence = Math.min(100, s.board.confidence + 6); own += ' Der Vorstand freut sich über den nationalen Titel (Vertrauen +6 %).'; }
      addMessage(s, { from: lg.name, subject: fin.winner === u ? `Meister der ${lg.name}!` : `${teamName(champ)} ist Meister!`, body: `${teamName(champ)} gewinnt die ${lg.name}-Saison ${s.season - 1}/${String(s.season).slice(2)}.${own}`, kind: 'info' });
    }
    return;
  }
  const next = maxRound + 1;
  const label = roundLabels(lg.id)[next - 1], bo = roundBestOf(lg.id)[next - 1];
  const winnersOf = (list: Series[]) => list.map(x => ({ id: x.winner!, seed: x.winner === x.a ? x.seedA : x.seedB }));
  const mk = (a: { id: string; seed: number }, b: { id: string; seed: number }, conf?: string) => {
    const [h, l] = a.seed < b.seed || (a.seed === b.seed && winPct(s, a.id) >= winPct(s, b.id)) ? [a, b] : [b, a];
    po.series.push(newSeries(lg, next, h.id, l.id, h.seed, l.seed, bo, label, conf));
  };
  if (lg.id === 'NBA' && next === 4) {
    const w = winnersOf(cur); mk(w[0], w[1]);
  } else if (lg.id === 'NBA') {
    for (const conf of confs) {
      const w = winnersOf(cur.filter(x => x.conf === conf));
      for (let i = 0; i < w.length; i += 2) mk(w[i], w[i + 1], conf);
    }
  } else {
    const w = winnersOf(cur);
    for (let i = 0; i < w.length; i += 2) mk(w[i], w[i + 1]);
  }
}

function winPct(s: GameState, teamId: string) {
  const r = standings(s, s.teams[teamId].leagueId).find(x => x.team.id === teamId);
  return r ? r.pct : 0;
}

function homeForGame(se: Series, n: number): [string, string] {
  // n = Spielnummer ab 1; 2-2-1-1-1 (Bo7), 2-2-1 (Bo5)
  const aHome = se.bestOf === 7 ? [1, 2, 5, 7].includes(n) : se.bestOf === 5 ? [1, 2, 5].includes(n) : se.bestOf === 3 ? [1, 3].includes(n) : true;
  return aHome ? [se.a, se.b] : [se.b, se.a];
}

/** Nächstes Playoffspiel des Nutzers als Vorschau (wird erst am Spieltag angelegt). */
export function pendingPlayoffGame(s: GameState): Game | null {
  for (const lg of Object.values(s.leagues)) {
    if (lg.phase !== 'playoffs' || !lg.playoffs) continue;
    const se = lg.playoffs.series.find(x => !x.winner && (x.a === s.userTeamId || x.b === s.userTeamId));
    if (!se) continue;
    const n = se.games.length + 1;
    const last = se.games.length ? s.games.find(g => g.id === se.games[se.games.length - 1]) : undefined;
    if (last && !last.played) return null; // schon angelegt: steht als echtes Spiel im Spielplan
    const [h, a] = homeForGame(se, n);
    return { id: `next-${se.id}-${n}`, league: lg.id, day: Math.max(s.day, last ? last.day + 2 : s.day), home: h, away: a, played: false, playoff: { seriesId: se.id, label: `${se.label}${se.bestOf > 1 ? ` · Spiel ${n}` : ''}` } };
  }
  return null;
}

/** Darf heute ein Spiel dieser Serie stattfinden? (Ruhetag, keine Überschneidung mit anderen Wettbewerben) */
function seriesReady(s: GameState, lg: LeagueState, se: Series): boolean {
  const lastGame = se.games.length ? s.games.find(g => g.id === se.games[se.games.length - 1]) : undefined;
  if (lastGame && lastGame.day >= s.day - 1) return false; // Ruhetag zwischen Spielen
  // Doppelbelastung: nicht am selben Tag wie ein Spiel im anderen Wettbewerb (und möglichst nicht direkt danach)
  if (s.games.some(g => g.league !== lg.id && (g.home === se.a || g.away === se.a || g.home === se.b || g.away === se.b) && (g.day === s.day || (g.played && g.day === s.day - 1)))) return false;
  return true;
}
function createSeriesGame(s: GameState, lg: LeagueState, se: Series): Game {
  const n = se.games.length + 1;
  const [h, a] = homeForGame(se, n);
  const g: Game = { id: gameId(s, lg.id), league: lg.id, day: s.day, home: h, away: a, played: false, playoff: { seriesId: se.id, label: `${se.label}${se.bestOf > 1 ? ` · Spiel ${n}` : ''}` } };
  if (s.gamePlan?.gameId === `next-${se.id}-${n}`) s.gamePlan.gameId = g.id; // Matchplan aus der Vorschau übernehmen
  s.games.push(g); se.games.push(g.id);
  return g;
}
/** Das nächste Playoffspiel des Nutzers schon zu Tagesbeginn anlegen (ungespielt), damit es live gespielt werden kann. */
export function ensureUserPlayoffGame(s: GameState) {
  for (const lg of Object.values(s.leagues)) {
    if (lg.phase !== 'playoffs' || !lg.playoffs) continue;
    for (const se of lg.playoffs.series) {
      if (se.winner || (se.a !== s.userTeamId && se.b !== s.userTeamId)) continue;
      const last = se.games.length ? s.games.find(g => g.id === se.games[se.games.length - 1]) : undefined;
      if (last && !last.played) continue;
      if (seriesReady(s, lg, se)) createSeriesGame(s, lg, se);
    }
  }
}

function scheduleAndPlayPlayoffs(s: GameState, lg: LeagueState, rng: Rng, out: Game[]) {
  const po = lg.playoffs!;
  for (const se of po.series) {
    if (se.winner) continue;
    const lastGame = se.games.length ? s.games.find(g => g.id === se.games[se.games.length - 1]) : undefined;
    let g: Game;
    if (lastGame && !lastGame.played) { if (lastGame.day > s.day) continue; lastGame.day = s.day; g = lastGame; }
    else { if (!seriesReady(s, lg, se)) continue; g = createSeriesGame(s, lg, se); }
    playGame(s, g, rng); out.push(g);
    const aWon = (g.home === se.a) === (g.score![0] > g.score![1]);
    if (aWon) se.winsA++; else se.winsB++;
    const need = Math.ceil(se.bestOf / 2);
    if (se.winsA >= need) se.winner = se.a; else if (se.winsB >= need) se.winner = se.b;
    if (se.winner && (se.a === s.userTeamId || se.b === s.userTeamId)) {
      const won = se.winner === s.userTeamId;
      if (!won && se.bestOf > 1) { (s.rivals ??= {})[se.winner] = s.season + 1; }
      addMessage(s, { from: lg.name, subject: won ? `${se.label}: gewonnen!` : `${se.label}: ausgeschieden`, body: `${s.teams[se.a].name} ${se.winsA} – ${se.winsB} ${s.teams[se.b].name}`, kind: 'game' });
    }
  }
}

// ---------- Ein Tag ----------
export interface DayReport { day: number; games: Game[]; userGame?: Game }

export function advanceDay(s: GameState): DayReport {
  const rng = new Rng(s.rng);
  const out: Game[] = [];
  for (const lg of Object.values(s.leagues)) {
    if (lg.phase === 'pre' && s.games.some(g => g.league === lg.id && !g.playoff && !g.cup && g.day <= s.day)) lg.phase = 'regular';
  }
  // Reguläre Spiele
  withRosterCache(s, () => {
    for (const g of s.games) {
      if (g.day !== s.day || g.played || g.playoff) continue;
      playGame(s, g, rng); out.push(g);
    }
  });
  cupTick(s, rng);
  euroTick(s, rng);
  natCupTick(s, rng);
  domesticLoad(s, rng);
  // Phasenwechsel / Playoffs
  for (const lg of Object.values(s.leagues)) {
    if (lg.phase === 'regular' && !s.games.some(g => g.league === lg.id && !g.played && !g.playoff && !g.cup)) {
      startPlayoffs(s, lg); pressBeforeSeries(s);
      continue; // Playoffs starten am nächsten Tag
    }
    if (lg.phase === 'playoffs') {
      withRosterCache(s, () => scheduleAndPlayPlayoffs(s, lg, rng, out));
      advancePlayoffs(s, lg, rng);
      pressBeforeSeries(s);
    }
  }
  // Tägliche Erholung, Verletzungen
  dailyUpdate(s);
  dailyAI(s, rng);
  deadlineTick(s, rng);
  buyoutTick(s, rng);
  waiverTick(s);
  tenDayTick(s);
  if (s.leagues[s.teams[s.userTeamId].leagueId].phase === 'regular') aiOffers(s, rng);
  socialDaily(s);
  dailyEvents(s, rng);
  if (s.day % 7 === 0) { weeklyTraining(s, rng); weeklyFarm(s); weeklyPoach(s, rng); weeklyMentoring(s); contractYearTick(s); checkPromises(s); minutesMorale(s); weeklyEvents(s, rng); socialWeekly(s, rng); weeklyRumors(s, rng); checkAchievements(s); checkShortlist(s); }
  processScouting(s, (subject, body, pid) => addMessage(s, { from: 'Scouting', subject, body, kind: 'scout', playerId: pid }));
  missionTick(s);
  combineTick(s);
  if (s.day % 30 === 0) { withRosterCache(s, () => monthlyFinances(s)); monthlyReport(s); playerOfMonth(s); }
  if (s.phase !== 'offseason') { if (s.day === dayOfDate(s, s.season, 2, 15)) allStarGame(s, 'NBA'); if (s.day === dayOfDate(s, s.season, 1, 17)) allStarGame(s, 'BBL'); }
  {
    const ul = s.teams[s.userTeamId].leagueId, dl = deadlineDay(s, ul);
    if (s.phase !== 'offseason' && s.day === dl - 7) addMessage(s, { from: 'Liga', subject: 'Trade-Deadline in einer Woche', body: `Bis ${fmtDate(s, dl)} sind Trades noch möglich. In dieser letzten Woche fragen andere Klubs deutlich öfter nach deinen Spielern. Danach nur noch Free Agents bis zur Offseason.`, kind: 'transfer', action: { label: 'Zum Trade-Markt', route: '#/market/trade' } });
    if (s.phase !== 'offseason' && s.day === dl + 1) { for (const o of s.offers) if (o.status === 'open') o.status = 'rejected'; addMessage(s, { from: 'Liga', subject: 'Die Trade-Deadline ist vorbei', body: `Bis zur Offseason sind keine Trades mehr möglich. Free Agents können weiter verpflichtet werden.\n\n${seasonDeals(s, ul).length} Trades gab es in dieser Saison in deiner Liga.`, kind: 'transfer', action: { label: 'Alle Deals mit Noten', route: '#/deadline' } }); }
  }
  const userGame = out.find(g => g.home === s.userTeamId || g.away === s.userTeamId);
  if (userGame) userGameMessage(s, userGame);
  s.day++;
  s.rng = rng.state;
  ensureUserPlayoffGame(s);
  if (s.phase === 'preseason' && Object.values(s.leagues).some(l => l.phase !== 'pre')) s.phase = 'season';
  return { day: s.day - 1, games: out, userGame };
}

/** Nationale Liga der EuroLeague-Clubs, die nicht simuliert wird (z. B. Liga ACB): am Wochenende ein Spiel als Belastung
 *  (Müdigkeit, kleines Verletzungsrisiko). Gute Coaches schonen die Stars dabei etwas. */
function domesticLoad(s: GameState, rng: Rng) {
  const wd = (2 + s.day) % 7; // 0 = Sonntag (Start 15.09.2026 = Dienstag)
  if (wd !== 6 && wd !== 0) return;
  const el = s.leagues.EL; if (!el || (el.phase !== 'regular' && el.phase !== 'playoffs')) return;
  const MIN = [30, 28, 26, 24, 22, 18, 14, 10];
  for (const t of Object.values(s.teams)) {
    if (!t.natLeague || t.leagueId !== 'EL' || t.domestic) continue;
    const games = s.games.filter(g => (g.home === t.id || g.away === t.id) && Math.abs(g.day - s.day) <= 1);
    if (games.length) continue; // EL-Spiel heute/gestern/morgen: Liga-Spiel liegt am anderen Wochenendtag
    if (wd === 0 && !s.games.some(g => (g.home === t.id || g.away === t.id) && Math.abs(g.day - (s.day - 1)) <= 1)) continue; // Samstag war frei: dort wurde gespielt
    const ps = teamPlayers(s, t.id).filter(p => !p.youth && !(p.injury && p.injury.daysOut > 0)).sort((a, b) => b.ovr - a.ovr).slice(0, 8);
    ps.forEach((p, i) => {
      p.fitness = Math.max(40, p.fitness - MIN[i] * 0.33 * (i < 3 ? 0.85 : 1));
      if (rng.chance(0.0025 * (0.5 + p.hidden.injuryProne / 100))) {
        const days = rng.int(5, 21);
        p.injury = { name: 'Blessur (nationale Liga)', severity: 1, daysOut: days, gamesOut: 0 };
        if (t.id === s.userTeamId) addMessage(s, { from: 'Medizinische Abteilung', subject: `${p.firstName} ${p.lastName} verletzt (${t.natLeague})`, body: `Im Ligaspiel der ${t.natLeague} hat sich ${p.firstName} ${p.lastName} verletzt. Ausfall etwa ${Math.round(days / 7)} Woche(n).`, kind: 'injury', playerId: p.id });
      }
    });
  }
}

function dailyUpdate(s: GameState) {
  const inSeasonNow = s.phase !== 'offseason' && Object.values(s.leagues).some(l => l.phase === 'regular' || l.phase === 'playoffs');
  const medical = Object.values(s.coaches).find(c => c.teamId === s.userTeamId && c.role === 'medical');
  for (const p of Object.values(s.players)) {
    const med = (p.teamId === s.userTeamId && medical ? 1 + (medical.rating - 50) / 250 : 1) + facBonus(p.teamId ? s.teams[p.teamId] : undefined, 'medical') * 0.04;
    p.fitness = clamp(p.fitness + 6.5 * med - (inSeasonNow ? trainingDrain(s, p) : 0), 0, inSeasonNow ? Math.max(p.fitness, fitnessCap(s, p)) : 100);
    if (p.injury?.protocol) {
      // Gehirnerschütterungs-Protokoll: stufenweise Rückkehr, Rückschläge möglich, Freigabe erst nach Stufe 5
      const st = p.injury.protocol;
      const conc = (p.injuryLog ?? []).filter(x => x.name === CONCUSSION).length;
      const pass = clamp(0.45 + (med - 1) * 1.5 - (conc - 1) * 0.08, 0.2, 0.7);
      const r = sRand(s, p.id + 'cp' + st);
      if (st >= 2 && r > 0.93) {
        p.injury.protocol = st - 1;
        if (p.teamId === s.userTeamId) addMessage(s, { from: 'Medizinische Abteilung', subject: `Rückschlag bei ${p.firstName} ${p.lastName}`, kind: 'injury', playerId: p.id, body: `Die Symptome sind zurück. Zurück auf Stufe ${st - 1}/5 (${PROTOCOL_STAGES[st - 2]}).` });
      } else if (r < pass) p.injury.protocol = st + 1;
      if (p.injury.protocol > 5) {
        if (p.teamId === s.userTeamId) addMessage(s, { from: 'Medizinische Abteilung', subject: `${p.firstName} ${p.lastName} freigegeben`, kind: 'injury', playerId: p.id, body: `Der Neurologe hat ${p.lastName} nach dem Gehirnerschütterungs-Protokoll freigegeben. Er steht wieder zur Verfügung.` });
        p.injury = null;
      } else p.injury.daysOut = Math.max(1, Math.round((6 - p.injury.protocol) * 1.6));
    } else if (p.injury) {
      p.injury.daysOut -= med;
      if (p.injury.daysOut <= -3) {
        // Rückfall nach zu schneller Reha
        if (p.injury.relapse && sRand(s, p.id + 'rel') < p.injury.relapse) {
          const d = 14 + Math.round(sRand(s, p.id + 'reld') * 20);
          if (p.teamId === s.userTeamId) addMessage(s, { from: 'Medizinische Abteilung', subject: `Rückfall bei ${p.firstName} ${p.lastName}`, body: `Die schnelle Reha hat nicht gehalten: ${p.injury.name} ist wieder aufgebrochen. Neue Ausfallzeit etwa ${Math.round(d / 7)} Wochen.`, kind: 'injury', playerId: p.id });
          p.injury = { ...p.injury, daysOut: d, relapse: 0 };
          continue;
        }
        if (p.teamId === s.userTeamId) addMessage(s, { from: 'Medizinische Abteilung', subject: `${p.firstName} ${p.lastName} wieder fit`, body: `${p.firstName} ${p.lastName} hat die Verletzung (${p.injury.name}) auskuriert.`, kind: 'injury', playerId: p.id });
        p.injury = null;
      }
    }
    // Moral pendelt langsam zum Normalwert
    p.morale += (65 - p.morale) * 0.01;
  }
}

function userGameMessage(s: GameState, g: Game) {
  const home = g.home === s.userTeamId;
  const my = home ? g.score![0] : g.score![1], opp = home ? g.score![1] : g.score![0];
  const oppT = s.teams[home ? g.away : g.home];
  const won = my > opp;
  const key = `${s.userTeamId}|${oppT.id}`;
  if (!g.friendly) { const h = ((s.h2h ??= {})[key] ??= [0, 0]); h[won ? 0 : 1]++; }
  addMessage(s, {
    from: 'Spielbericht', subject: `${won ? 'Sieg' : 'Niederlage'} ${home ? 'gegen' : 'bei'} ${teamName(oppT)} (${my}:${opp}${g.ot ? ` n.V.` : ''})`,
    body: gameReportBody(s, g, home), kind: 'game',
    action: { label: 'Spielbericht', route: `#/game/${g.id}` },
  });
}

/** Kurzbericht für den Posteingang: Viertel, beste Spieler beider Teams, Topscorer, Bilanz und nächstes Spiel. */
function gameReportBody(s: GameState, g: Game, home: boolean): string {
  const me = home ? 0 : 1;
  const oppT = s.teams[home ? g.away : g.home];
  const lines: string[] = [];
  if (g.playoff || g.cup) lines.push(g.playoff ? g.playoff.label : g.cup!);
  const st = s.stored[g.id];
  if (st?.quarters?.[me]?.length) lines.push(`Viertel: ${st.quarters[me].map((v, i) => `${v}:${st.quarters[1 - me][i] ?? 0}`).join(', ')}`);
  lines.push(`Bester Spieler bei uns: ${g.top![me]}.`, `Bester Spieler bei ${teamShort(oppT)}: ${g.top![1 - me]}.`);
  if (st) {
    const b = st.box[me];
    const ts = [...b].sort((x, y) => y.pts - x.pts)[0];
    const fgm = b.reduce((a, x) => a + x.fgm, 0), fga = b.reduce((a, x) => a + x.fga, 0), tpm = b.reduce((a, x) => a + x.tpm, 0), tpa = b.reduce((a, x) => a + x.tpa, 0);
    if (ts) lines.push(`${g.top![me].startsWith(ts.name + ' ') ? '' : `Topscorer: ${ts.name} (${ts.pts}). `}Wurfquote ${fga ? Math.round(fgm / fga * 100) : 0} %, Dreier ${tpm}/${tpa}.`);
  }
  const nx = nextUserGame(s);
  if (nx) { const h = nx.home === s.userTeamId; lines.push(`Nächstes Spiel: ${fmtDate(s, nx.day, { weekday: 'short', day: 'numeric', month: 'short' })} ${h ? 'gegen' : 'bei'} ${teamName(s.teams[h ? nx.away : nx.home])}.`); }
  return lines.join('\n');
}

/** Nächster Spieltag des eigenen Teams (oder null). */
export function nextUserGame(s: GameState): Game | null {
  let best: Game | null = null;
  for (const g of s.games) if (!g.played && g.day >= s.day && (g.home === s.userTeamId || g.away === s.userTeamId) && (!best || g.day < best.day)) best = g;
  return best;
}

export function allLeaguesDone(s: GameState) {
  return Object.values(s.leagues).every(l => l.phase === 'done');
}

/** Ist die Saison für das eigene Team vorbei (nicht in Playoffs oder ausgeschieden)? */
export function userSeasonOver(s: GameState): boolean {
  const u = s.userTeamId;
  const lg = s.leagues[s.teams[u].leagueId];
  if (lg.phase === 'pre' || lg.phase === 'regular') return false;
  if (lg.phase === 'done') return true;
  const po = lg.playoffs!;
  const seeds = po.playinSeeds?.[s.teams[u].conf ?? 'all'] ?? [];
  if (po.stage === 'playin' && (seeds.indexOf(u) < 0 || seeds.indexOf(u) >= 10)) return true;
  if (po.stage === 'playin' && seeds.indexOf(u) >= 0 && seeds.indexOf(u) < 10) {
    return po.series.some(x => x.winner && x.winner !== u && (x.a === u || x.b === u) && x.label !== 'Play-In 7/8');
  }
  if (!po.series.some(x => x.round >= 1 && (x.a === u || x.b === u))) return po.stage !== 'playin';
  return po.series.some(x => x.winner && x.winner !== u && (x.a === u || x.b === u) && x.round >= 1);
}

/** Spielzeit-Zufriedenheit: Spieler erwarten Minuten passend zu ihrem Rang im Kader. */
function minutesMorale(s: GameState) {
  const lg = s.leagues[s.teams[s.userTeamId].leagueId];
  if (lg.phase !== 'regular') return;
  const ps = Object.values(s.players).filter(p => p.teamId === s.userTeamId && !p.youth).sort((a, b) => b.ovr - a.ovr);
  const hc = headCoach(s, s.userTeamId);
  const mm = hc ? (hc.manMgmt - 50) / 60 : -0.3; // Menschenführung des Head Coaches
  ps.forEach(p => {
    p.morale = clamp(p.morale + mm, 0, 100);
    const st = p.stats.find(x => x.season === s.season && !x.playoffs && x.teamId === p.teamId);
    if (!st || st.s.gp < 5) return;
    const mpg = st.s.min / st.s.gp;
    const exp = ROLE_MIN[roleOf(s, p)];
    const diff = mpg - exp;
    if (diff < -7) { p.morale = clamp(p.morale - (1 + p.hidden.ego / 50), 0, 100); p.mood = 'Unzufrieden mit der Spielzeit'; }
    else if (diff > 4) p.morale = clamp(p.morale + 0.8, 0, 100);
    if (p.morale < 25 && !p.promises.length && sRand(s, p.id + 'talk') < 0.25) {
      addMessage(s, { from: `${p.firstName} ${p.lastName}`, subject: 'Ich will mit Ihnen reden', body: `${p.lastName} ist unzufrieden (${p.mood ?? 'schlechte Stimmung'}) und möchte ein Gespräch.`, kind: 'player', playerId: p.id, action: { label: 'Gespräch führen', route: `#/chat/${p.id}` } });
    }
  });
}

// ---------- Auszeichnungen ----------
/** Kandidaten und Wertungen für die Saison-Auszeichnungen (auch für das laufende Award-Rennen). */
export function awardRows(s: GameState, lg: LeagueState, minFrac = 0.6) {
  const st = standings(s, lg.id);
  const winPct: Record<string, number> = {}; for (const r of st) winPct[r.team.id] = r.pct;
  const rows = Object.values(s.players).map(p => {
    const x = p.stats.filter(z => z.season === s.season && z.league === lg.id && !z.playoffs);
    if (!x.length) return null;
    const t = { gp: 0, gs: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fga: 0, fta: 0, pm: 0 };
    for (const z of x) { t.gp += z.s.gp; t.gs += z.s.gs; t.min += z.s.min; t.pts += z.s.pts; t.reb += z.s.orb + z.s.drb; t.ast += z.s.ast; t.stl += z.s.stl; t.blk += z.s.blk; t.tov += z.s.tov; t.fga += z.s.fga; t.fta += z.s.fta; t.pm += z.s.pm; }
    const g = Math.max(1, t.gp);
    const team = x[x.length - 1].teamId;
    const eff = (t.pts + t.reb + t.ast + t.stl + t.blk - (t.fga * 0.45) - t.tov - t.fta * 0.2) / g;
    return { p, team, gp: t.gp, gs: t.gs, mpg: t.min / g, ppg: t.pts / g, rpg: t.reb / g, apg: t.ast / g, spg: t.stl / g, bpg: t.blk / g, pm: t.pm / g, eff };
  }).filter((r): r is NonNullable<typeof r> => !!r && r.gp >= lg.games * minFrac);
  return { rows, winPct };
}
export type AwardRow = ReturnType<typeof awardRows>['rows'][number];
export const AWARD_SCORE = {
  mvp: (r: AwardRow, w: Record<string, number>) => r.eff + (w[r.team] ?? 0.5) * 12,
  dpoy: (r: AwardRow) => r.spg * 2 + r.bpg * 2.5 + r.rpg * 0.25 + (Math.max(r.p.ratings.perD, r.p.ratings.intD) - 60) * 0.12 + Math.min(r.p.ratings.perD, r.p.ratings.intD) * 0.03,
  roy: (r: AwardRow) => r.eff,
  sixth: (r: AwardRow) => r.eff,
};
export const isRookie = (s: GameState, r: AwardRow) => r.p.stats.every(z => z.season >= s.season) && (!!r.p.contract?.rookie || s.season - r.p.born <= 20);
export const isSixth = (r: AwardRow) => r.gs < r.gp * 0.35;

export function giveAwards(s: GameState, lg: LeagueState) {
  s.awards ??= [];
  if (s.awards.some(a => a.season === s.season && a.league === lg.id && a.award === 'MVP')) return;
  const { rows, winPct } = awardRows(s, lg);
  if (!rows.length) return;
  const line = (r: typeof rows[0]) => `${dec(r.ppg, 1)} Pkt, ${dec(r.rpg, 1)} Reb, ${dec(r.apg, 1)} Ast`;
  const give = (award: string, r: typeof rows[0] | undefined) => {
    if (!r) return;
    s.awards!.push({ season: s.season, league: lg.id, award, playerId: r.p.id, name: `${r.p.firstName} ${r.p.lastName}`, teamId: r.team, line: line(r) });
    if (r.p.teamId === s.userTeamId) { r.p.morale = clamp(r.p.morale + 10, 0, 100); r.p.mood = `${award} gewonnen`; }
  };
  const best = (f: (r: typeof rows[0]) => number, filter: (r: typeof rows[0]) => boolean = () => true) => rows.filter(filter).sort((a, b) => f(b) - f(a))[0];
  const mvp = best(r => AWARD_SCORE.mvp(r, winPct));
  give('MVP', mvp);
  give('Defensive Player of the Year', best(AWARD_SCORE.dpoy));
  give('Rookie of the Year', best(AWARD_SCORE.roy, r => isRookie(s, r)));
  give('Sixth Man of the Year', best(AWARD_SCORE.sixth, isSixth));
  // Most Improved: größter OVR-Sprung seit Saisonbeginn (plus etwas Produktion), keine Rookies
  const gain = (r: typeof rows[0]) => { const h = r.p.history.find(x => x.season === s.season); return h ? r.p.ovr - h.ovr : 0; };
  const mip = best(r => gain(r) * 2 + r.eff * 0.15, r => !isRookie(s, r) && gain(r) >= 3);
  give('Most Improved Player', mip);
  // Coach of the Year: Head Coach des Teams, das seine Kaderstärke am deutlichsten übertrifft
  {
    const ts = leagueTeams(s, lg.id).sort((a, b) => teamStrength(s, b.id) - teamStrength(s, a.id));
    const n = ts.length;
    const over = ts.map((t, i) => ({ t, d: (winPct[t.id] ?? 0.5) - (0.75 - 0.5 * i / Math.max(1, n - 1)) })).sort((a, b) => b.d - a.d)[0];
    const hc = over && headCoach(s, over.t.id);
    if (hc && over.d > 0.05) {
      s.awards!.push({ season: s.season, league: lg.id, award: 'Coach of the Year', playerId: '', name: hc.name, teamId: over.t.id, line: `${Math.round((winPct[over.t.id] ?? 0) * 100)} % Siege, Kaderrang ${ts.indexOf(over.t) + 1} von ${n}` });
      if (over.t.id === s.userTeamId) { s.board.confidence = clamp(s.board.confidence + 5, 0, 100); addMessage(s, { from: 'Vorstand', subject: `${hc.name} ist Coach of the Year`, body: `Euer Head Coach ${hc.name} wird ausgezeichnet: Mit Kaderrang ${ts.indexOf(over.t) + 1} von ${n} habt ihr ${Math.round((winPct[over.t.id] ?? 0) * 100)} % der Spiele gewonnen. Das fällt auch auf dich als GM zurück (Vorstandsvertrauen +5).`, kind: 'board' }); }
    }
  }
  const team1 = rows.filter(r => r !== mvp).sort((a, b) => b.eff + (winPct[b.team] ?? 0.5) * 6 - (a.eff + (winPct[a.team] ?? 0.5) * 6)).slice(0, 4);
  for (const r of [mvp, ...team1]) give(`All-${lg.name} First Team`, r);
  const ua = s.awards.filter(a => a.season === s.season && a.league === lg.id && !a.award.startsWith('All-'));
  // Trikot-König: meistverkauftes Trikot der Saison (keine offizielle Auszeichnung, nur Meldung)
  const jk = leagueJerseyTop(s, lg.id, 1)[0];
  const jkLine = jk ? `\n\nMeistverkauftes Trikot: ${jk.p.firstName} ${jk.p.lastName} (#${jk.p.jersey}, ${jk.team.abbr}) – ${jk.units.toLocaleString('de-DE')} Stück` : '';
  if (jk) addNews(s, { league: lg.id, icon: '👕', text: `Trikot-König der Saison: ${jk.p.firstName} ${jk.p.lastName} (${jk.team.abbr}) mit ${jk.units.toLocaleString('de-DE')} verkauften Trikots.`, playerId: jk.p.id, teamId: jk.team.id });
  if (jk && jk.p.teamId === s.userTeamId) jk.p.morale = clamp(jk.p.morale + 3, 0, 100);
  if (s.teams[s.userTeamId].leagueId === lg.id || s.teams[s.userTeamId].domestic === lg.id) addMessage(s, { from: lg.name, subject: `${lg.name}: Auszeichnungen ${s.season - 1}/${String(s.season).slice(2)}`, body: ua.map(a => `${a.award}: ${a.name} (${s.teams[a.teamId]?.abbr}) – ${a.line}`).join('\n') + jkLine, kind: 'info', action: { label: 'Historie', route: '#/history' } });
}

/** Vorschau: Siegchance des Heimteams per Schnell-Simulation (ohne den Spielstand zu verändern). */
export function previewOdds(s: GameState, g: Game, n = 100): { pHome: number; avg: [number, number] } {
  const lg = s.leagues[g.league];
  const home = s.teams[g.home], away = s.teams[g.away];
  const rng = new Rng(1234 + g.day * 7 + s.season);
  const A = { team: withPlan(s, home, g), players: activeRoster(s, home.id, g), coach: gameCoach(s, home.id), chem: teamChemistry(s, home.id).chem, travel: travelInfo(s, g, home.id).pen };
  const B = { team: withPlan(s, away, g), players: activeRoster(s, away.id, g), coach: gameCoach(s, away.id), chem: teamChemistry(s, away.id).chem, travel: travelInfo(s, g, away.id).pen };
  let w = 0, ph = 0, pa = 0;
  for (let i = 0; i < n; i++) {
    const r = simulateGame(A, B, { rules: RULES[lg.ruleset], style: styleFor(lg.id, lg.ruleset), ctx: lg.ctx, actAdj: leagueAdj(s, g.league), rng, record: false, neutral: isNeutral(g) });
    if (r.score[0] > r.score[1]) w++;
    ph += r.score[0]; pa += r.score[1];
  }
  return { pHome: w / n, avg: [ph / n, pa / n] };
}

/** All-Star-Auswahl (NBA Mitte Februar, BBL Mitte Januar): die besten Spieler nach Game Score, NBA je Conference 12. */
export function allStarGame(s: GameState, lgId: LeagueId) {
  s.awards ??= [];
  if (s.awards.some(a => a.season === s.season && a.league === lgId && a.award === 'All-Star')) return;
  const rows = Object.values(s.players).filter(p => p.teamId && (s.teams[p.teamId].leagueId === lgId || s.teams[p.teamId].domestic === lgId)).map(p => {
    const x = p.stats.find(z => z.season === s.season && z.league === lgId && !z.playoffs && z.teamId === p.teamId);
    if (!x || x.s.gp < 10) return null;
    return { p, gs: gameScore(x.s) / x.s.gp, line: `${dec((x.s.pts / x.s.gp), 1)} Pkt, ${dec(((x.s.orb + x.s.drb) / x.s.gp), 1)} Reb, ${dec((x.s.ast / x.s.gp), 1)} Ast` };
  }).filter((r): r is NonNullable<typeof r> => !!r).sort((a, b) => b.gs - a.gs);
  const groups = lgId === 'NBA' ? ['East', 'West'].map(c => rows.filter(r => s.teams[r.p.teamId!].conf === c).slice(0, 12)) : [rows.slice(0, 20)];
  const picked = groups.flat();
  for (const r of picked) s.awards.push({ season: s.season, league: lgId, award: 'All-Star', playerId: r.p.id, name: `${r.p.firstName} ${r.p.lastName}`, teamId: r.p.teamId!, line: r.line });
  const mine = picked.filter(r => r.p.teamId === s.userTeamId);
  if (lgId === s.teams[s.userTeamId].leagueId) {
    const mvp = picked[Math.floor(sRand(s, 'asg' + lgId) * Math.min(5, picked.length))];
    addMessage(s, { from: 'Liga', subject: mine.length ? `All-Star: ${mine.map(r => r.p.lastName).join(', ')}` : 'All-Star-Wochenende', kind: 'info',
      body: `${mine.length ? `Aus deinem Team dabei: ${mine.map(r => `${r.p.firstName} ${r.p.lastName} (${r.line})`).join('; ')}.\n\n` : 'Diesmal ist niemand aus deinem Team dabei.\n\n'}${lgId === 'NBA' ? groups.map((g, i) => `${i ? 'West' : 'East'}: ${g.map(r => r.p.lastName).join(', ')}`).join('\n') : picked.map(r => r.p.lastName).join(', ')}\n\nAll-Star-MVP: ${mvp ? `${mvp.p.firstName} ${mvp.p.lastName}` : '–'}.` });
    for (const r of mine) r.p.morale = clamp(r.p.morale + 6, 0, 100);
  }
}

/** Monatsbericht des Co-Trainers: Bilanz, bester Spieler, Entwicklung, Finanzen. */
export function monthlyReport(s: GameState) {
  const team = s.teams[s.userTeamId];
  const lg = s.leagues[team.leagueId];
  if (lg.phase !== 'regular' && lg.phase !== 'playoffs') return;
  const from = s.day - 30;
  const games = s.games.filter(g => g.played && g.day > from && (g.home === team.id || g.away === team.id));
  if (!games.length) return;
  const w = games.filter(g => (g.home === team.id) === (g.score![0] > g.score![1])).length;
  const tally: Record<string, { gs: number; n: number; pts: number }> = {};
  for (const g of games) {
    const st = s.stored[g.id]; if (!st) continue;
    const side = g.home === team.id ? 0 : 1;
    for (const b of st.box[side]) { if (!b.sec) continue; const t = (tally[b.id] ??= { gs: 0, n: 0, pts: 0 }); t.gs += gameScore(b); t.n++; t.pts += b.pts; }
  }
  const best = Object.entries(tally).filter(([, t]) => t.n >= Math.min(3, games.length)).sort((a, b) => b[1].gs / b[1].n - a[1].gs / a[1].n)[0];
  const bp = best ? s.players[best[0]] : null;
  const ps = teamPlayers(s, team.id);
  const dev = ps.map(p => { const h = p.history.find(x => x.season === s.season); return { p, d: h ? p.ovr - h.ovr : 0 }; }).sort((a, b) => b.d - a.d)[0];
  const coach = Object.values(s.coaches).find(c => c.teamId === team.id && c.role === 'assistant') ?? headCoach(s, team.id);
  const mood = w / games.length >= 0.65 ? 'Ein starker Monat!' : w / games.length >= 0.45 ? 'Ein durchwachsener Monat.' : 'Ein schwieriger Monat – wir müssen reagieren.';
  addMessage(s, { from: coach ? coach.name : 'Co-Trainer', subject: `Monatsbericht: ${w}–${games.length - w}`, kind: 'staff',
    body: `${mood}\n\nBilanz im letzten Monat: ${w} Siege, ${games.length - w} Niederlagen.${bp ? `\nSpieler des Monats: ${bp.firstName} ${bp.lastName} (${dec((best![1].pts / best![1].n), 1)} Punkte im Schnitt).` : ''}${dev && dev.d > 0 ? `\nGrößter Fortschritt seit Saisonstart: ${dev.p.firstName} ${dev.p.lastName} (+${dev.d} OVR).` : ''}\nFan-Stimmung: ${Math.round(team.fanMood)}% · Vorstand: ${s.board.confidence}%.` });
}
