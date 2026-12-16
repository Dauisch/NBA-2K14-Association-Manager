import { ov } from '../components';
import { localConfig } from '../../world/chat';
import { dec } from '../../world/format';
import { useState, useRef, useEffect } from 'preact/hooks';
import { useGame, commit } from '../store';
import { Card, RB, Morale, TeamBadge } from '../components';
import { Face } from '../portraits';
import { teamPlayers, teamName } from '../../world/state';
import type { Player } from '../../engine/types';
import { chatWithPlayer, INTENT_NAMES, type ChatResult } from '../../world/chat';

const QUICK = ['Super gespielt, weiter so!', 'Ich erwarte mehr von dir.', 'Du bekommst mehr Spielzeit.', 'Wir wollen deinen Vertrag verlängern.', 'Kopf hoch, das wird wieder.', 'Wie geht es dir gerade?'];

export function ChatPage({ id }: { id?: string }) {
  const s = useGame();
  const mine = teamPlayers(s, s.userTeamId).sort((a, b) => ov(b) - ov(a));
  const p = id ? s.players[id] : mine[0];
  const [q, setQ] = useState('');
  const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const hits = q.trim().length >= 2 ? Object.values(s.players).filter(x => x.teamId && s.teams[x.teamId]?.leagueId === 'NBA' || !x.teamId && !x.retired).filter(x => norm(`${x.firstName} ${x.lastName}`).includes(norm(q.trim()))).sort((a, b) => ov(b) - ov(a)).slice(0, 25) : null;
  const talked = Object.keys(s.chat).map(k => s.players[k]).filter(x => x && x.teamId !== s.userTeamId).slice(-8).reverse();
  const row = (x: Player) => <a href={`#/chat/${x.id}`} class="list-item" style={{ color: 'inherit', background: x.id === p?.id ? '#ffffff10' : undefined, borderRadius: 8 }}>
    <Face p={x} colors={x.teamId ? s.teams[x.teamId].colors : ['#444', '#888']} size={34} /><span class="ell">{x.firstName[0]}. {x.lastName}</span><RB v={ov(x)} size="sm" /><div class="spacer" />{x.teamId === s.userTeamId ? <Morale p={x} /> : <span class="small muted">{x.teamId ? s.teams[x.teamId].abbr : 'FA'}</span>}
  </a>;
  if (!p) return <div class="empty">Kein Spieler.</div>;
  return <div class="grid g3" style={{ alignItems: 'start' }}>
    <Card title="Gespräche">
      <input type="text" placeholder="Beliebigen Spieler suchen…" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} style={{ width: '100%', marginBottom: 8 }} />
      {hits ? (hits.length ? hits.map(row) : <div class="muted small">Kein Spieler gefunden.</div>) : <>
        {talked.length > 0 && <><div class="small muted" style={{ margin: '4px 0' }}>Andere Teams</div>{talked.map(row)}<div class="small muted" style={{ margin: '10px 0 4px' }}>Dein Kader</div></>}
        {mine.map(row)}
      </>}
    </Card>
    <div style={{ gridColumn: 'span 2' }}><ChatBox p={p} /></div>
  </div>;
}

/** Gespräch mit einem Spieler (eigener Kader: wirkt auf die Moral; fremde Spieler: Wechselgedanken, ohne Wirkung). */
export function ChatBox({ p, bare }: { p: Player; bare?: boolean }) {
  const s = useGame();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<ChatResult | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const log = s.chat[p.id] ?? [];
  const own = p.teamId === s.userTeamId;
  useEffect(() => { box.current?.scrollTo(0, 1e6); }, [log.length, p.id]);
  async function send(t: string) {
    if (!t.trim() || busy) return;
    setBusy(true); setText('');
    const r = await chatWithPlayer(s, p, t.trim());
    setLast(r); setBusy(false); commit();
  }
  const loc = localConfig(s);
  const keyInfo = s.settings.aiProvider === 'local' ? (loc.model ? `Lokale KI: ${loc.model}` : 'Lokale KI: noch kein Modell gewählt') : s.settings.apiKey ? (s.settings.aiProvider === 'templates' ? 'Textvorlagen' : 'KI aktiv') : 'Textvorlagen';
  const quick = own ? QUICK : QUICK_FOREIGN;
  return <div class={bare ? '' : 'card'}>
    {(() => { const tm = p.teamId ? s.teams[p.teamId] : null; const cols = tm ? tm.colors : ['#444', '#888']; return <div class="chat-head" style={{ ['--pc' as any]: cols[0], paddingRight: bare ? 40 : undefined }}>
      <Face p={p} colors={cols} size={96} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div class="chat-name">{p.firstName} {p.lastName}</div>
        <div class="row wrap" style={{ gap: 8, marginTop: 4 }}><span class="pos">{p.pos}</span>{tm ? <span class="row" style={{ gap: 6 }}><TeamBadge t={tm} size={20} /> {teamName(tm)}</span> : <span class="pill warn">Free Agent</span>}<span class="small muted">{s.season - p.born} Jahre</span>{p.jersey !== undefined && <span class="small muted">#{p.jersey}</span>}</div>
        <div class="small muted" style={{ marginTop: 6 }}>{own ? <>Moral <Morale p={p} /> · </> : null}{keyInfo} · <a href="#/settings">Einstellungen</a></div>
      </div>
      <div style={{ textAlign: 'center' }}><RB v={ov(p)} size="lg" /><div class="small muted">OVR</div></div>
    </div>; })()}
    <div class="chat" ref={box}>
      {log.length === 0 && <div class="muted small">{own ? `Schreib ${p.firstName} eine Nachricht. Lob, Kritik, Versprechen und Trost wirken sich auf die Moral aus, je nach Persönlichkeit.` : `${p.firstName} spielt nicht bei dir. Du kannst ausloten, ob ein Wechsel nach der Saison denkbar ist. Das Gespräch ändert nichts an seiner Moral.`}</div>}
      {log.map(m => m.role === 'player' ? <div class="msg-row"><Face p={p} colors={p.teamId ? s.teams[p.teamId].colors : ['#444', '#888']} size={30} /><div class="bubble player">{m.text}</div></div> : <div class={`bubble ${m.role}`}>{m.text}</div>)}
      {busy && <div class="msg-row"><Face p={p} colors={p.teamId ? s.teams[p.teamId].colors : ['#444', '#888']} size={30} /><div class="bubble player muted">{p.firstName} schreibt…</div></div>}
    </div>
    {last && own && <div class="small muted" style={{ margin: '6px 0' }}>Erkannt: <b>{INTENT_NAMES[last.intent]}</b> · Moral {last.delta >= 0 ? '+' : ''}{dec(last.delta, Number.isInteger(last.delta) ? 0 : 1)} · Antwort: {last.source === 'vorlage' ? 'Vorlage' : last.source}{last.error ? ` (KI-Fehler: ${last.error})` : ''}</div>}
    {last && !own && last.error && <div class="small warn" style={{ margin: '6px 0' }}>KI-Fehler: {last.error}. Antwort aus Vorlage.</div>}
    <div class="row wrap" style={{ margin: '8px 0' }}>{quick.map(q => <button class="btn sm" disabled={busy} onClick={() => send(q)}>{q}</button>)}</div>
    <form class="row" onSubmit={e => { e.preventDefault(); send(text); }}>
      <input type="text" style={{ flex: 1 }} placeholder="Nachricht…" value={text} onInput={e => setText((e.target as HTMLInputElement).value)} />
      <button class="btn primary" disabled={busy || !text.trim()}>Senden</button>
    </form>
    {own && p.promises.length > 0 && <div class="small warn" style={{ marginTop: 8 }}>Offene Versprechen: {p.promises.map(x => x.text).join(', ')}</div>}
  </div>;
}

const QUICK_FOREIGN = ['Wie zufrieden bist du gerade?', 'Kannst du dir einen Wechsel nach der Saison vorstellen?', 'Wir hätten eine große Rolle für dich.', 'Was ist dir bei deinem nächsten Team wichtig?'];
