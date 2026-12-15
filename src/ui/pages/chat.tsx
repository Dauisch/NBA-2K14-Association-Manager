import { ov } from '../components';
import { localConfig } from '../../world/chat';
import { dec } from '../../world/format';
import { useState, useRef, useEffect } from 'preact/hooks';
import { useGame, commit } from '../store';
import { Card, RB, Morale } from '../components';
import { teamPlayers } from '../../world/state';
import { chatWithPlayer, INTENT_NAMES, type ChatResult } from '../../world/chat';

const QUICK = ['Super gespielt, weiter so!', 'Ich erwarte mehr von dir.', 'Du bekommst mehr Spielzeit.', 'Wir wollen deinen Vertrag verlängern.', 'Kopf hoch, das wird wieder.', 'Wie geht es dir gerade?'];

export function ChatPage({ id }: { id?: string }) {
  const s = useGame();
  const mine = teamPlayers(s, s.userTeamId).sort((a, b) => b.ovr - a.ovr);
  const p = id ? s.players[id] : mine[0];
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<ChatResult | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const log = p ? s.chat[p.id] ?? [] : [];
  useEffect(() => { box.current?.scrollTo(0, 1e6); }, [log.length, p?.id]);
  if (!p) return <div class="empty">Kein Spieler.</div>;
  async function send(t: string) {
    if (!t.trim() || busy) return;
    setBusy(true); setText('');
    const r = await chatWithPlayer(s, p!, t.trim());
    setLast(r); setBusy(false); commit();
  }
  const loc = localConfig(s);
  const keyInfo = s.settings.aiProvider === 'local' ? (loc.model ? `Lokale KI: ${loc.model}` : 'Lokale KI: noch kein Modell gewählt') : s.settings.apiKey ? (s.settings.aiProvider === 'templates' ? 'Textvorlagen' : 'KI aktiv') : 'Textvorlagen (kein KI-Schlüssel)';
  return <div class="grid g3" style={{ alignItems: 'start' }}>
    <Card title="Spieler">
      {mine.map(x => <a href={`#/chat/${x.id}`} class="list-item" style={{ color: 'inherit', background: x.id === p.id ? '#ffffff10' : undefined, borderRadius: 8 }}>
        <RB v={ov(x)} size="sm" /><span>{x.firstName[0]}. {x.lastName}</span><div class="spacer" /><Morale p={x} />
      </a>)}
    </Card>
    <div class="card" style={{ gridColumn: 'span 2' }}>
      <div class="card-h"><h3>Gespräch mit {p.firstName} {p.lastName}</h3><div class="spacer" /><span class="small muted">Moral <Morale p={p} /> · {keyInfo} · <a href="#/settings">Einstellungen</a></span></div>
      <div class="chat" ref={box}>
        {log.length === 0 && <div class="muted small">Schreib {p.firstName} eine Nachricht. Lob, Kritik, Versprechen und Trost wirken sich auf die Moral aus – je nach Persönlichkeit.</div>}
        {log.map(m => <div class={`bubble ${m.role}`}>{m.text}</div>)}
        {busy && <div class="bubble player muted">schreibt…</div>}
      </div>
      {last && <div class="small muted" style={{ margin: '6px 0' }}>Erkannt: <b>{INTENT_NAMES[last.intent]}</b> · Moral {last.delta >= 0 ? '+' : ''}{dec(last.delta, Number.isInteger(last.delta) ? 0 : 1)} · Antwort: {last.source === 'vorlage' ? 'Vorlage' : last.source === 'lokal' ? 'lokale KI' : last.source}{last.error && <span class="bad"> · KI-Fehler: {last.error}</span>}</div>}
      <div class="row wrap" style={{ margin: '8px 0' }}>{QUICK.map(q => <button class="btn sm" disabled={busy} onClick={() => send(q)}>{q}</button>)}</div>
      <form class="row" onSubmit={e => { e.preventDefault(); send(text); }}>
        <input type="text" style={{ flex: 1 }} placeholder="Nachricht…" value={text} onInput={e => setText((e.target as HTMLInputElement).value)} />
        <button class="btn primary" disabled={busy || !text.trim()}>Senden</button>
      </form>
      {p.promises.length > 0 && <div class="small warn" style={{ marginTop: 8 }}>Offene Versprechen: {p.promises.map(x => x.text).join(', ')}</div>}
    </div>
  </div>;
}
