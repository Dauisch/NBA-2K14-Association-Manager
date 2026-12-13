// Presse & Fans: Pressekonferenzen beantworten, Medienbild, Rückblick auf frühere Aussagen.
import { useState } from 'preact/hooks';
import { useGame, commit } from '../store';
import { Card } from '../components';
import { effText, finishPress } from '../../world/press';
import { fmtDate } from '../../world/state';
import { pressure, gmPost, GM_POSTS } from '../../world/social';
import { toast } from '../components';
import { Icon, leadingIcon, clean, type IconName } from '../icons';

export function PressPage() {
  const s = useGame();
  const ps = s.press;
  const open = ps?.open && !ps.open.done ? ps.open : null;
  const [last, setLast] = useState<string | null>(null);
  const media = ps?.media ?? 50;
  const t = s.teams[s.userTeamId];
  const done = ps?.past.find(c => c.id === last);
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Presse & Fans</h1></div>
    <div class="grid g4">
      <div class="tile"><span class="muted small">Medienbild</span><span class={`big ${media >= 60 ? 'good' : media < 40 ? 'bad' : ''}`}>{Math.round(media)}%</span><span class="small dim">{media >= 70 ? 'Die Presse mag dich' : media >= 45 ? 'Neutral' : 'Die Presse schießt gegen dich'}</span></div>
      <div class="tile"><span class="muted small">Fan-Stimmung</span><span class="big">{Math.round(t.fanMood)}%</span></div>
      <div class="tile"><span class="muted small">Vorstand</span><span class="big">{s.board.confidence}%</span></div>
      <div class="tile"><span class="muted small">Druck auf dich</span><span class={`big ${pressure(s) >= 60 ? 'bad' : pressure(s) <= 35 ? 'good' : ''}`}>{pressure(s)}%</span><span class="small dim">aus Fans, Vorstand und Presse</span></div>
    </div>
    {open ? <Card title={`Pressekonferenz · ${open.title}`}>
      <div class="grid" style={{ gap: 14 }}>
        {open.questions.map((q, qi) => <div>
          <div class="small muted">{q.who} fragt:</div>
          <div style={{ fontWeight: 700, margin: '2px 0 8px' }}>„{q.q}“</div>
          <div class="grid" style={{ gap: 6 }}>{q.answers.map((a, ai) => <button class={`choice ${q.picked === ai ? 'sel' : ''}`} onClick={() => { q.picked = ai; commit(); void qi; }}>
            <b>{a.label}</b><span class="small muted">{effText(s, a.eff)}</span>
          </button>)}</div>
        </div>)}
        <div class="row" style={{ gap: 8 }}>
          <button class="btn primary" disabled={open.questions.some(q => q.picked === undefined)} onClick={() => { const c = finishPress(s); commit(); if (c) setLast(c.id); }}>Pressekonferenz beenden</button>
          <span class="small dim">Die Pfeile zeigen die Richtung. Wie stark es wirkt, hängt von Charakter, Medienbild und Lage ab.</span>
        </div>
      </div>
    </Card> : done ? <Card title="Medienecho">
      <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}><Icon e="📰" /> {done.headline}</div>
      {done.summary?.map(x => <div class="small">• {x}</div>)}
    </Card> : <Card title="Pressekonferenz"><div class="muted">Gerade keine Pressekonferenz. Die Journalisten melden sich nach besonderen Spielen: Derbys, Playoffs, hohe Siege oder Niederlagen, Serien.</div></Card>}
    <FanNet />
    <Card title="Frühere Aussagen">
      {ps?.past.length ? ps.past.map(c => <div style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
        <div class="small muted">{fmtDate(s, c.day)} · {c.title}</div>
        <div><b>{c.headline}</b></div>
        {c.summary && <div class="small dim">{c.summary.join(' · ')}</div>}
      </div>) : <div class="muted">Noch keine Pressekonferenzen.</div>}
    </Card>
  </div>;
}

function Spark({ pts }: { pts: [number, number][] }) {
  if (pts.length < 3) return <div class="small muted">Der Verlauf füllt sich Woche für Woche.</div>;
  const W = 600, H = 80; const x0 = pts[0][0], x1 = pts[pts.length - 1][0] || x0 + 1;
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${((x - x0) / (x1 - x0 || 1)) * W},${H - (y / 100) * H}`).join(' ');
  return <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 80 }} preserveAspectRatio="none">
    <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#ffffff22" stroke-dasharray="4 4" />
    <path d={d} fill="none" stroke="var(--accent)" stroke-width="3" vector-effect="non-scaling-stroke" />
  </svg>;
}

const KIND_ICON: Record<string, IconName> = { fan: 'talk', press: 'news', player: 'ball', rival: 'versus', club: 'arena', gm: 'briefcase' };

function FanNet() {
  const s = useGame();
  const so = s.social;
  const [filter, setFilter] = useState<string>('all');
  const feed = (so?.feed ?? []).filter(p => filter === 'all' || p.kind === filter).slice(0, 40);
  const cool = so?.lastGmPost !== undefined && s.day - so.lastGmPost < 7;
  return <div class="grid g2" style={{ alignItems: 'start' }}>
    <Card title="Fan-Netz" right={<select value={filter} onChange={e => setFilter((e.target as HTMLSelectElement).value)}><option value="all">Alle</option><option value="fan">Fans</option><option value="player">Spieler</option><option value="press">Presse</option><option value="rival">Rivalen</option><option value="gm">Du</option></select>}>
      <div style={{ maxHeight: 560, overflow: 'auto' }}>
        {feed.length ? feed.map(p => <div style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
          <div class="small"><b><Icon n={KIND_ICON[p.kind]} class="dim" /> {p.playerId ? <a href={`#/player/${p.playerId}`}>{p.author}</a> : p.author}</b> <span class="muted">{p.handle} · {fmtDate(s, p.day, { day: 'numeric', month: 'short' })}</span></div>
          <div class={p.mood < 0 ? 'bad' : ''} style={{ margin: '2px 0' }}>{p.text}</div>
          <div class="small muted"><Icon e="♥" /> {p.likes.toLocaleString('de-DE')}</div>
        </div>) : <div class="muted">Noch keine Posts. Nach dem ersten Spiel geht es los.</div>}
      </div>
    </Card>
    <div class="grid" style={{ gap: 14 }}>
      <Card title="Fan-Stimmung (Verlauf)"><Spark pts={so?.hist ?? []} /><div class="small dim">Unter 30 % setzt die Kurve den Vorstand unter Druck (Vertrauen sinkt jede Woche), über 80 % stärkt sie dir den Rücken. {so?.followers ? `Follower: ${so.followers.toLocaleString('de-DE')}` : ''}</div></Card>
      <Card title="Selbst posten">
        <div class="grid" style={{ gap: 6 }}>{GM_POSTS.map(p => <button class="choice" disabled={cool} onClick={() => { toast(gmPost(s, p.id)); commit(); }}><b>{p.label}</b><span class="small muted">{p.text(s)}</span></button>)}</div>
        <div class="small dim" style={{ marginTop: 6 }}>{cool ? `Nächster Post in ${7 - (s.day - (so?.lastGmPost ?? 0))} Tagen.` : 'Ein Post pro Woche. In der Krise wirkt „Danke“ hohl, „Ruhe bewahren“ dagegen gut.'}</div>
      </Card>
    </div>
  </div>;
}
