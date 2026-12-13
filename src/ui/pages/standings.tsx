import { teamName } from '../../world/state';
import { dec } from '../../world/format';
import { EURO_NAME } from '../../world/euro';
import { RankChart } from '../rankchart';
import { nationalDef } from '../../data/national';
import { NAT_CUP_NAME } from '../../world/natcup';
import { useState } from 'preact/hooks';
import { useGame, go } from '../store';
import { teamRatings } from '../../world/advanced';
import { teamStrength } from '../../world/create';
import type { GameState } from '../../world/state';
import { RELEGATION } from '../../world/relegation';
import { Seg, LeaguePicker, TeamLink, Card, TeamBadge } from '../components';
import { CUP_NAME } from '../../world/cup';
import { fmtDate } from '../../world/state';
import { standings, type StandingRow } from '../../world/season';
import type { LeagueId } from '../../engine/types';
import type { Series } from '../../world/state';

function StTable({ rows, me, cutoffs, down = 0 }: { rows: StandingRow[]; me: string; cutoffs: number[]; down?: number }) {
  return <div class="tbl-wrap st-wrap"><table class="tbl">
    <thead><tr><th>#</th><th>Team</th><th class="r">S</th><th class="r">N</th><th class="r">%</th><th class="r">GB</th><th class="r hide-s cq1">Pkt</th><th class="r hide-s cq1">Geg.</th><th class="r">Diff</th><th class="r hide-s cq2">Heim</th><th class="r hide-s cq2">Ausw.</th><th class="r">L10</th><th class="r">Serie</th></tr></thead>
    <tbody>{rows.map((r, i) => { const g = Math.max(1, r.w + r.l); const d = (r.pf - r.pa) / g; const none = r.w + r.l === 0; return <tr class={`${r.team.id === me ? 'me' : ''} ${cutoffs.includes(i + 1) ? 'cut' : ''} ${down && i + 1 === rows.length - down ? 'cut-down' : ''} ${down && i >= rows.length - down ? 'zone-down' : ''}`}>
      <td class="num dim">{i + 1}</td><td><TeamLink t={r.team} /></td><td class="r num">{r.w}</td><td class="r num">{r.l}</td><td class="r num">{none ? '–' : dec(r.pct, 3)}</td><td class="r num">{r.gb ? dec(r.gb, 1) : '–'}</td>
      <td class="r num hide-s cq1">{none ? '–' : dec((r.pf / g), 1)}</td><td class="r num hide-s cq1">{none ? '–' : dec((r.pa / g), 1)}</td><td class={`r num ${d > 0 ? 'good' : d < 0 ? 'bad' : ''}`}>{none ? '–' : `${d > 0 ? '+' : ''}${dec(d, 1)}`}</td>
      <td class="r num hide-s cq2">{r.home[0]}–{r.home[1]}</td><td class="r num hide-s cq2">{r.away[0]}–{r.away[1]}</td><td class="r num">{r.last10[0]}–{r.last10[1]}</td><td class="r num">{r.streak}</td>
    </tr>; })}</tbody>
  </table></div>;
}

function SeriesBox({ se }: { se: Series }) {
  const s = useGame();
  const A = s.teams[se.a], B = s.teams[se.b];
  const line = (t: typeof A, seed: number, w: number) => <div class="row" style={{ justifyContent: 'space-between', opacity: se.winner && se.winner !== t.id ? .45 : 1, fontWeight: se.winner === t.id ? 800 : 500 }}>
    <span class="row" style={{ gap: 6 }}><span class="dim small">{seed}</span><TeamLink t={t} short /></span><span class="num" style={{ fontSize: 18 }}>{w}</span>
  </div>;
  return <div class="card" style={{ padding: '8px 12px', borderColor: se.a === s.userTeamId || se.b === s.userTeamId ? 'var(--team)' : undefined }}>
    <div class="small dim">{se.label}{se.conf ? ` · ${se.conf}` : ''}</div>
    {line(A, se.seedA, se.winsA)}{line(B, se.seedB, se.winsB)}
  </div>;
}

/** Power Ranking: zu Saisonbeginn zählt die Kaderstärke, mit jedem Spiel mehr das Netto-Rating. */
function PowerRanking({ s, lgId }: { s: GameState; lgId: LeagueId }) {
  const rows = standings(s, lgId).map(r => ({ r, tr: teamRatings(s, r.team.id), str: teamStrength(s, r.team.id) }));
  const avgStr = rows.reduce((a, x) => a + x.str, 0) / Math.max(1, rows.length);
  const scored = rows.map(x => { const g = x.r.w + x.r.l, w = Math.min(1, g / 20); return { ...x, score: x.tr.net * w + (x.str - avgStr) * 1.6 * (1 - w) + (x.r.pct - 0.5) * 10 * w }; }).sort((a, b) => b.score - a.score);
  const preseason = [...rows].sort((a, b) => b.str - a.str).map(x => x.r.team.id);
  return <Card title="Power Ranking">
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Team</th><th class="r">Bilanz</th><th class="r">Net</th><th class="r">Kader</th><th class="r" title="Veränderung gegenüber der Einschätzung vor der Saison">±</th></tr></thead>
      <tbody>{scored.map((x, i) => { const d = preseason.indexOf(x.r.team.id) - i; return <tr class={x.r.team.id === s.userTeamId ? 'me' : ''}>
        <td class="num dim">{i + 1}</td><td><TeamLink t={x.r.team} /></td><td class="r num">{x.r.w}–{x.r.l}</td>
        <td class={`r num ${x.tr.net > 0 ? 'good' : x.tr.net < 0 ? 'bad' : ''}`}>{x.tr.games ? `${x.tr.net > 0 ? '+' : ''}${dec(x.tr.net, 1)}` : '–'}</td><td class="r num">{x.str}</td>
        <td class="r num">{d > 0 ? <span class="good">▲{d}</span> : d < 0 ? <span class="bad">▼{-d}</span> : <span class="dim">–</span>}</td>
      </tr>; })}</tbody></table></div>
    <div class="small dim" style={{ marginTop: 6 }}>Zu Saisonbeginn zählt vor allem die Kaderstärke, später das Netto-Rating (Punkte pro 100 Angriffe).</div>
  </Card>;
}

function CupView() {
  const s = useGame();
  const cup = s.cup;
  const me = s.userTeamId;
  const hist = [...(s.cupHistory ?? [])].reverse();
  return <div class="grid" style={{ gap: 14 }}>
    {!cup ? <Card title={CUP_NAME}><div class="muted">In dieser Saison findet kein Pokal statt.</div></Card> : <Card title={cup.winner ? `${CUP_NAME} · Sieger: ${teamName(s.teams[cup.winner])} ` : CUP_NAME}>
      <div class="small muted" style={{ marginBottom: 10 }}>Die 16 stärksten BBL-Kader, K.-o. in einem Spiel. Top Four (Halbfinale und Finale) an einem Wochenende am neutralen Ort. Pokalspiele zählen nicht für Tabelle und Statistik, bringen aber Prämien.</div>
      <Bracket rounds={cup.rounds} />
    </Card>}
    {hist.length > 0 && <Card title="Pokalsieger">
      {hist.map(h => <div class="list-item small"><span class="num muted" style={{ width: 70 }}>{h.season - 1}/{String(h.season).slice(2)}</span><b>{teamName(s.teams[h.winner])}</b><span class="muted">{h.score} gegen {s.teams[h.runnerUp]?.name}</span></div>)}
    </Card>}
  </div>;
}

function EuroView() {
  const s = useGame();
  const e = s.euro;
  const hist = [...(s.euroHistory ?? [])].reverse();
  return <div class="grid" style={{ gap: 14 }}>
    {!e ? <Card title={EURO_NAME}><div class="muted">In dieser Saison findet kein Europapokal statt.</div></Card> : <Card title={e.winner ? `${EURO_NAME} · Sieger: ${teamName(s.teams[e.winner])} ` : EURO_NAME}>
      <div class="small muted" style={{ marginBottom: 10 }}>16 Klubs aus BBL und den nationalen Ligen, die nicht in der EuroLeague spielen. K.-o. in einem Spiel unter der Woche. Zählt nicht für Tabelle und Statistik, bringt aber Prämien und Prestige.</div>
      <div class="row wrap small" style={{ gap: 6, marginBottom: 10 }}>{e.teams.map(id => <span class={`pill ${e.alive.includes(id) ? '' : 'dim'}`}>{s.teams[id].name} <span class="dim">{s.leagues[s.teams[id].leagueId].name}</span></span>)}</div>
      <Bracket rounds={e.rounds} />
    </Card>}
    {hist.length > 0 && <Card title="Europapokalsieger">
      {hist.map(h => <div class="list-item small"><span class="num muted" style={{ width: 70 }}>{h.season - 1}/{String(h.season).slice(2)}</span><b>{teamName(s.teams[h.winner])}</b><span class="muted">gegen {s.teams[h.runnerUp]?.name}</span></div>)}
    </Card>}
  </div>;
}

function Bracket({ rounds }: { rounds: { label: string; day: number; games: string[] }[] }) {
  const s = useGame();
  const me = s.userTeamId;
  return <div class="grid g4">{rounds.map(r => <div>
        <div class="small" style={{ fontWeight: 700, marginBottom: 6 }}>{r.label} <span class="dim">· {fmtDate(s, r.day, { day: 'numeric', month: 'short' })}</span></div>
        {r.games.map(id => s.games.find(g => g.id === id)).filter((g): g is NonNullable<typeof g> => !!g).map(g => {
          const w = g.score ? (g.score[0] > g.score[1] ? g.home : g.away) : null;
          const line = (tid: string, sc?: number) => <div class="row" style={{ gap: 6, fontWeight: w === tid ? 700 : 400, opacity: w && w !== tid ? 0.55 : 1, background: tid === me ? 'color-mix(in srgb, var(--team) 25%, transparent)' : undefined, borderRadius: 4, padding: '1px 4px' }}><TeamBadge t={s.teams[tid]} size={18} /><span class="ell">{s.teams[tid].name}</span><div class="spacer" /><span class="num">{sc ?? ''}</span></div>;
          return <a href={g.played ? `#/game/${g.id}` : undefined} class="card" style={{ display: 'block', padding: 8, marginBottom: 6, color: 'inherit' }}>{line(g.home, g.score?.[0])}{line(g.away, g.score?.[1])}</a>;
        })}
      </div>)}</div>;
}

export function StandingsPage({ league }: { league?: string }) {
  const [view, setView] = useState<'table' | 'power' | 'cup' | 'euro'>(() => { const v = sessionStorage.getItem('standingsView'); sessionStorage.removeItem('standingsView'); return v === 'cup' ? 'cup' : v === 'euro' ? 'euro' : 'table'; });
  const s = useGame();
  const me = s.userTeamId;
  const myT = s.teams[me];
  // Doppelstarter: vor dem ersten Spiel der Hauptliga zuerst die nationale Tabelle zeigen
  const lgId = (league as LeagueId) ?? (myT.domestic && !s.games.some(g => g.played && g.league === myT.leagueId) && s.games.some(g => g.played && g.league === myT.domestic) ? myT.domestic : myT.leagueId);
  const lg = s.leagues[lgId];
  const cut = lg.playIn ? [6, 10] : [lg.playoffTeams];
  const po = lg.playoffs;
  const rounds = po ? [...new Set(po.series.map(x => x.round))].sort() : [];
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Tabelle</h1><div class="spacer" />
      <Seg value={view === 'cup' && lgId !== 'BBL' ? 'table' : view} onChange={setView} options={[['table', 'Tabelle'], ['power', 'Power Ranking'], ...(lgId === 'BBL' ? [['cup', 'Pokal'] as ['cup', string]] : []), ...(s.euro && lgId !== 'NBA' && lgId !== 'EL' ? [['euro', 'Europapokal'] as ['euro', string]] : [])]} />
      <LeaguePicker s={s} value={lgId} onChange={v => go(`/standings/${v}`)} />
    </div>
    {view === 'power' && <PowerRanking s={s} lgId={lgId} />}
    {view === 'cup' && lgId === 'BBL' && <CupView />}
    {view === 'euro' && <EuroView />}
    {view === 'table' && po && <Card title={po.stage === 'done' ? `Playoffs · Meister: ${teamName(s.teams[po.champion!])} ` : 'Playoffs'}>
      {rounds.map(r => <div style={{ marginBottom: 10 }}>
        <div class="grid g4">{po.series.filter(x => x.round === r).map(se => <SeriesBox se={se} />)}</div>
      </div>)}
    </Card>}
    {view === 'table' && (() => { const c = s.natCups?.[lgId]; if (!c || c.season !== s.season) return null; const name = NAT_CUP_NAME[lgId];
      return <Card title={`${name} · Final Eight${c.winner ? ` · Sieger: ${teamName(s.teams[c.winner])}` : ''}`}>
        <div class="grid g3">{c.rounds.map(r => <div><div class="small muted" style={{ marginBottom: 4 }}>{r.label} · {fmtDate(s, r.day, { day: 'numeric', month: 'short' })}</div>
          {r.games.map(id => s.games.find(g => g.id === id)).filter(Boolean).map(g => <div class="row small" style={{ gap: 6, padding: '3px 0', fontWeight: g!.home === me || g!.away === me ? 700 : 400 }}>
            <span style={{ flex: 1 }}>{s.teams[g!.home].abbr} – {s.teams[g!.away].abbr}</span><span class="num">{g!.played ? `${g!.score![0]}:${g!.score![1]}` : '–'}</span></div>)}</div>)}</div>
      </Card>; })()}
    {view === 'table' && (lgId === 'NBA' ? <div class="grid g2 st-grid">
      {['East', 'West'].map(c => <Card title={c === 'East' ? 'Eastern Conference' : 'Western Conference'}><StTable rows={standings(s, 'NBA', c)} me={me} cutoffs={cut} /></Card>)}
    </div> : <Card title={lg.name}><StTable rows={standings(s, lgId)} me={me} cutoffs={cut} down={RELEGATION[lgId] ?? 0} /></Card>)}
    {view === 'table' && (s.teams[me].leagueId === lgId || s.teams[me].domestic === lgId) && <Card title="Saisonverlauf"><RankChart s={s} league={lgId} teamId={me} cut={cut} /></Card>}
    <div class="small dim">{lg.playIn ? "Gestrichelte Linien: Plätze 1–6 direkt in den Playoffs, 7–10 Play-In. " : `Gestrichelte Linie: die besten ${lg.playoffTeams} spielen die Playoffs (${nationalDef(lgId)?.rounds.map(r => `${r[0]} Best-of-${r[1]}`).join(", ") ?? ""}). `}{RELEGATION[lgId] ? `Rot: ${RELEGATION[lgId] === 1 ? 'der Letzte steigt' : `die letzten ${RELEGATION[lgId]} steigen`} ab. ` : ''}{lg.champions.length > 0 && `Letzte Meister: ${lg.champions.slice(-3).reverse().map(c => `${c.season}: ${c.name}`).join(' · ')}`}</div>
  </div>;
}
