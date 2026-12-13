// Vorstand: mehrere Saisonziele (sportlich, finanziell, Entwicklung, Fans) und Budgetgespräche.
import type { GameState } from './state';
import { teamPlayers, fmtMoney } from './state';
import { clamp, Rng } from '../engine/rng';
import { payroll, luxuryTax, taxLine } from './manage';
import { addMessage } from './season';
import { fireMidSeason } from './career';

export interface BoardGoal { id: 'sport' | 'money' | 'youth' | 'fans'; text: string; target: number; base?: Record<string, number>; startCash?: number }
export interface BoardTalk { season: number; ask: number; ok: boolean; text: string }

/** Wie streng der Vorstand ist (beim Spielstart wählbar, später unter Einstellungen) */
export type Strictness = 'easy' | 'normal' | 'strict';
export const STRICTNESS: Record<Strictness, { label: string; desc: string; fall: number; ultimatumAt: number; games: number; need: number; fireEnd: number; fireMid: 'never' | 'warned' | 'fail' }> = {
  easy: { label: 'Geduldig', desc: 'Verluste an Vertrauen fallen kleiner aus, Ultimatum erst unter 15 %, keine Entlassung während der Saison.', fall: 0.6, ultimatumAt: 15, games: 6, need: 3, fireEnd: 8, fireMid: 'never' },
  normal: { label: 'Normal', desc: 'Ultimatum unter 22 %. Nach einem verfehlten Ultimatum fliegst du während der Saison, wenn das Vertrauen unter 6 % fällt.', fall: 1, ultimatumAt: 22, games: 6, need: 4, fireEnd: 15, fireMid: 'warned' },
  strict: { label: 'Streng', desc: 'Vertrauen sinkt schneller, Ultimatum schon unter 30 %. Wer es verfehlt, wird sofort entlassen.', fall: 1.35, ultimatumAt: 30, games: 5, need: 4, fireEnd: 22, fireMid: 'fail' },
};
export const strictness = (s: GameState) => STRICTNESS[s.board.strict ?? 'normal'];
/** Vertrauensänderung je nach Strenge: Verluste werden skaliert, Gewinne nicht */
export const boardDelta = (s: GameState, d: number) => d < 0 ? d * strictness(s).fall : d;

/** Ultimatum des Vorstands: bei sehr wenig Vertrauen eine Bewährungsfrist mit Siegvorgabe */
export interface Ultimatum { season: number; games: number; need: number; played: number; won: number; done?: 'ok' | 'fail' }

/** Nach jedem eigenen Pflichtspiel (Hauptrunde/Playoffs): Ultimatum stellen oder auswerten. */
export function ultimatumAfterGame(s: GameState, won: boolean) {
  if (s.fired) return;
  const b = s.board;
  const u = b.ultimatum;
  if (u && u.season === s.season && !u.done) {
    u.played++; if (won) u.won++;
    if (u.won >= u.need) {
      u.done = 'ok'; b.confidence = Math.min(100, b.confidence + 12);
      addMessage(s, { from: 'Vorstand', subject: 'Ultimatum erfüllt', kind: 'board', body: `${u.won} Siege aus ${u.played} Spielen: Die Mannschaft hat reagiert. Der Vorstand spricht dir wieder das Vertrauen aus (+12 %).` });
    } else if (u.played - u.won > u.games - u.need) {
      u.done = 'fail'; b.confidence = Math.max(0, Math.min(b.confidence, 14) - 4);
      const st = strictness(s);
      if (st.fireMid === 'fail') { fireMidSeason(s, `Nur ${u.won} Siege aus ${u.played} Spielen: Das Ultimatum ist verfehlt.`); return; }
      b.warned = s.season;
      addMessage(s, { from: 'Vorstand', subject: 'Ultimatum verfehlt: letzte Warnung', kind: 'board', body: `Nur ${u.won} Siege aus ${u.played} Spielen. Das Vertrauen ist aufgebraucht (${b.confidence} %). ${st.fireMid === 'warned' ? 'Fällt es noch weiter (unter 6 %), trennt sich der Vorstand sofort von dir. Sonst entscheidet die Restsaison.' : 'Ohne eine sehr starke Restsaison trennt sich der Vorstand am Saisonende von dir.'}` });
    }
    return;
  }
  if (b.warned === s.season && strictness(s).fireMid === 'warned' && b.confidence < 6) { fireMidSeason(s, `Nach der letzten Warnung ist das Vertrauen auf ${b.confidence} % gefallen.`); return; }
  const st = strictness(s);
  if (b.confidence < st.ultimatumAt && (!u || u.season !== s.season)) {
    const games = st.games, need = st.need;
    b.ultimatum = { season: s.season, games, need, played: 0, won: 0 };
    addMessage(s, { from: 'Vorstand', subject: 'Ultimatum des Vorstands', kind: 'board', body: `Das Vertrauen ist auf ${b.confidence} % gefallen. Der Vorstand will eine Reaktion sehen: Aus den nächsten ${games} Spielen müssen mindestens ${need} Siege her.

Schaffst du das, gibt es wieder Rückendeckung (+12 %). Sonst ist es die letzte Warnung.`, action: { label: 'Zum Vorstand', route: '#/board' } });
  }
}

export const EXPECT_LADDER = ['Junge Spieler entwickeln', 'Um die Playoffs kämpfen', 'Playoffs erreichen', 'Halbfinale erreichen', 'Meistertitel'];

/** Zum Saisonstart: Nebenziele festlegen (das sportliche Ziel ist s.board.expectation) */
export function setBoardGoals(s: GameState) {
  const t = s.teams[s.userTeamId];
  const goals: BoardGoal[] = [{ id: 'sport', text: s.board.expectation, target: 0 }];
  const cur = s.leagues[t.leagueId].currency;
  if (t.leagueId === 'NBA') {
    const tax = luxuryTax(s, t.id);
    goals.push(tax > 0 && t.finances.cash < t.finances.budget * 0.3
      ? { id: 'money', text: `Unter der Luxussteuer-Grenze bleiben (${fmtMoney(taxLine(s), cur)})`, target: 0 }
      : { id: 'money', text: 'Saison ohne Verlust abschließen', target: 0, startCash: t.finances.cash });
  } else {
    goals.push(t.finances.cash < 0
      ? { id: 'money', text: `Schulden abbauen: Kontostand mindestens ${fmtMoney(Math.round(t.finances.cash * 0.5), cur)}`, target: Math.round(t.finances.cash * 0.5) }
      : { id: 'money', text: 'Saison ohne Verlust abschließen', target: 0, startCash: t.finances.cash });
  }
  const young = teamPlayers(s, t.id).filter(p => s.season - p.born <= 23);
  if (young.length >= 2) goals.push({ id: 'youth', text: `Talente entwickeln: 2 Spieler bis 23 Jahre verbessern sich um mind. 3 OVR`, target: 2, base: Object.fromEntries(young.map(p => [p.id, p.ovr])) });
  const fanT = clamp(Math.round(t.fanMood / 5) * 5 + 5, 50, 80);
  goals.push({ id: 'fans', text: `Fan-Stimmung zum Saisonende mindestens ${fanT} %`, target: fanT });
  s.board.goals = goals;
}

/** Stand eines Ziels: erfüllt? + kurzer Fortschrittstext */
export function goalStatus(s: GameState, g: BoardGoal): { ok: boolean; progress: string } {
  const t = s.teams[s.userTeamId]; const cur = s.leagues[t.leagueId].currency;
  if (g.id === 'sport') return { ok: false, progress: 'Wird am Saisonende bewertet' };
  if (g.id === 'money') {
    if (g.text.startsWith('Unter der Luxussteuer')) { const tax = luxuryTax(s, t.id); return { ok: tax === 0, progress: tax ? `Aktuell ${fmtMoney(payroll(s, t.id) - taxLine(s), cur)} darüber` : 'Aktuell darunter' }; }
    if (g.startCash !== undefined) { const d = t.finances.revenue - t.finances.expenses; return { ok: d >= 0, progress: `Saldo bisher ${fmtMoney(d, cur)}` }; }
    return { ok: t.finances.cash >= g.target, progress: `Kontostand ${fmtMoney(t.finances.cash, cur)}` };
  }
  if (g.id === 'youth') { const n = Object.entries(g.base ?? {}).filter(([id, o]) => { const p = s.players[id]; return p && p.teamId === t.id && p.ovr - o >= 3; }).length; return { ok: n >= g.target, progress: `${n} von ${g.target}` }; }
  return { ok: t.fanMood >= g.target, progress: `Aktuell ${Math.round(t.fanMood)} %` };
}

/** Saisonende: Nebenziele bewerten (das sportliche Ziel bewertet manage.ts) */
export function evaluateBoardGoals(s: GameState): string {
  const goals = (s.board.goals ?? []).filter(g => g.id !== 'sport');
  if (!goals.length) return '';
  let d = 0; const lines: string[] = [];
  for (const g of goals) { const st = goalStatus(s, g); d += st.ok ? 3 : -4; lines.push(`${st.ok ? '✅' : '❌'} ${g.text} (${st.progress})`); }
  s.board.confidence = Math.round(clamp(s.board.confidence + d, 0, 100));
  return `\n\nWeitere Ziele:\n${lines.join('\n')}\nVertrauen dafür: ${d > 0 ? '+' : ''}${d}.`;
}

/** Chance, dass der Vorstand mehr Gehaltsbudget gibt */
export function talkChance(s: GameState, pct: number): number {
  const t = s.teams[s.userTeamId];
  const done = (s.board.goals ?? []).filter(g => g.id !== 'sport' && goalStatus(s, g).ok).length;
  const cashOk = t.finances.cash > t.finances.budget * 0.15 ? 0.15 : t.finances.cash < 0 ? -0.3 : 0;
  return clamp(0.2 + (s.board.confidence - 50) / 60 + cashOk + done * 0.05 + (t.fanMood - 50) / 300 - (pct - 5) * 0.03, 0.03, 0.95);
}

/** Budgetgespräch (einmal pro Saison): mehr Gehaltsbudget gegen höhere Erwartung */
export function budgetTalk(s: GameState, pct: number, rng = new Rng(s.day * 977 + pct)): BoardTalk {
  const t = s.teams[s.userTeamId]; const cur = s.leagues[t.leagueId].currency;
  if (s.board.talk?.season === s.season) return s.board.talk;
  const ok = rng.next() < talkChance(s, pct);
  let text: string;
  if (ok) {
    const add = Math.round(t.finances.budget * pct / 100 / 10000) * 10000;
    t.finances.budget += add; t.finances.budgetRaise = (t.finances.budgetRaise ?? 0) + add;
    const i = EXPECT_LADDER.indexOf(s.board.expectation);
    const raise = pct >= 10 && i >= 0 && i < EXPECT_LADDER.length - 1;
    if (raise) { s.board.expectation = EXPECT_LADDER[i + 1]; const sg = s.board.goals?.find(g => g.id === 'sport'); if (sg) sg.text = s.board.expectation; }
    text = `Einverstanden: +${fmtMoney(add, cur)} Gehaltsbudget (jetzt ${fmtMoney(t.finances.budget, cur)}).${raise ? ` Dafür erwarten wir jetzt: „${s.board.expectation}“.` : ' Enttäusche uns nicht.'}`;
  } else {
    s.board.confidence = clamp(s.board.confidence - (pct >= 10 ? 4 : 2), 0, 100);
    text = `Abgelehnt. ${s.board.confidence < 50 ? 'Erst Ergebnisse, dann Geld.' : t.finances.cash < 0 ? 'Die Kasse gibt das nicht her.' : 'Wir sehen dafür gerade keinen Anlass.'} (Vertrauen −${pct >= 10 ? 4 : 2})`;
  }
  s.board.talk = { season: s.season, ask: pct, ok, text };
  addMessage(s, { from: 'Vorstand', subject: ok ? 'Budgetgespräch: mehr Geld bewilligt' : 'Budgetgespräch: abgelehnt', body: text, kind: 'board' });
  return s.board.talk;
}
