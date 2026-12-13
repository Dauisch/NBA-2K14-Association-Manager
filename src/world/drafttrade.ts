import { teamName } from './state';
// Draft-Day-Trades: am Draft-Tag eigene Picks nach oben oder unten tauschen (nur Picks, keine Spieler).
import type { GameState, DraftPick } from './state';
import { draftOrder } from './manage';
import { addMessage } from './season';
import { logTx } from './txlog';

/** Wert eines Picks im laufenden Draft nach Position (1–60), grob nach gängigen Draft-Wert-Tabellen. */
export const slotValue = (n: number) => Math.round((10 * Math.exp(-(n - 1) / 8) + (n <= 30 ? 0.6 : 0.15)) * 100) / 100;
/** Zukünftige Picks: Erstrunde etwa wie ein Pick in der Mitte, Zweitrunde wenig. */
export const futureValue = (pk: DraftPick, season: number) => (pk.round === 1 ? 2.2 : 0.35) * Math.pow(0.9, Math.max(0, pk.season - season - 1)) * (pk.prot ? 1 - pk.prot / 30 : 1);

export interface DraftOffer { id: string; kind: 'down' | 'up'; partner: string; give: string[]; get: string[]; text: string }

const label = (s: GameState, pk: DraftPick, slot?: number) => slot ? `Pick #${slot}` : `${pk.season} ${pk.round}. Runde (${s.teams[pk.originalTeam]?.abbr})`;

export function draftOffers(s: GameState): DraftOffer[] {
  if (s.phase !== 'offseason' || (s.offseasonStep ?? 'draft') !== 'draft' || s.teams[s.userTeamId].leagueId !== 'NBA') return [];
  const order = draftOrder(s);
  const me = s.userTeamId;
  const mine = order.filter(o => o.owner === me && o.round === 1);
  const future = (team: string) => s.picks.filter(k => k.owner === team && k.season > s.season).sort((a, b) => futureValue(b, s.season) - futureValue(a, s.season));
  const out: DraftOffer[] = [];
  for (const o of mine) {
    const v = slotValue(o.pick);
    // Nach unten: ein Team weiter hinten will hoch und legt einen späteren Pick plus Zukunftspick drauf
    for (const d of [4, 7, 11]) {
      const t = order.find(x => x.pick === o.pick + d && x.owner !== me);
      if (!t) continue;
      const gap = v - slotValue(t.pick);
      // kleinster passender Zukunftspick, sonst zwei Zweitrundenpicks; überzahlt wird nicht
      const asc = future(t.owner).slice().reverse();
      let add = asc.filter(k => futureValue(k, s.season) >= gap * 1.05).slice(0, 1);
      const seconds = asc.filter(k => k.round === 2).slice(0, 2);
      if (seconds.length === 2 && seconds.reduce((a, k) => a + futureValue(k, s.season), 0) >= gap * 1.05 && (!add.length || add[0].round === 1)) add = seconds;
      const total = slotValue(t.pick) + add.reduce((a, k) => a + futureValue(k, s.season), 0);
      if (!add.length || total < v * 1.02 || total > v * 1.4) continue;
      out.push({ id: `down-${o.id}-${t.id}`, kind: 'down', partner: t.owner, give: [o.id], get: [t.id, ...add.map(k => k.id)], text: `Pick #${o.pick} gegen #${t.pick} + ${add.map(k => label(s, k)).join(' + ')}` });
      if (out.filter(x => x.give[0] === o.id && x.kind === 'down').length >= 2) break;
    }
    // Nach oben: du gibst den Pick plus Zukunftspicks für einen früheren
    for (const d of [3, 6]) {
      const t = order.find(x => x.pick === o.pick - d && x.owner !== me);
      if (!t) continue;
      const gap = (slotValue(t.pick) - v) * 1.1;
      const own = future(me);
      const add: DraftPick[] = [];
      let sum = 0;
      for (const k of own.slice().reverse()) { if (sum >= gap) break; add.push(k); sum += futureValue(k, s.season); }
      if (sum < gap) { add.length = 0; sum = 0; for (const k of own) { if (sum >= gap) break; add.push(k); sum += futureValue(k, s.season); } }
      if (sum < gap || add.length > 3) continue;
      out.push({ id: `up-${o.id}-${t.id}`, kind: 'up', partner: t.owner, give: [o.id, ...add.map(k => k.id)], get: [t.id], text: `Pick #${o.pick} + ${add.map(k => label(s, k)).join(' + ')} gegen #${t.pick}` });
    }
  }
  return out;
}

export function acceptDraftOffer(s: GameState, id: string): string {
  const o = draftOffers(s).find(x => x.id === id);
  if (!o) return 'Das Angebot gilt nicht mehr';
  for (const pid of o.give) { const k = s.picks.find(p => p.id === pid); if (k) k.owner = o.partner; }
  for (const pid of o.get) { const k = s.picks.find(p => p.id === pid); if (k) k.owner = s.userTeamId; }
  const t = s.teams[o.partner];
  addMessage(s, { from: 'Draft', subject: `Draft-Trade mit ${teamName(t)}`, kind: 'transfer', body: `${o.text}. ${o.kind === 'down' ? 'Du rutschst nach hinten und sammelst Zukunftswert.' : 'Du rückst nach vorn und bezahlst mit Zukunftspicks.'}` });
  logTx(s, '📞', `Draft-Trade mit ${t.name}: ${o.text}`);
  return `Trade fix: ${o.text}`;
}
