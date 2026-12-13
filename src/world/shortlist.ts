import { teamName } from './state';
import type { GameState } from './state';
import { addMessage } from './season';

export const onShortlist = (s: GameState, id: string) => (s.shortlist ?? []).includes(id);
export function toggleShortlist(s: GameState, id: string): boolean {
  const l = (s.shortlist ??= []);
  const i = l.indexOf(id);
  if (i >= 0) { l.splice(i, 1); delete s.shortlistSeen?.[id]; return false; }
  l.push(id); (s.shortlistSeen ??= {})[id] = statusKey(s, id); return true;
}
function statusKey(s: GameState, id: string) {
  const p = s.players[id];
  return p ? `${p.teamId ?? 'FA'}|${p.transferListed ? 1 : 0}|${p.retired ? 1 : 0}` : 'gone';
}

/** Meldet Änderungen bei beobachteten Spielern (Vereinswechsel, vereinslos, Transferliste, Karriereende). */
export function checkShortlist(s: GameState) {
  const seen = (s.shortlistSeen ??= {});
  for (const id of [...(s.shortlist ?? [])]) {
    const now = statusKey(s, id), before = seen[id];
    seen[id] = now;
    if (!before || before === now) continue;
    const p = s.players[id];
    if (!p || p.retired) { addMessage(s, { from: 'Scouting', subject: `Beobachtet: ${p ? `${p.firstName} ${p.lastName}` : 'Spieler'} beendet die Karriere`, body: 'Der Spieler wurde von deiner Beobachtungsliste entfernt.', kind: 'scout' }); s.shortlist = s.shortlist!.filter(x => x !== id); continue; }
    const [bt, bl] = before.split('|');
    const name = `${p.firstName} ${p.lastName}`;
    if (!p.teamId && bt !== 'FA') addMessage(s, { from: 'Scouting', subject: `Beobachtet: ${name} ist vereinslos`, body: `${name} (OVR ${p.ovr}) ist jetzt Free Agent. Jetzt zuschlagen?`, kind: 'scout', playerId: p.id, action: { label: 'Verpflichten', route: `#/market/fa/${p.id}` } });
    else if (p.teamId && bt !== p.teamId) addMessage(s, { from: 'Scouting', subject: `Beobachtet: ${name} wechselt`, body: `${name} spielt jetzt für ${teamName(s.teams[p.teamId])}.`, kind: 'scout', playerId: p.id });
    else if (p.transferListed && bl === '0') addMessage(s, { from: 'Scouting', subject: `Beobachtet: ${name} steht auf der Transferliste`, body: `${teamName(s.teams[p.teamId!])} gibt ${name} ab. Ein Angebot könnte günstig sein.`, kind: 'scout', playerId: p.id, action: { label: 'Anfragen', route: `#/market/trade/${p.id}` } });
  }
}
