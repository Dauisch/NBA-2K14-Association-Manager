import { teamName } from './state';
// Abwerbeversuche: Andere Klubs wollen deine guten Trainer. Du kannst mit mehr Gehalt halten, gegen Ablöse gehen lassen oder ablehnen.
import type { Coach } from '../engine/types';
import type { GameState } from './state';
import { fmtMoney } from './state';
import { Rng } from '../engine/rng';
import { coachSalary } from './manage';
import { addMessage, addNews } from './season';
import { staffUntil } from './staffdeal';
import { logTx } from './txlog';

const ROLE: Record<Coach['role'], string> = { head: 'Head Coach', assistant: 'Co-Trainer', dev: 'Development-Coach', scout: 'Chefscout', medical: 'Physio / Arzt' };

export function poachRaise(s: GameState, c: Coach): number {
  const lg = s.teams[s.userTeamId].leagueId;
  return Math.round(Math.max(c.salary * 1.25, coachSalary(c, lg) * 1.2) / 10000) * 10000;
}

/** Wöchentlich während der Saison. */
export function weeklyPoach(s: GameState, rng: Rng) {
  if (s.phase !== 'season') return;
  if (s.inbox.some(m => m.event?.kind === 'poach' && !m.event.done)) return;
  const me = s.teams[s.userTeamId];
  const lvl = (id: string) => s.leagues[id as 'NBA']?.level ?? 0;
  for (const c of Object.values(s.coaches)) {
    if (c.teamId !== me.id || c.role === 'medical' || c.rating < 66 || c.noExt === s.season) continue;
    if (!rng.chance(0.02 + (c.rating - 66) * 0.002)) continue;
    const suitors = Object.values(s.teams).filter(t => t.id !== me.id && lvl(t.leagueId) >= lvl(me.leagueId) && t.prestige >= me.prestige - 10)
      .filter(t => { const cur = Object.values(s.coaches).find(x => x.teamId === t.id && x.role === c.role); return !cur || cur.rating <= c.rating - 5; });
    if (!suitors.length) continue;
    const t = rng.pick(suitors);
    const cur = s.leagues[me.leagueId].currency;
    const raise = poachRaise(s, c), fee = Math.round(c.salary / 10000) * 10000;
    addMessage(s, { from: 'Staff', subject: `${teamName(t)} will ${c.name}`, kind: 'staff',
      body: `${teamName(t)} (${s.leagues[t.leagueId].name}) möchte deinen ${ROLE[c.role]} ${c.name} verpflichten und bietet ihm deutlich mehr Geld. Wie reagierst du?`,
      event: { kind: 'poach', done: false, choices: [
        { label: 'Mit mehr Gehalt halten', hint: `${fmtMoney(raise, cur)} pro Saison, Vertrag +1 Jahr`, effect: `poach|keep|${c.id}` },
        { label: 'Gehen lassen', hint: `Ablöse ${fmtMoney(fee, cur)}, die Stelle ist dann frei`, effect: `poach|sell|${c.id}|${t.id}` },
        { label: 'Ablehnen', hint: 'Er bleibt, verlängert aber diese Saison nicht mehr', effect: `poach|deny|${c.id}` },
      ] } });
    return;
  }
}

export function resolvePoach(s: GameState, effect: string): string {
  const [, kind, cid, tid] = effect.split('|');
  const c = s.coaches[cid];
  const me = s.teams[s.userTeamId];
  if (!c || c.teamId !== me.id) return 'Das hat sich erledigt, er ist nicht mehr bei dir.';
  const cur = s.leagues[me.leagueId].currency;
  if (kind === 'keep') {
    c.salary = poachRaise(s, c); c.expires = Math.max(staffUntil(s, c), s.season) + 1;
    logTx(s, '🧑‍💼', `${ROLE[c.role]} ${c.name} gehalten: ${fmtMoney(c.salary, cur)} pro Saison`);
    return `${c.name} bleibt, für ${fmtMoney(c.salary, cur)} pro Saison.`;
  }
  if (kind === 'sell') {
    const t = s.teams[tid];
    const old = Object.values(s.coaches).find(x => x.teamId === tid && x.role === c.role);
    if (old) old.teamId = null;
    const fee = Math.round(c.salary / 10000) * 10000;
    me.finances.cash += fee; me.finances.revenue += fee;
    c.teamId = tid; c.salary = coachSalary(c, t.leagueId); c.expires = s.season + 2;
    addNews(s, { league: t.leagueId, icon: '🧑‍💼', text: `${teamName(t)} holt ${ROLE[c.role]} ${c.name} von ${teamName(me)}.`, teamId: t.id });
    logTx(s, '👋', `${ROLE[c.role]} ${c.name} geht zu ${t.name} (Ablöse ${fmtMoney(fee, cur)})`);
    return `${c.name} geht zu ${teamName(t)}. ${fmtMoney(fee, cur)} Ablöse sind auf dem Konto. Ersatz findest du auf der Staff-Seite.`;
  }
  c.noExt = s.season;
  return `${c.name} bleibt, ist aber enttäuscht. Eine Verlängerung lehnt er diese Saison ab.`;
}
