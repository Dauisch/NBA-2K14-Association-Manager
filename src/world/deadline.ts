import { teamName } from './state';
// Trade-Deadline-Tag: Protokoll aller Trades der Saison mit Noten, Käufer/Verkäufer-Deals rund um die Deadline.
import type { Player, LeagueId } from '../engine/types';
import type { Rng } from '../engine/rng';
import type { GameState } from './state';
import { teamPlayers, fmtDate, fmtMoney } from './state';
import { tradeValue, transferFee, deadlineDay, tradesClosed, pickValue } from './transfers';
import { freeJersey } from './manage';
import { addMessage, addNews, standings } from './season';

export interface DealPlayer { id: string; name: string; pos: string; ovr: number; age: number }
export interface DealSide { team: string; gets: DealPlayer[]; picks?: number; fee?: number; grade: string }
export interface Deal { season: number; day: number; league: LeagueId; a: DealSide; b: DealSide; user?: boolean; kind: 'tausch' | 'kauf' }

/** Rolle eines Teams in der Tabelle: oben = Käufer (will jetzt gewinnen), unten = Verkäufer (baut um). */
export function teamMode(s: GameState, teamId: string, table?: string[]): 'buyer' | 'seller' | 'mid' {
  const lg = s.teams[teamId].leagueId;
  const ids = table ?? standings(s, lg).map(r => r.team.id);
  const i = ids.indexOf(teamId), n = ids.length;
  if (i < 0) return 'mid';
  return i < n / 3 ? 'buyer' : i >= n * 2 / 3 ? 'seller' : 'mid';
}

const snap = (s: GameState, p: Player): DealPlayer => ({ id: p.id, name: `${p.firstName} ${p.lastName}`, pos: p.pos, ovr: p.ovr, age: s.season - p.born });

/** Wert aus Sicht eines Teams: Käufer wollen fertige Spieler, Verkäufer junge mit Potenzial. */
function valueFor(s: GameState, mode: string, p: DealPlayer): number {
  const pl = s.players[p.id];
  const v = pl ? tradeValue(pl, s.season) : p.ovr;
  if (mode === 'buyer') return v * (p.age >= 27 ? 1.15 : p.age <= 23 ? 0.85 : 1);
  if (mode === 'seller') return v * (p.age <= 24 ? 1.2 : p.age >= 30 ? 0.7 : 1);
  return v;
}
const feeValue = (league: LeagueId, fee: number) => fee / (league === 'NBA' ? 400000 : league === 'EL' ? 150000 : 40000);
const pv = (r?: (1 | 2)[]) => (r ?? []).reduce((x, k) => x + pickValue(k), 0);

export function gradeOf(ratio: number): string {
  return ratio >= 1.3 ? 'A' : ratio >= 1.12 ? 'B+' : ratio >= 0.95 ? 'B' : ratio >= 0.82 ? 'C' : ratio >= 0.68 ? 'D' : 'F';
}

/** Trade ins Protokoll schreiben; a bekommt aGets, b bekommt bGets. fee: a zahlt an b. */
export function recordDeal(s: GameState, league: LeagueId, a: string, aGets: Player[], b: string, bGets: Player[], o: { fee?: number; aPicks?: (1 | 2)[]; bPicks?: (1 | 2)[]; user?: boolean } = {}) {
  const table = standings(s, s.teams[a].leagueId).map(r => r.team.id);
  const ma = teamMode(s, a, table), mb = s.teams[b].leagueId === s.teams[a].leagueId ? teamMode(s, b, table) : teamMode(s, b);
  const ga = aGets.map(p => snap(s, p)), gb = bGets.map(p => snap(s, p));
  const fee = o.fee ?? 0;
  // Ablöse in Tauschwert umrechnen: am Marktpreis der Spieler, die der Zahler bekommt (sonst pauschal je Liga)
  const payerGets = fee > 0 ? aGets : bGets;
  const tf = payerGets.reduce((x, p) => x + transferFee(s, p), 0), tv = payerGets.reduce((x, p) => x + tradeValue(p, s.season), 0);
  const fv = tf > 0 ? Math.abs(fee) * tv / tf : feeValue(league, Math.abs(fee));
  const sum = (mode: string, ps: DealPlayer[]) => ps.reduce((x, p) => x + valueFor(s, mode, p), 0);
  const aIn = sum(ma, ga) + pv(o.aPicks) + (fee < 0 ? fv : 0), aOut = sum(ma, gb) + pv(o.bPicks) + (fee > 0 ? fv : 0);
  const bIn = sum(mb, gb) + pv(o.bPicks) + (fee > 0 ? fv : 0), bOut = sum(mb, ga) + pv(o.aPicks) + (fee < 0 ? fv : 0);
  const r = (i: number, x: number) => (i + 1) / (x + 1);
  const d: Deal = {
    season: s.season, day: s.day, league, user: o.user, kind: ga.length && gb.length ? 'tausch' : 'kauf',
    a: { team: a, gets: ga, picks: o.aPicks?.length || undefined, fee: fee < 0 ? -fee : undefined, grade: gradeOf(r(aIn, aOut)) },
    b: { team: b, gets: gb, picks: o.bPicks?.length || undefined, fee: fee > 0 ? fee : undefined, grade: gradeOf(r(bIn, bOut)) },
  };
  (s.deals ??= []).unshift(d);
  s.deals = s.deals.filter(x => x.season >= s.season - 1).slice(0, 120);
  return d;
}

/** Käufer holt einen Routinier vom Verkäufer: Tausch gegen ein Talent oder (Europa) gegen Ablöse. */
export function deadlineDeal(s: GameState, rng: Rng, league: LeagueId): Deal | null {
  if (tradesClosed(s, league) || s.leagues[league]?.phase !== 'regular') return null;
  const table = standings(s, league).map(r => r.team.id).filter(id => id !== s.userTeamId);
  if (table.length < 6) return null;
  const n = table.length;
  const buyer = rng.pick(table.slice(0, Math.ceil(n / 3))), seller = rng.pick(table.slice(Math.floor(n * 2 / 3)));
  const sp = teamPlayers(s, seller).filter(p => !p.youth && !p.loan && !(p.injury && p.injury.daysOut > 10));
  const bp = teamPlayers(s, buyer).filter(p => !p.youth && !p.loan);
  if (sp.length < 9 || bp.length < 9) return null;
  const vets = sp.filter(p => s.season - p.born >= 27).sort((x, y) => y.ovr - x.ovr).slice(0, 3);
  if (!vets.length) return null;
  const vet = rng.pick(vets);
  const v = tradeValue(vet, s.season);
  const B = s.teams[buyer], S = s.teams[seller];
  if (league !== 'NBA' && rng.chance(0.5)) {
    const fee = Math.round(transferFee(s, vet) * rng.range(0.9, 1.25) / 10000) * 10000;
    if (B.finances.cash < fee) return null;
    move(s, rng, vet, buyer);
    B.finances.cash -= fee; S.finances.cash += fee;
    const d = recordDeal(s, league, buyer, [vet], seller, [], { fee });
    addNews(s, { league, icon: '⏰', text: `Deadline-Deal: ${teamName(B)} kauft ${vet.firstName} ${vet.lastName} für ${fmtMoney(fee, s.leagues[league].currency)} von ${teamName(S)}.`, playerId: vet.id });
    return d;
  }
  const bench = bp.sort((x, y) => y.ovr - x.ovr).slice(4);
  const young = bench.filter(p => s.season - p.born <= 25)
    .map(p => ({ p, r: tradeValue(p, s.season) / v })).filter(x => x.r >= 0.45 && x.r <= 1.15);
  if (!young.length) return null;
  const pick = young.sort((x, y) => Math.abs(x.r - 0.9) - Math.abs(y.r - 0.9))[0];
  // Lücke mit einem Draft-Pick des Käufers schließen (NBA)
  const gap = v * 0.9 - pick.r * v;
  const dp = gap > 0.3 ? s.picks.filter(k => k.owner === buyer).sort((x, y) => Math.abs(pickValue(x.round) - gap) - Math.abs(pickValue(y.round) - gap))[0] : undefined;
  if (gap > 0.3 && !dp) return null;
  move(s, rng, vet, buyer); move(s, rng, pick.p, seller);
  if (dp) dp.owner = seller;
  const d = recordDeal(s, league, buyer, [vet], seller, [pick.p], { bPicks: dp ? [dp.round] : undefined });
  const p2 = pick.p;
  addNews(s, { league, icon: '⏰', text: `Deadline-Deal: ${teamName(B)} holt ${vet.firstName} ${vet.lastName} (${vet.ovr}), ${teamName(S)} bekommt Talent ${p2.firstName} ${p2.lastName}${dp ? ` und einen ${dp.round}.-Runden-Pick` : ''}.`, playerId: vet.id });
  return d;
}

function move(s: GameState, rng: Rng, p: Player, to: string) {
  const from = p.teamId;
  p.teamId = to; p.jersey = freeJersey(s, to, rng); p.transferListed = false; p.mood = `Deadline-Wechsel zu ${s.teams[to].name}`;
  for (const id of [from, to]) if (id && s.teams[id]?.tactics.starters) s.teams[id].tactics.starters = null;
}

/** Läuft täglich nach der KI: Vorabend und Deadline-Tag bringen eine Welle von Deals. */
export function deadlineTick(s: GameState, rng: Rng) {
  if (s.phase === 'offseason') return;
  const ul = s.teams[s.userTeamId].leagueId;
  const leagues = [...new Set<LeagueId>([ul, 'NBA', 'EL', 'BBL'])].filter(l => s.leagues[l]);
  for (const l of leagues) {
    const dl = deadlineDay(s, l);
    if (s.day !== dl - 1 && s.day !== dl) continue;
    const k = l === ul ? rng.int(2, 4) : rng.int(1, 2);
    for (let i = 0, done = 0; i < k * 4 && done < k; i++) if (deadlineDeal(s, rng, l)) done++;
    if (l === ul && s.day === dl - 1) {
      const open = s.offers.filter(o => o.status === 'open').length;
      addMessage(s, { from: 'Liga', subject: 'Heute ist Deadline-Tag', body: `Bis heute Abend (${fmtDate(s, dl)}) sind Trades möglich, danach erst wieder in der Offseason.${open ? ` Du hast ${open} offene${open === 1 ? 's Angebot' : ' Angebote'}.` : ''} Auf der Deadline-Seite siehst du alle Deals der Liga mit Noten.`, kind: 'transfer', action: { label: 'Zum Deadline-Tag', route: '#/deadline' } });
    }
  }
}

/** Deals einer Saison, optional nur eine Liga. */
export function seasonDeals(s: GameState, league?: LeagueId): Deal[] {
  return (s.deals ?? []).filter(d => d.season === s.season && (!league || d.league === league));
}

export function deadlineStatus(s: GameState): { day: number; left: number; open: boolean; week: boolean } {
  const ul = s.teams[s.userTeamId].leagueId, dl = deadlineDay(s, ul);
  const left = dl - s.day;
  return { day: dl, left, open: !tradesClosed(s, ul), week: s.phase !== 'offseason' && left >= 0 && left <= 7 };
}
