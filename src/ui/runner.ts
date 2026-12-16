// "Weiter"-Logik: Tage simulieren, ohne die Oberfläche zu blockieren.
import { deadlineStatus } from '../world/deadline';
import { fantasyActive } from '../world/fantasy';
import { advanceDay, allLeaguesDone, nextUserGame, userSeasonOver, pendingPlayoffGame } from '../world/season';
import { enterOffseason } from '../world/manage';
import type { Game } from '../world/state';
import { commit, getState, go } from './store';
import { resolveEvent } from '../world/events';

/** Optionen, die die KI beim Durchlaufen „Bis Saisonende“ nie wählt (riskant oder hart). */
const AVOID = /^(list|reqDeny|leapBlock|ignore|pressRefs|jerseyNo|sponsorNo)$|\|(scold|push|play|ignore)\|/;
/** „Bis Saisonende“: offene Entscheidungen trifft die KI (erste vernünftige Option). */
function autoDecide(s: NonNullable<ReturnType<typeof getState>>) {
  for (const m of s.inbox) {
    const ev = m.event;
    if (!ev || ev.done || !ev.choices.length) continue;
    const i = Math.max(0, ev.choices.findIndex(c => !AVOID.test(c.effect)));
    resolveEvent(s, m, i);
    if (ev.result) ev.result = `Automatisch entschieden: ${ev.choices[i].label}. ${ev.result}`;
  }
}

export type RunMode = 'next' | 'day' | 'week' | 'month' | 'season';
let running = false;
let cancel = false;
export const isRunning = () => running;
export function stopRun() { cancel = true; }
/** Warum die letzte längere Simulation angehalten hat (für einen Hinweis in der Oberfläche). */
export let lastStop = '';

/** Wichtige neue Nachrichten unterbrechen Woche/Monat/Saison (abschaltbar in den Einstellungen). */
function importantNews(s: NonNullable<ReturnType<typeof getState>>, seen: Set<string>): string {
  for (const m of s.inbox) {
    if (seen.has(m.id)) break;
    if (m.event && !m.event.done) return `Entscheidung nötig: ${m.subject}`;
    if (m.kind === 'injury' && m.playerId && s.players[m.playerId]?.injury && s.players[m.playerId].injury!.daysOut >= 14) return m.subject;
    if (m.action?.route === '#/market/offers') return m.subject;
    if (m.kind === 'board' && /besorgt|entlassen/.test(m.subject)) return m.subject;
  }
  return '';
}

const tick = () => new Promise(r => setTimeout(r, 0));

/** Liefert das zuletzt gespielte eigene Spiel (für das Ergebnis-Popup). */
export async function runSim(mode: RunMode, onProgress?: (txt: string) => void, stopBeforeGame = false): Promise<Game | null> {
  const s = getState();
  if (!s || running) return null;
  if (s.phase === 'offseason') { go('/offseason'); return null; }
  if (fantasyActive(s)) { go('/fantasy'); lastStop = 'Erst den Fantasy-Draft abschließen'; return null; }
  if (s.fired) { go('/board'); lastStop = 'Du bist entlassen: Wähle zuerst einen neuen Klub'; return null; }
  running = true; cancel = false;
  let last: Game | null = null;
  try {
    const startDay = s.day;
    const limit = mode === 'day' ? 1 : mode === 'week' ? 7 : mode === 'month' ? 30 : 400;
    let n = 0;
    lastStop = '';
    // „Bis Saisonende“ läuft ohne Unterbrechung durch (Luis 16.12.), Entscheidungen trifft die KI
    const full = mode === 'season';
    const smart = (mode === 'week' || mode === 'month') && s.settings.stopOnEvents !== false;
    while (n < limit && !cancel) {
      if (stopBeforeGame) { const ng = nextUserGame(s); if (ng && ng.day <= s.day) break; }
      if (allLeaguesDone(s)) { enterOffseason(s); commit(true); go('/offseason'); break; }
      const seen = smart ? new Set(s.inbox.slice(0, 30).map(m => m.id)) : null;
      const before = mode === 'next' ? new Set(s.inbox.slice(0, 40).map(m => m.id)) : null;
      const rep = advanceDay(s);
      n++;
      if (s.fired) { lastStop = 'Du bist entlassen'; if (rep.userGame) last = rep.userGame; go('/board'); break; }
      if (full) autoDecide(s);
      if (mode !== 'day' && !full && s.settings.stopOnEvents !== false) {
        const dl = deadlineStatus(s);
        if (dl.left === 0 && dl.open && s.leagues[s.teams[s.userTeamId].leagueId].phase === 'regular') { lastStop = 'Heute ist Trade-Deadline-Tag'; if (rep.userGame) last = rep.userGame; go('/deadline'); break; }
      }
      if (seen) { const why = importantNews(s, seen); if (why) { lastStop = why; if (rep.userGame) last = rep.userGame; break; } }
      if (rep.userGame) {
        last = rep.userGame;
        if (mode === 'next') break;
      }
      // „Weiter“: Tag für Tag, bis eine neue Nachricht kommt (Spielberichte zählen nicht)
      if (before) {
        const fresh = s.inbox.find(m => !before.has(m.id) && m.kind !== 'game');
        if (fresh) { lastStop = fresh.subject; go('/inbox'); break; }
        onProgress?.(`Tag ${s.day - startDay}`); await new Promise(r => setTimeout(r, 140));
      }
      if (mode === 'next' && !nextUserGame(s) && userSeasonOver(s)) {
        // eigene Saison vorbei: bis zum Ende aller Ligen weiter
        while (!allLeaguesDone(s) && n < 400) { advanceDay(s); n++; if (n % 10 === 0) { onProgress?.(`Tag ${s.day - startDay}`); await tick(); } }
        continue;
      }
      if (n % 4 === 0) { onProgress?.(`${n} Tage…`); await tick(); }
    }
  } finally {
    running = false;
    commit();
  }
  return last;
}

export function continueLabel(): { title: string; sub: string } {
  const s = getState();
  if (!s) return { title: 'Weiter', sub: '' };
  if (s.phase === 'offseason') return { title: 'Offseason', sub: 'Draft & Free Agency' };
  if (allLeaguesDone(s)) return { title: 'Weiter', sub: 'Saisonende' };
  const g = nextUserGame(s) ?? pendingPlayoffGame(s);
  if (g) {
    const home = g.home === s.userTeamId;
    const opp = s.teams[home ? g.away : g.home];
    const days = g.day - s.day;
    return { title: 'Weiter', sub: `${home ? 'vs' : '@'} ${opp.abbr} · ${days === 0 ? 'heute' : days === 1 ? 'morgen' : `in ${days} Tagen`}` };
  }
  const lg = s.leagues[s.teams[s.userTeamId].leagueId];
  if (lg.phase === 'playoffs') return { title: 'Weiter', sub: 'Playoffs' };
  return { title: 'Weiter', sub: 'nächster Tag' };
}
