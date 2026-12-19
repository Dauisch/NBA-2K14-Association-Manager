import { teamName } from '../../world/state';
import { useState, useEffect } from 'preact/hooks';
import { useGame, commit } from '../store';
import { canScheduleFriendly, friendlyDays, scheduleFriendly, friendlies, MAX_FRIENDLIES } from '../../world/friendly';
import { Seg, TeamLink, Card, toast } from '../components';
import { fmtDate } from '../../world/state';
import { isDerby, isRevenge } from '../../world/season';
import { Icon } from '../icons';

export function SchedulePage() {
  const s = useGame();
  const [scope, setScope] = useState<'mine' | 'league'>('mine');
  const u = s.userTeamId;
  const lg = s.teams[u].leagueId, dom = s.teams[u].domestic;
  const [comp, setComp] = useState<'all' | 'main' | 'dom' | 'cup'>('all');
  const myGames = s.games.filter(g => g.home === u || g.away === u);
  const hasCup = myGames.some(g => g.cup && !g.friendly);
  const compOk = (g: typeof s.games[0]) => comp === 'all' || (comp === 'cup' ? !!g.cup && !g.friendly : !g.cup && (comp === 'main' ? g.league === lg : g.league === dom));
  const games = scope === 'mine' ? myGames.filter(compOk) : s.games.filter(g => !g.cup && g.league === (comp === 'dom' && dom ? dom : lg));
  const compOpts: [typeof comp, string][] = [['all', 'Alle'], ['main', s.leagues[lg].name], ...(dom ? [['dom', s.leagues[dom].name] as [typeof comp, string]] : []), ...(hasCup ? [['cup', 'Pokal'] as [typeof comp, string]] : [])];
  // Liga-Ansicht: um den aktuellen Tag herum
  // vor Saisonstart: um den ersten Spieltag herum
  const anchor = Math.max(s.day, games.find(g => !g.played)?.day ?? s.day) > s.day + 7 ? games.find(g => !g.played)!.day : s.day;
  const list = scope === 'league' ? games.filter(g => Math.abs(g.day - anchor) <= 7) : games;
  const shownOpts = scope === 'league' ? compOpts.filter(o => o[0] === 'main' || o[0] === 'dom') : compOpts.length > 2 ? compOpts : [];
  let lastDay = -1, lastMonth = '';
  const next = scope === 'mine' ? list.find(g => !g.played) : undefined;
  useEffect(() => { document.getElementById('next-game')?.scrollIntoView({ block: 'center' }); }, [scope]);
  return <div>
    <div class="page-h"><h1>Spielplan</h1><div class="spacer" />{shownOpts.length > 1 && <Seg value={comp} onChange={setComp} options={shownOpts} />}<Seg value={scope} onChange={v => { setScope(v); if (v === 'league' && comp !== 'dom') setComp('main'); }} options={[['mine', 'Mein Team'], ['league', 'Liga (±7 Tage)']]} /></div>
    {scope === 'mine' && !canScheduleFriendly(s) && <FriendlyCard />}
    <div class="card">
      {list.length === 0 && <div class="muted">Keine Spiele.</div>}
      {list.map(g => {
        const head = g.day !== lastDay && scope === 'league'; lastDay = g.day;
        const month = fmtDate(s, g.day, { month: 'long', year: 'numeric' });
        const mHead = scope === 'mine' && month !== lastMonth; lastMonth = month;
        const isNext = g === next;
        const mine = g.home === u || g.away === u;
        const won = g.score && mine ? ((g.home === u) === (g.score[0] > g.score[1])) : null;
        return <>
          {head && <div class="small muted" style={{ marginTop: 10, fontWeight: 700 }}>{fmtDate(s, g.day)}</div>}
          {mHead && <div class="small muted" style={{ marginTop: 12, marginBottom: 2, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.5px' }}>{month}</div>}
          <div class="list-item" id={isNext ? 'next-game' : undefined} style={{ background: isNext ? 'color-mix(in srgb, var(--team) 18%, transparent)' : g.day === s.day ? '#ffffff08' : undefined, borderRadius: isNext ? 8 : undefined }}>
            {scope === 'mine' && <span class="small muted" style={{ width: 120 }}>{fmtDate(s, g.day, { weekday: 'short', day: 'numeric', month: 'short' })}{dom && <span class="nat show-s" style={{ marginLeft: 6 }} title={g.cup ? 'Pokal' : s.leagues[g.league].name}>{g.cup ? 'Pokal' : g.league}</span>}</span>}
            <span style={{ flex: '1 1 0', minWidth: 0 }}><TeamLink t={s.teams[g.away]} /></span>
            <a href={g.played ? `#/game/${g.id}` : undefined} class="num" style={{ width: 90, textAlign: 'center', fontWeight: 700, color: won === null ? 'inherit' : won ? 'var(--good)' : 'var(--bad)' }}>{g.score ? `${g.score[1]} : ${g.score[0]}${g.ot ? '*' : ''}` : '@'}</a>
            <span style={{ flex: '1 1 0', minWidth: 0 }}><TeamLink t={s.teams[g.home]} /></span>
            {scope === 'mine' && <span class="row" style={{ width: s.ext2k ? 148 : 90, justifyContent: 'flex-end', gap: 4 }}>{isNext && s.ext2k && <a class="btn sm primary" href={`#/play2k/${g.id}`}>2K14</a>}{isNext && <a class="btn sm team" href="#/preview">Vorschau</a>}</span>}
            <span class="row hide-s" style={{ gap: 4, width: 190, flex: "none", justifyContent: "flex-end", flexWrap: "wrap" }}>{dom && scope === 'mine' && !g.cup && <span class="pill small hide-s">{g.league === 'EL' ? 'EuroLeague' : s.leagues[g.league].name}</span>}            {g.playoff && <span class="pill small hide-s">{g.playoff.label}</span>}{isDerby(s, g) && <span class="pill small bad hide-s"><Icon e="⚔️" /> Derby</span>}{isRevenge(s, g) && <span class="pill small bad hide-s"><Icon e="🔥" /> Revanche</span>}{g.cup && <span class={`pill small hide-s ${g.friendly ? '' : 'warn'}`}>{g.friendly ? '🤝' : '🏆'} {g.cup.replace('BBL-Pokal · ', 'Pokal · ')}</span>}</span>
          </div>
        </>;
      })}
    </div>
  </div>;
}

function FriendlyCard() {
  const s = useGame();
  const me = s.teams[s.userTeamId];
  const opps = Object.values(s.teams).filter(t => t.id !== me.id && (t.leagueId === me.leagueId || ['NBA', 'EL', 'BBL'].includes(t.leagueId)))
    .sort((a, b) => Number(b.leagueId === me.leagueId) - Number(a.leagueId === me.leagueId) || a.leagueId.localeCompare(b.leagueId) || a.city.localeCompare(b.city));
  const [opp, setOpp] = useState(opps[0]?.id ?? '');
  const days = opp ? friendlyDays(s, opp) : [];
  const [day, setDay] = useState<number | ''>('');
  const [home, setHome] = useState(true);
  const fr = friendlies(s);
  return <Card title={`Testspiele (${fr.length}/${MAX_FRIENDLIES})`}>
    <div class="row wrap" style={{ gap: 8, alignItems: 'center' }}>
      <select value={opp} onChange={e => { setOpp((e.target as HTMLSelectElement).value); setDay(''); }}>{opps.map(t => <option value={t.id}>{teamName(t)} ({s.leagues[t.leagueId].name})</option>)}</select>
      <select value={day} onChange={e => setDay(+(e.target as HTMLSelectElement).value)}><option value="">{days.length ? 'Termin wählen' : 'kein freier Termin'}</option>{days.map(d => <option value={d}>{fmtDate(s, d, { weekday: 'short', day: 'numeric', month: 'short' })}</option>)}</select>
      <Seg value={home ? 'h' : 'a'} onChange={v => setHome(v === 'h')} options={[['h', 'Heim'], ['a', 'Auswärts']]} />
      <button class="btn primary" disabled={day === ''} onClick={() => { const r = scheduleFriendly(s, opp, day as number, home); toast(r.text); if (r.ok) { setDay(''); commit(); } }}>Vereinbaren</button>
    </div>
    <div class="small dim" style={{ marginTop: 6 }}>Einspielen vor Saisonstart (zählt nicht für die Tabelle).</div>
  </Card>;
}
