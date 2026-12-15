import { ov } from '../components';
// Trade-Deadline: Countdown, eigene Lage (Käufer/Verkäufer), alle Deals der Saison mit Noten.
import { useState } from 'preact/hooks';
import { useGame } from '../store';
import { Card, Seg, TeamLink, Empty } from '../components';
import { deadlineStatus, seasonDeals, teamMode, type Deal, type DealSide } from '../../world/deadline';
import { rosterNeeds } from '../../world/needs';
import { fmtDate, fmtMoney, teamPlayers } from '../../world/state';
import type { GameState } from '../../world/state';
import { Icon } from '../icons';

const GRADE_CLS: Record<string, string> = { A: 'good', 'B+': 'good', B: '', C: '', D: 'bad', F: 'bad' };

function Side({ s, d, side }: { s: GameState; d: Deal; side: DealSide }) {
  const t = s.teams[side.team];
  const cur = s.leagues[d.league]?.currency ?? 'EUR';
  return <div style={{ flex: 1, minWidth: 200 }}>
    <div class="row" style={{ gap: 6, alignItems: 'center' }}>
      <span class={`pill ${GRADE_CLS[side.grade]}`} style={{ fontWeight: 800, minWidth: 28, textAlign: 'center' }} title="Note aus Sicht dieses Teams">{side.grade}</span>
      {t ? <TeamLink t={t} /> : side.team}<span class="small dim">bekommt</span>
    </div>
    <div class="small" style={{ marginTop: 4 }}>
      {side.gets.map(p => <div><a href={`#/player/${p.id}`}>{p.name}</a> <span class="dim">{p.pos} · OVR {s.players[p.id] ? ov(s.players[p.id]) : p.ovr} · {p.age} J.</span></div>)}
      {side.picks ? <div>{side.picks} Draft-Pick{side.picks > 1 ? 's' : ''}</div> : null}
      {side.fee ? <div>{fmtMoney(side.fee, cur)} Ablöse</div> : null}
      {!side.gets.length && !side.picks && !side.fee && <div class="dim">–</div>}
    </div>
  </div>;
}

export function DeadlinePage() {
  const s = useGame();
  const ul = s.teams[s.userTeamId].leagueId;
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const st = deadlineStatus(s);
  const deals = seasonDeals(s, scope === 'mine' ? ul : undefined);
  const late = deals.filter(d => d.day >= st.day - 7 && d.day <= st.day);
  const mode = s.phase === 'offseason' ? 'mid' : teamMode(s, s.userTeamId);
  const open = s.offers.filter(o => o.status === 'open' && o.toTeam === s.userTeamId);
  const listed = teamPlayers(s, s.userTeamId).filter(p => p.transferListed).length;
  const need = rosterNeeds(s)[0];
  const myGrades = seasonDeals(s).filter(d => d.user).map(d => d.a.grade);
  const head = s.phase === 'offseason' ? 'Offseason: Trades sind jederzeit möglich' : !st.open ? `Vorbei seit ${fmtDate(s, st.day)}` : st.left === 0 ? 'HEUTE: letzte Chance bis heute Abend' : st.left === 1 ? 'Morgen ist Deadline-Tag' : `Noch ${st.left} Tage (${fmtDate(s, st.day)})`;
  const MODE_TXT = {
    buyer: ['Käufer', 'Ihr steht oben. Jetzt ist die Zeit, mit einem erfahrenen Spieler nachzulegen: Verkäufer geben Routiniers gegen Talente oder Ablöse ab.'],
    seller: ['Verkäufer', 'Ihr steht unten. Teams von oben zahlen für Routiniers gut: ein Verkauf bringt Talente, Picks oder Geld für den Umbau.'],
    mid: ['Mittelfeld', 'Ihr steht im Mittelfeld. Gezielt eine Lücke schließen oder still halten; beides ist vertretbar.'],
  } as const;
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Trade-Deadline</h1><div class="spacer" /><Seg value={scope} onChange={setScope} options={[['mine', 'Meine Liga'], ['all', 'Alle Ligen']]} /></div>
    <div class="grid g4">
      <div class="tile"><span class="muted small">Deadline</span><span class={`big ${st.open && st.left <= 1 && s.phase !== 'offseason' ? 'bad' : ''}`} style={{ fontSize: 18 }}>{head}</span></div>
      <div class="tile"><span class="muted small">Eure Rolle</span><span class="big">{MODE_TXT[mode][0]}</span><span class="small dim">nach Tabellenplatz</span></div>
      <a class="tile" href="#/market/offers"><span class="muted small">Offene Angebote</span><span class={`big ${open.length ? 'good' : ''}`}>{open.length}</span><span class="small dim">{listed} Spieler auf dem Trade-Block</span></a>
      <div class="tile"><span class="muted small">Eure Trades</span><span class="big">{myGrades.length}</span><span class="small dim">{myGrades.length ? `Noten: ${myGrades.join(', ')}` : 'noch keiner in dieser Saison'}</span></div>
    </div>
    <Card title="Eure Lage">
      <div class="grid" style={{ gap: 8 }}>
        <div>{MODE_TXT[mode][1]}</div>
        {need && need.weight > 3 && <div class="small"><Icon e={need.icon} /> Co-Trainer: {need.text}</div>}
        <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <a class="btn primary" href="#/market/trade">Trade-Finder</a>
          <a class="btn" href="#/market/offers">Angebote ({open.length})</a>
          <a class="btn" href="#/market/search">Spielersuche</a>
        </div>
      </div>
    </Card>
    {late.length > 0 && <Card title={`Deadline-Woche: ${late.length} Deal${late.length > 1 ? 's' : ''}`}>
      <DealList s={s} deals={late} />
    </Card>}
    <Card title={`Alle Trades der Saison (${deals.length})`} right={<span class="small dim">Noten aus Sicht jedes Teams: Käufer schätzen fertige Spieler, Verkäufer junge</span>}>
      {deals.length ? <DealList s={s} deals={deals.filter(d => !late.includes(d))} /> : <Empty>Noch keine Trades in dieser Saison.</Empty>}
    </Card>
  </div>;
}

function DealList({ s, deals }: { s: GameState; deals: Deal[] }) {
  if (!deals.length) return <div class="small dim">Alle Deals stehen oben in der Deadline-Woche.</div>;
  return <div class="grid" style={{ gap: 10 }}>
    {deals.map(d => <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8, background: d.user ? 'var(--panel2)' : undefined, borderRadius: d.user ? 6 : undefined, padding: d.user ? '8px 6px 0' : undefined }}>
      <div class="small muted" style={{ marginBottom: 4 }}>{fmtDate(s, d.day)} · {s.leagues[d.league]?.name ?? d.league}{d.user ? ' · euer Trade' : ''}{d.kind === 'kauf' ? ' · Kauf' : ''}</div>
      <div class="row" style={{ gap: 14, flexWrap: 'wrap' }}><Side s={s} d={d} side={d.a} /><Side s={s} d={d} side={d.b} /></div>
    </div>)}
  </div>;
}
