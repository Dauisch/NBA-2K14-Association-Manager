import { useState } from 'preact/hooks';
import { useGame, commit } from '../store';
import { Card, Seg, toast, TeamBadge } from '../components';
import type { GameState } from '../../world/state';
import { teamShort } from '../../world/state';
import { resolveEvent } from '../../world/events';
import { go } from '../store';
import { Icon, leadingIcon, clean, type IconName } from '../icons';

/** Führendes Emoji im Betreff als Symbol verwenden (statt doppelt anzuzeigen). */
const lead = (t: string): [string | undefined, string] => { const m = t.match(/^(\p{Extended_Pictographic}\uFE0F?)\s*(.*)$/u); return m ? [m[1], m[2]] : [undefined, t]; };
const ICON: Record<string, IconName> = { info: 'info', game: 'ball', injury: 'injury', contract: 'contract', transfer: 'transfer', board: 'board', player: 'user', scout: 'scout', staff: 'staff' };

const x2icon = (m: { subject: string; kind?: string; event?: { done?: boolean } }): IconName => m.event && !m.event.done ? 'help' : leadingIcon(m.subject) ?? ICON[m.kind ?? 'info'];

/** Aufgabe = offene Entscheidung oder ungelesene Nachricht mit Handlungsknopf */
const isTodo = (m: { read: boolean; action?: unknown; event?: { done: boolean } }) => (!!m.event && !m.event.done) || (!!m.action && !m.read);


/** Spielbericht im Posteingang als kleine Ergebniskarte: Teams, Endstand, Viertel, beste Werfer beider Teams. */
function GameMini({ s, gid }: { s: GameState; gid: string }) {
  const g = s.games.find(x => x.id === gid);
  if (!g || !g.played || !g.score) return null;
  const st = s.stored[g.id];
  const T = [s.teams[g.home], s.teams[g.away]];
  const me = g.home === s.userTeamId ? 0 : 1;
  const won = g.score[me] > g.score[1 - me];
  const nq = st?.quarters?.[0]?.length ?? 0;
  const top = (i: number) => st ? [...st.box[i]].sort((a, b) => b.pts - a.pts).slice(0, 3) : [];
  return <div class="gmini">
    <div class="gmini-head">
      {[0, 1].map(i => <a href={`#/team/${T[i].id}`} class={`gmini-team ${i ? 'r' : ''}`}><TeamBadge t={T[i]} size={30} /><span>{teamShort(T[i])}</span></a>)}
      <div class="gmini-score num"><b class={g.score[0] > g.score[1] ? '' : 'dim'}>{g.score[0]}</b><span class="dim">:</span><b class={g.score[1] > g.score[0] ? '' : 'dim'}>{g.score[1]}</b>{g.ot ? <span class="small dim"> n. V.</span> : null}</div>
    </div>
    <div class="row" style={{ justifyContent: 'center', marginTop: 4 }}><span class={`pill ${won ? 'good' : 'bad'}`}>{won ? 'Sieg' : 'Niederlage'}</span></div>
    {nq > 0 && <table class="tbl gmini-q"><thead><tr><th></th>{st!.quarters[0].map((_, i) => <th class="r">{i < 4 ? `Q${i + 1}` : `OT${i > 4 ? i - 3 : ''}`}</th>)}<th class="r">Ges.</th></tr></thead>
      <tbody>{[0, 1].map(i => <tr><td>{T[i].abbr}</td>{st!.quarters[i].map(v => <td class="r num">{v}</td>)}<td class="r num"><b>{g.score![i]}</b></td></tr>)}</tbody></table>}
    {st && <div class="gmini-top">{[0, 1].map(i => <div><div class="small muted" style={{ marginBottom: 4 }}>{T[i].abbr}</div>
      {top(i).map(b => <div class="row small" style={{ gap: 6 }}><a href={`#/player/${b.id}`} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.name}</a><span class="num">{b.pts} Pkt</span><span class="num dim">{b.orb + b.drb} Reb</span><span class="num dim">{b.ast} Ast</span></div>)}</div>)}</div>}
  </div>;
}

export function InboxPage({ id }: { id?: string }) {
  const s = useGame();
  const [sel, setSel] = useState<string | null>(id ?? s.inbox[0]?.id ?? null);
  const [filter, setFilter] = useState('all');
  const todo = s.inbox.filter(isTodo).length;
  const list = s.inbox.filter(m => filter === 'all' || (filter === 'unread' ? !m.read : filter === 'todo' ? isTodo(m) : m.kind === filter));
  const m = s.inbox.find(x => x.id === sel);
  if (m && !m.read) { m.read = true; setTimeout(() => commit(), 0); }
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Posteingang</h1><div class="spacer" />
      <Seg value={filter} onChange={f => { setFilter(f); const first = s.inbox.find(m => f === 'all' || (f === 'unread' ? !m.read : f === 'todo' ? isTodo(m) : m.kind === f)); setSel(first?.id ?? null); }} options={[['all', 'Alle'], ['unread', 'Ungelesen'], ['todo', `Aufgaben${todo ? ` (${todo})` : ''}`], ['game', 'Spiele'], ['transfer', 'Transfers'], ['injury', 'Verletzungen']]} />
      <button class="btn sm" onClick={() => { s.inbox.forEach(x => (x.read = true)); commit(); }}>Alle gelesen</button>
    </div>
    <div class="grid inbox-grid" style={{ alignItems: 'start' }}>
      <div class="card" style={{ padding: 6, maxHeight: '75vh', overflow: 'auto' }}>
        {list.length === 0 && <div class="muted" style={{ padding: 10 }}>Keine Nachrichten.</div>}
        {list.map(x => <button class={`list-item msg ${x.read ? '' : 'unread'}`} onClick={() => setSel(x.id)} style={{ width: '100%', background: x.id === sel ? '#ffffff10' : 'none', border: 0, color: 'inherit', textAlign: 'left', cursor: 'pointer', borderRadius: 8 }}>
          <Icon n={x.event && !x.event.done ? 'help' : leadingIcon(x.subject) ?? ICON[x.kind ?? 'info']} size={17} class="msg-ic" />
          <div style={{ minWidth: 0 }}><div class="subj" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lead(x.subject)[1]}</div><div class="small dim">{x.from} · {x.date}</div></div>
        </button>)}
      </div>
      {m ? <Card class="inbox-read" icon={x2icon(m)} title={m.from}>
        <h2>{clean(m.subject)}</h2><div class="small dim" style={{ marginBottom: 10 }}>{m.date}</div>
        {(() => { const gid = m.kind === 'game' && m.action?.route.startsWith('#/game/') ? m.action.route.slice(7) : ''; const mini = gid ? <GameMini s={s} gid={gid} /> : null;
          const body = mini && s.stored[gid] ? clean(m.body).split('\n').filter(l => !/^(Viertel|Bester Spieler|Topscorer)/.test(l)).map(l => l.replace(/^Wurfquote/, 'Unsere Wurfquote')).join('\n') : clean(m.body);
          return <>{mini}<p style={{ whiteSpace: 'pre-wrap' }}>{body}</p></>; })()}
        {m.event && !m.event.done && <div class="grid" style={{ gap: 8, margin: '6px 0 12px' }}>
          {m.event.choices.map((ch, i) => <button class="choice" onClick={() => { const r = resolveEvent(s, m, i); commit(); if (r) toast(r); if (ch.effect === 'talk') go('/contracts'); }}>
            <b>{ch.label}</b><span class="small muted">{ch.hint}</span>
          </button>)}
        </div>}
        {m.event?.done && <div class="pill good" style={{ marginBottom: 10 }}>{m.event.picked !== undefined ? `Entschieden: ${m.event.choices[m.event.picked]?.label}` : 'Verfallen'}{m.event.result ? ` – ${m.event.result}` : ''}</div>}
        <div class="row wrap">
          {m.action && <a class="btn primary" href={m.action.route}>{m.action.label}</a>}
          {m.playerId && <a class="btn" href={`#/player/${m.playerId}`}>Zum Spieler</a>}
        </div>
      </Card> : <div class="card empty inbox-read"><Icon n="mail" size={28} class="dim" /><div style={{ marginTop: 8 }}>Wähle links eine Nachricht aus.</div></div>}
    </div>
  </div>;
}
