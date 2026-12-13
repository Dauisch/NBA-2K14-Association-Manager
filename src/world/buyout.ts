// Buyout-Markt: Nach der Trade-Deadline lösen schwache Teams Verträge von Routiniers auf.
// Die Spieler suchen sich einen Titelkandidaten und sind billig zu haben.
import type { LeagueId, Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers } from './state';
import { Rng } from '../engine/rng';
import { deadlineDay } from './transfers';
import { teamMode } from './deadline';
import { rosterLimits, freeJersey } from './manage';
import { addMessage, standings } from './season';

const BUYOUT_AFTER = 2, PICKUP_AFTER = 8;

const isBuyout = (s: GameState, p: Player) => p.buyout?.season === s.season && !p.teamId;
export const buyoutPlayers = (s: GameState) => Object.values(s.players).filter(p => isBuyout(s, p));

/** Täglich aufrufen. */
export function buyoutTick(s: GameState, rng: Rng) {
  if (s.phase !== 'season') return;
  const ul = s.teams[s.userTeamId].leagueId;
  for (const l of [...new Set<LeagueId>([ul, 'NBA', 'EL', 'BBL'])].filter(x => s.leagues[x])) {
    const dl = deadlineDay(s, l);
    if (s.day === dl + BUYOUT_AFTER) runBuyouts(s, rng, l, l === ul);
    if (s.day === dl + PICKUP_AFTER) pickups(s, l);
  }
}

function runBuyouts(s: GameState, rng: Rng, league: LeagueId, notify: boolean) {
  const table = standings(s, league).map(r => r.team.id);
  const out: Player[] = [];
  // zwei Durchgänge: erst mit Zufall, dann (falls kaum etwas passiert ist) ohne. Jede Saison gibt es ein paar Buyouts.
  for (const pass of [0, 1]) for (const id of table) {
    if (pass === 1 && out.length >= 2) break;
    if (id === s.userTeamId || out.length >= 4 || teamMode(s, id, table) !== 'seller') continue;
    if (out.some(p => p.mood === `Vertrag bei ${s.teams[id].name} aufgelöst`)) continue;
    const ps = teamPlayers(s, id).filter(p => !p.youth && !p.loan).sort((a, b) => b.ovr - a.ovr);
    if (ps.length <= rosterLimits(league).min || (pass === 0 && !rng.chance(0.6))) continue;
    const cand = ps.slice(2).filter(p => s.season - p.born >= 28 && p.contract && p.contract.expires <= s.season && !(p.injury && p.injury.daysOut > 14));
    if (!cand.length) continue;
    const p = cand[0];
    const t = s.teams[id];
    t.finances.cash -= Math.round((p.contract?.salary ?? 0) * 0.25); // Abfindung für den Rest der Saison
    p.teamId = null; p.contract = null; p.buyout = { season: s.season, league }; p.transferListed = false; p.role = undefined;
    p.mood = `Vertrag bei ${t.name} aufgelöst`;
    if (t.tactics.starters?.includes(p.id)) t.tactics.starters = null;
    out.push(p);
  }
  if (notify && out.length) addMessage(s, { from: 'Transfers', subject: `Buyout-Markt: ${out.length} Routinier${out.length === 1 ? '' : 's'} frei`, kind: 'transfer', playerId: out[0].id,
    body: `Nach der Deadline haben schwache Teams Verträge aufgelöst:\n${out.map(p => `• ${p.firstName} ${p.lastName} (${p.pos}, ${s.season - p.born} J., OVR ${p.ovr})`).join('\n')}\n\nSie wollen zu einem Titelkandidaten und sind günstig zu haben. In etwa einer Woche greifen die Topteams zu.`,
    action: { label: 'Free Agents', route: '#/market/fa' } });
}

/** Die übrig gebliebenen Buyout-Spieler gehen zu Topteams mit freiem Kaderplatz. */
function pickups(s: GameState, league: LeagueId) {
  const table = standings(s, league).map(r => r.team.id);
  const left = buyoutPlayers(s).filter(p => p.buyout!.league === league).sort((a, b) => b.ovr - a.ovr);
  for (const id of table.slice(0, Math.ceil(table.length / 3))) {
    if (id === s.userTeamId || !left.length) continue;
    const ps = teamPlayers(s, id).filter(p => !p.youth).sort((a, b) => a.ovr - b.ovr);
    if (ps.length >= rosterLimits(league).max) {
      // volle Kader: der schwächste Ergänzungsspieler mit kleinem Vertrag macht Platz
      const cut = ps.find(x => !x.loan && x.contract && x.contract.salary <= s.leagues[league].minSalary * 1.5 && x.ovr <= left[0].ovr - 3);
      if (!cut) continue;
      cut.teamId = null; cut.contract = null; cut.role = undefined;
      const t = s.teams[id]; if (t.tactics.starters?.includes(cut.id)) t.tactics.starters = null;
    }
    const p = left.shift()!;
    p.teamId = id; p.contract = { salary: s.leagues[league].minSalary, expires: s.season };
    p.jersey = freeJersey(s, id, new Rng(s.rng + p.born)); p.morale = 70; p.mood = 'Jagd auf den Titel';
  }
}

/** Faktor auf die Forderung an dein Team: Titelkandidaten bekommen Rabatt, Schlusslichter zahlen drauf. */
export function buyoutFactor(s: GameState, p: Player): number {
  if (!isBuyout(s, p)) return 1;
  const mode = teamMode(s, s.userTeamId);
  return mode === 'buyer' ? 0.3 : mode === 'mid' ? 0.5 : 1.2;
}
