import { Trophy } from '../celebrate';
import { CoachLink } from '../coach';
import { teamName } from '../../world/state';
import { dec } from '../../world/format';
import { arenaCapacity } from '../../world/manage';
import { useState } from 'preact/hooks';
import { useGame } from '../store';
import { Seg } from '../components';
import { teamRatings } from '../../world/advanced';
import { Card, TeamBadge, Table, TeamLink } from '../components';
import { teamPlayers, fmtMoney } from '../../world/state';
import { standings, headCoach } from '../../world/season';
import { teamStrength } from '../../world/create';
import { playerCols } from './roster';
import { payroll } from '../../world/manage';
import { generateCoach, stars } from '../../data/generate';
import { Stars } from '../components';

export function TeamPage({ id }: { id: string }) {
  const s = useGame();
  const t = s.teams[id];
  if (!t) return <div class="empty">Team nicht gefunden.</div>;
  const ps = teamPlayers(s, id).filter(p => !p.youth);
  const row = standings(s, t.leagueId).find(r => r.team.id === id);
  const coach = headCoach(s, id);
  const lg = s.leagues[t.leagueId];
  void generateCoach;
  const [mode, setMode] = useState('overview');
  const tr = teamRatings(s, id);
  const recent = s.games.filter(g => g.played && (g.home === id || g.away === id)).slice(-6).reverse();
  return <div class="grid" style={{ gap: 14 }}>
    <div class="ph" style={{ ['--pc' as any]: t.colors[0] }}>
      <TeamBadge t={t} size={76} />
      <div><h1 style={{ margin: 0 }}>{teamName(t)}</h1><div class="muted">{lg.name}{t.conf ? ` · ${t.conf}` : ''}{t.domestic && s.leagues[t.domestic] ? (() => { const dr = standings(s, t.domestic!); const i = dr.findIndex(r => r.team.id === t.id); return <> + <a href={`#/standings/${t.domestic}`}>{s.leagues[t.domestic!].name}</a> (Platz {i + 1}, {dr[i]?.w ?? 0}–{dr[i]?.l ?? 0})</>; })() : null} · {t.arena} ({arenaCapacity(t).toLocaleString('de-DE')} Plätze){(() => { const hg = s.games.filter(x => x.played && x.home === t.id && x.att && !x.cup); return hg.length ? ` · Ø ${Math.round(hg.reduce((a, x) => a + x.att!, 0) / hg.length).toLocaleString('de-DE')} Zuschauer` : ''; })()}</div>
        <div class="small" style={{ marginTop: 6 }}>Head Coach: {coach ? <><CoachLink c={coach} /> <Stars n={stars(coach.rating)} /></> : '–'}</div></div>
      <div style={{ textAlign: 'right' }}><div class="num" style={{ fontSize: 34, fontWeight: 800 }}>{row ? `${row.w}–${row.l}` : ''}</div><div class="small muted">Stärke {teamStrength(s, id)} · Gehälter {fmtMoney(payroll(s, id), lg.currency)}</div></div>
    </div>
    {id === s.userTeamId && <div class="card small">Das ist dein Team. <a href="#/roster">Zum Kader →</a></div>}
    <div class="grid g2">
      <Card title="Saison in Zahlen">{tr.games === 0 ? <div class="muted">Noch keine Spiele.</div> : <dl class="kv">
        <dt>Offensiv-Rating</dt><dd class="num">{dec(tr.ortg, 1)}</dd><dt>Defensiv-Rating</dt><dd class="num">{dec(tr.drtg, 1)}</dd>
        <dt>Netto</dt><dd class={`num ${tr.net >= 0 ? 'good' : 'bad'}`}>{tr.net > 0 ? '+' : ''}{dec(tr.net, 1)}</dd><dt>Tempo</dt><dd class="num">{dec(tr.pace, 1)}</dd>
      </dl>}</Card>
      <Card title="Letzte Spiele">{recent.length === 0 ? <div class="muted">Noch keine Spiele.</div> : recent.map(g => { const h = g.home === id; const o = s.teams[h ? g.away : g.home]; const w = h ? g.score![0] > g.score![1] : g.score![1] > g.score![0]; return <div class="list-item small"><b class={w ? 'good' : 'bad'} style={{ width: 16 }}>{w ? 'S' : 'N'}</b><span class="dim">{h ? 'vs' : '@'}</span><TeamLink t={o} short />{(() => { const m = g.mini?.[h ? 0 : 1]; if (!m?.length) return null; const t = m.reduce((x, y) => ((y[4] as number) > (x[4] as number) ? y : x)); const p = s.players[t[0]]; return p ? <span class="muted ell" style={{ marginLeft: 8 }}><a href={`#/player/${p.id}`} style={{ color: 'inherit' }}>{p.lastName}</a> {t[4]} Pkt</span> : null; })()}<div class="spacer" /><a href={`#/game/${g.id}`} class="num">{h ? `${g.score![0]}:${g.score![1]}` : `${g.score![1]}:${g.score![0]}`}</a></div>; })}</Card>
    </div>
    {(t.retiredJerseys?.length ?? 0) > 0 && <Card title="Zurückgezogene Nummern"><div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{t.retiredJerseys!.map(j => <div class="jersey-wrap" title={`${j.gp} Spiele für den Klub`}><div class="jersey-ret" style={{ ['--c1' as any]: t.colors[0] }}><b>{j.no}</b></div><div class="small"><b>{j.name}</b></div><div class="small muted">seit {j.season}</div></div>)}</div></Card>}
    {t.leagueId === 'NBA' && <TeamPicksCard id={id} />}
    <Card title="Kader" right={<Seg value={mode} onChange={setMode} options={[['overview', 'Übersicht'], ['stats', 'Statistik']]} />}><Table rows={ps} cols={playerCols(s, mode, id)} initial={['ovr', -1]} /></Card>
    <ClubHistory id={id} />
  </div>;
}

const ss = (y: number) => `${y - 1}/${String(y).slice(2)}`;
/** Vereinsgeschichte seit Spielbeginn: Titel, Pokale, Hall-of-Famer */
function ClubHistory({ id }: { id: string }) {
  const s = useGame(); const t = s.teams[id];
  const titles = Object.values(s.leagues).flatMap(l => l.champions.filter(c => c.team === id).map(c => ({ season: c.season, what: `${l.name}-Meister` })));
  const cups = [...(s.cupHistory ?? []).filter(c => c.winner === id).map(c => ({ season: c.season, what: 'BBL-Pokal' })), ...(s.natCupHistory ?? []).filter(c => c.winner === id).map(c => ({ season: c.season, what: 'Nationaler Pokal' }))];
  const confs = (s.confTitles ?? []).filter(c => c.team === id).map(c => ({ season: c.season, what: `${c.conf === 'East' ? 'Eastern' : 'Western'} Conference Champion` }));
  const fmvp = (s.awards ?? []).filter(a => a.teamId === id && a.award === 'Finals MVP').map(a => ({ season: a.season, what: `Finals-MVP: ${a.name}` }));
  const all = [...titles, ...confs, ...fmvp, ...cups].sort((a, b) => b.season - a.season);
  const hof = (s.records?.legends ?? []).filter(l => l.hof && l.teams.includes(t.abbr)).sort((a, b) => b.peak - a.peak);
  const cr = s.records?.club?.[id];
  if (!all.length && !hof.length && !cr) return null;
  const lead = cr ? Object.entries(cr.career).sort((a, b) => b[1].pts - a[1].pts).slice(0, 8) : [];
  const SR: [('ppg' | 'rpg' | 'apg'), string][] = [['ppg', 'Punkte pro Spiel'], ['rpg', 'Rebounds pro Spiel'], ['apg', 'Assists pro Spiel']];
  return <div class="grid g2" style={{ alignItems: 'start' }}>
    {cr && <Card title={`Vereinsrekorde seit ${ss(s.records?.since ?? s.season)}`}>
      {cr.best && <div class="list-item"><span class="muted" style={{ width: 170 }}>Beste Saison</span><b class="num">{cr.best.label}</b><div class="spacer" /><span class="small dim num">{ss(cr.best.season)}</span></div>}
      {SR.map(([k, l]) => { const x = cr.season[k]; return x ? <div class="list-item"><span class="muted" style={{ width: 170 }}>{l}</span><b class="num">{x.label}</b><span style={{ marginLeft: 8 }}>{x.playerId && s.players[x.playerId] ? <a href={`#/player/${x.playerId}`}>{x.name}</a> : x.name}</span><div class="spacer" /><span class="small dim num">{ss(x.season)}</span></div> : null; })}
    </Card>}
    {lead.length > 0 && <Card title="Ewige Bestenliste (Punkte)">
      <table class="tbl"><thead><tr><th>#</th><th>Spieler</th><th class="r">Spiele</th><th class="r">Pkt</th><th class="r">Reb</th><th class="r">Ast</th><th class="r hide-s">Zeitraum</th></tr></thead>
        <tbody>{lead.map(([pid, x], i) => <tr><td class="num dim">{i + 1}</td><td>{s.players[pid] ? <a href={`#/player/${pid}`}>{x.name}</a> : x.name}</td><td class="r num">{x.gp}</td><td class="r num"><b>{x.pts}</b></td><td class="r num">{x.reb}</td><td class="r num">{x.ast}</td><td class="r num small dim hide-s">{x.first === x.last ? ss(x.first) : `${ss(x.first)} bis ${ss(x.last)}`}</td></tr>)}</tbody></table>
    </Card>}
    <Card title={`Titel seit Spielbeginn · ${titles.length + confs.length + cups.length}`}>{titles.length > 0 && <div class="row" style={{ gap: 4, marginBottom: 8, flexWrap: 'wrap' }}>{titles.map(x => <span title={`${x.what} ${ss(x.season)}`}><Trophy size={30} /></span>)}</div>}{all.length === 0 ? <div class="muted">Noch kein Titel.</div> : all.map(x => <div class="list-item"><span class="num dim" style={{ width: 64 }}>{ss(x.season)}</span><span>{x.what}</span></div>)}</Card>
    <Card title={`Hall-of-Famer des Klubs · ${hof.length}`}>{hof.length === 0 ? <div class="muted">Noch kein ehemaliger Spieler in der Hall of Fame.</div> : hof.slice(0, 10).map(l => <div class="list-item"><span class="pos">{l.pos}</span><span>{l.name}</span><div class="spacer" /><span class="small muted num">Peak {l.peak} · {l.titles} Titel</span></div>)}
      {hof.length > 0 && <a class="more small" href="#/history/hof">Zur Hall of Fame →</a>}</Card>
  </div>;
}

/** Draft-Picks des Teams: eigene, von anderen Teams erhaltene (markiert mit „von XXX“) sowie abgegebene eigene Picks. */
function TeamPicksCard({ id }: { id: string }) {
  const s = useGame();
  const owned = s.picks.filter(p => p.owner === id).sort((a, b) => a.season - b.season || a.round - b.round || (a.originalTeam === id ? -1 : 1) - (b.originalTeam === id ? -1 : 1));
  const sent = s.picks.filter(p => p.originalTeam === id && p.owner !== id).sort((a, b) => a.season - b.season || a.round - b.round);
  if (!owned.length && !sent.length) return null;
  const r1 = owned.filter(p => p.round === 1).length, r2 = owned.filter(p => p.round === 2).length;
  const years = [...new Set([...owned.map(p => p.season), ...sent.map(p => p.season)])].sort((a, b) => a - b);
  return <Card title="Draft-Picks" right={<span class="small muted">{r1}× R1 · {r2}× R2</span>}>
    <div class="grid" style={{ gap: 6 }}>{years.map(y => {
      const my = owned.filter(p => p.season === y);
      const out = sent.filter(p => p.season === y);
      return <div class="list-item small" style={{ flexWrap: 'wrap', gap: 6 }}>
        <b class="num" style={{ width: 42 }}>{y}</b>
        {my.map(p => {
          const traded = p.originalTeam !== id;
          return <span class={`pill ${traded ? 'good' : ''}`} title={traded ? `Erhalten von ${teamName(s.teams[p.originalTeam])}` : 'Eigener Pick'}>
            R{p.round}{traded ? <> (von <a href={`#/team/${p.originalTeam}`} style={{ color: 'inherit', fontWeight: 700 }}>{s.teams[p.originalTeam]?.abbr}</a>{p.prot ? `, Top-${p.prot}` : ''})</> : p.prot ? ` (Top-${p.prot})` : ''}
          </span>;
        })}
        {my.length === 0 && <span class="dim">keine eigenen</span>}
        {out.map(p => <span class="dim">· R{p.round} → <a href={`#/team/${p.owner}`} style={{ color: 'inherit' }}>{s.teams[p.owner]?.abbr}</a>{p.prot ? ` (Top-${p.prot})` : ''}</span>)}
      </div>;
    })}</div>
  </Card>;
}
