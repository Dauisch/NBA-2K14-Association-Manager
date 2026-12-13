// Fantasy-Draft: Zum Start werden alle Kader einer Liga aufgelöst und im Schlangen-Draft neu verteilt.
import type { LeagueId, Player } from '../engine/types';
import { Rng } from '../engine/rng';
import type { GameState } from './state';
import { teamPlayers, fmtMoney } from './state';
import { playerValue, payroll, rosterLimits, freeJersey, apron2 } from './manage';
import { rankInLeague, expectationFor, rosterContext } from './create';
import { setBoardGoals } from './board';
import { addMessage } from './season';
import { systemFits } from './tactics';

export interface FantasyDraft { league: LeagueId; order: string[]; rounds: number; idx: number; pool: string[]; picks: { team: string; player: string }[]; done?: boolean }

export const fantasyActive = (s: GameState) => !!s.fantasy && !s.fantasy.done;

export function startFantasy(s: GameState, rng: Rng) {
  const league = s.teams[s.userTeamId].leagueId;
  const teams = Object.values(s.teams).filter(t => t.leagueId === league);
  const pool: string[] = [];
  for (const t of teams) {
    for (const p of teamPlayers(s, t.id)) {
      if (p.youth) continue;
      p.teamId = null; p.fpool = true; p.role = undefined; p.transferListed = false;
      pool.push(p.id);
    }
    t.tactics.starters = null; t.captain = undefined;
  }
  const order = rng.shuffle(teams.map(t => t.id));
  const rounds = Math.min(rosterLimits(league).max - 1, Math.floor(pool.length / teams.length));
  s.fantasy = { league, order, rounds, idx: 0, pool, picks: [] };
}

/** Team am Zug (Schlangen-Reihenfolge), null wenn fertig. */
export function onClock(s: GameState, idx = s.fantasy?.idx ?? 0): string | null {
  const f = s.fantasy; if (!f) return null;
  const n = f.order.length;
  if (idx >= n * f.rounds) return null;
  const r = Math.floor(idx / n), k = idx % n;
  return r % 2 === 0 ? f.order[k] : f.order[n - 1 - k];
}

/** Wie viele Picks bis zum nächsten eigenen (0 = jetzt). */
export function picksUntilUser(s: GameState): number | null {
  const f = s.fantasy; if (!f) return null;
  for (let i = f.idx; i < f.order.length * f.rounds; i++) if (onClock(s, i) === s.userTeamId) return i - f.idx;
  return null;
}

export const available = (s: GameState): Player[] => (s.fantasy?.pool ?? []).map(id => s.players[id]).filter(p => p && p.fpool);

/** Grund, warum ein Team den Spieler nicht nehmen kann ('' = möglich). NBA: nicht über die zweite Schürze, außer Minimum-Verträge. */
export function blockReason(s: GameState, teamId: string, p: Player, pay?: number): string {
  const lg = s.leagues[s.teams[teamId].leagueId];
  const sal = p.contract?.salary ?? 0;
  if (lg.id === 'NBA' && sal > lg.minSalary * 1.5 && (pay ?? payroll(s, teamId)) + sal > apron2(s)) return 'Gehalt sprengt die zweite Schürze';
  return '';
}

function aiChoice(s: GameState, teamId: string): Player | null {
  const f = s.fantasy!;
  const t = s.teams[teamId];
  const mine = teamPlayers(s, teamId).filter(p => !p.youth);
  const cnt: Record<string, number> = {};
  for (const p of mine) cnt[p.pos] = (cnt[p.pos] ?? 0) + 1;
  const rng = new Rng(s.seed + f.idx * 7 + 3);
  const budget = t.finances.budget;
  const pay = mine.reduce((x, p) => x + (p.contract?.salary ?? 0), 0);
  let best: Player | null = null, bv = -Infinity;
  for (const p of available(s)) {
    if (blockReason(s, teamId, p, pay)) continue;
    let v = playerValue(p, s.season) + rng.range(-1.5, 1.5);
    const c = cnt[p.pos] ?? 0;
    v -= Math.max(0, c - 2) * 4;
    if (c === 0 && mine.length >= 5) v += 2;
    // Europa: Budget beachten
    if (t.leagueId !== 'NBA' && pay + (p.contract?.salary ?? 0) > budget * 1.1) v -= 8;
    if (v > bv) { bv = v; best = p; }
  }
  return best;
}

export function draftPlayer(s: GameState, teamId: string, pid: string): boolean {
  const f = s.fantasy; if (!f || f.done || onClock(s) !== teamId) return false;
  const p = s.players[pid]; if (!p?.fpool) return false;
  if (teamId === s.userTeamId && blockReason(s, teamId, p)) return false;
  p.fpool = undefined; p.teamId = teamId; p.jersey = freeJersey(s, teamId, new Rng(s.seed + f.idx));
  p.mood = `Im Fantasy-Draft gewählt (Pick ${f.idx + 1})`;
  const h = p.history[p.history.length - 1]; if (h && h.season === s.season) h.teamId = teamId;
  f.picks.push({ team: teamId, player: pid });
  f.idx++;
  if (onClock(s) === null) finishFantasy(s);
  return true;
}

/** KI wählt, bis der Nutzer dran ist (all = auch für den Nutzer automatisch, bis zum Ende). */
export function autoDraft(s: GameState, all = false) {
  const f = s.fantasy; if (!f) return;
  let guard = 2000;
  while (!f.done && guard-- > 0) {
    const t = onClock(s); if (!t) break;
    if (t === s.userTeamId && !all) break;
    const p = aiChoice(s, t);
    if (!p) { f.idx++; if (onClock(s) === null) finishFantasy(s); continue; }
    draftPlayer(s, t, p.id);
  }
}

export function finishFantasy(s: GameState) {
  const f = s.fantasy; if (!f || f.done) return;
  f.done = true;
  for (const p of available(s)) { p.fpool = undefined; p.contract = null; p.mood = 'Im Fantasy-Draft nicht gewählt'; const h = p.history[p.history.length - 1]; if (h && h.season === s.season) h.teamId = null; }
  const lg = s.leagues[f.league];
  const teams = Object.values(s.teams).filter(t => t.leagueId === f.league);
  lg.ctx = rosterContext(Object.values(s.players), teams.map(t => t.id));
  for (const t of teams) { const best = systemFits(s, t.id)[0]?.id; if (best) t.sysFam = { [best]: 90 }; }
  const rank = rankInLeague(s, s.userTeamId);
  s.board.expectation = expectationFor(rank, teams.length);
  setBoardGoals(s);
  const mine = f.picks.filter(x => x.team === s.userTeamId).map(x => s.players[x.player]);
  const top = [...mine].sort((a, b) => b.ovr - a.ovr).slice(0, 3).map(p => `${p.firstName} ${p.lastName} (${p.ovr})`).join(', ');
  addMessage(s, { from: 'Experten', subject: 'Fantasy-Draft abgeschlossen', kind: 'info',
    body: `Dein Kader steht: ${mine.length} Spieler, angeführt von ${top}. Gehälter: ${fmtMoney(payroll(s, s.userTeamId), lg.currency)}.\nDie Experten sehen dich jetzt auf Rang ${rank} von ${teams.length}. Der Vorstand erwartet: ${s.board.expectation}.`, action: { label: 'Zum Kader', route: '#/roster' } });
}
