import { ov } from '../components';
import { dec } from '../../world/format';
import { RecapCard } from './offseason';
import { NAT_CUP_NAME } from '../../world/natcup';
import { useState } from 'preact/hooks';
import { useGame, commit } from '../store';
import { TacticsEditor } from '../tactics-editor';
import { Card, TeamLink, Seg, LeaguePicker, Flag } from '../components';
import type { LeagueId } from '../../engine/types';
import { records, REC_LABEL, SEASON_LABEL, type RecKey, type SeasonKey } from '../../world/records';
import { fmtDate, fmtMoney } from '../../world/state';
import { ACHIEVEMENTS } from '../../world/achievements';
import { standings, headCoach } from '../../world/season';

import { NAT_NAME, nationalRoster, nationStrength, tournamentFor, nationalPool, EUROPE, natPreview, natSalary } from '../../world/national';
import { Icon } from '../icons';
import { resolveNbaHistory } from '../../data/nba-history';

const seasonStr = (y: number) => `${y - 1}/${String(y).slice(2)}`;

const AW_ORD = ['Finals MVP', 'Most Valuable Player', 'MVP', 'Defensive Player of the Year', 'Rookie of the Year', 'Sixth Man of the Year', 'Most Improved Player', 'Coach of the Year'];
const awOrd = (a: string) => { const i = AW_ORD.findIndex(x => a.startsWith(x)); return i < 0 ? 99 : i; };
const awShort = (a: string) => a.replace('Finals MVP', 'FMVP').replace('Most Valuable Player', 'MVP').replace('Defensive Player of the Year', 'DPOY').replace('Rookie of the Year', 'ROY').replace('Sixth Man of the Year', '6MOY').replace('Most Improved Player', 'MIP').replace('Coach of the Year', 'COY');

type Tab = 'club' | 'records' | 'career' | 'hof' | 'achievements' | 'national' | 'tx';
export function HistoryPage({ tab: initial }: { tab?: string }) {
  const s = useGame();
  const [tab, setTab] = useState<Tab>((['club', 'records', 'career', 'hof', 'achievements', 'national'].includes(initial ?? '') ? initial : 'club') as Tab);
  const [lg, setLg] = useState<LeagueId>(s.teams[s.userTeamId].leagueId);
  const [awLg, setAwLg] = useState<LeagueId>(s.teams[s.userTeamId].leagueId);
  const r = records(s);
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Historie</h1><div class="spacer" />
      <Seg value={tab} onChange={setTab} options={[['club', 'Saisons & Titel'], ['records', 'Rekorde'], ['career', 'Ewige Bestenliste'], ['hof', 'Hall of Fame'], ...(Object.keys(s.leagues).length > 1 ? [['national', 'Nationalteams']] as [Tab, string][] : []), ['achievements', 'Erfolge'], ['tx', 'Transaktionen']]} />
    </div>

    {tab === 'tx' && <Card title="Transaktionen deines Klubs">
      {!(s.txlog ?? []).length ? <div class="muted">Noch keine Transaktionen. Verpflichtungen, Trades, Verlängerungen, Entlassungen und Draft-Picks erscheinen hier.</div> :
        [...new Set((s.txlog ?? []).map(x => x.season))].map(season => <div style={{ marginBottom: 12 }}>
          <div class="small muted" style={{ margin: '4px 0' }}>Saison {season - 1}/{String(season).slice(2)}</div>
          {(s.txlog ?? []).filter(x => x.season === season).map(x => <div class="list-item small"><Icon e={x.icon} class="dim" style={{ width: 22, justifyContent: 'center' }} /><span class="dim num" style={{ width: 86 }}>{fmtDate(s, x.day, { day: 'numeric', month: 'short', year: '2-digit' })}</span>
            <span style={{ flex: 1, minWidth: 0 }}>{x.pid && s.players[x.pid] ? <a href={`#/player/${x.pid}`} style={{ color: 'inherit' }}>{x.text}</a> : x.text}</span></div>)}
        </div>)}
    </Card>}
    {tab === 'achievements' && <Card title={`Erfolge · ${Object.keys(s.achievements ?? {}).length} von ${ACHIEVEMENTS.length}`}>
      <div class="grid g2" style={{ gap: 10 }}>{ACHIEVEMENTS.map(a => { const d = s.achievements?.[a.id]; return <div class={`ach ${d !== undefined ? 'done' : ''}`}>
        <Icon e={a.icon} size={24} class="ach-ic" /><div style={{ minWidth: 0 }}><b>{a.name}</b><div class="small muted">{a.desc}</div>{d !== undefined && <div class="small good">✓ {fmtDate(s, d, { day: 'numeric', month: 'short', year: 'numeric' })}</div>}</div>
      </div>; })}</div>
    </Card>}

    {tab === 'club' && <>
      {(s.recaps ?? []).slice().reverse().map((r, i) => <details open={i === 0}><summary class="small" style={{ cursor: 'pointer', margin: '4px 0' }}><Icon e="📖" /> Rückblick {r.season - 1}/{String(r.season).slice(2)}</summary><RecapCard s={s} season={r.season} /></details>)}
      <Card title="Deine Saisons">
        {(() => { const ut = s.teams[s.userTeamId]; const live = s.phase !== 'offseason' ? (() => { const st = standings(s, ut.leagueId, ut.conf); const i = st.findIndex(r => r.team.id === ut.id); return { w: st[i]?.w ?? 0, l: st[i]?.l ?? 0, rank: i + 1 }; })() : null;
          return <table class="tbl"><thead><tr><th>Saison</th><th>Liga</th><th class="r">Bilanz</th><th>Ergebnis</th></tr></thead>
          <tbody>{live && <tr><td>{seasonStr(s.season)}</td><td>{s.leagues[ut.leagueId].name}</td><td class="r num">{live.w}–{live.l}</td><td class="muted">läuft{live.w + live.l > 0 ? ` · Platz ${live.rank}` : ''}{live.w + live.l > 0 && ut.conf ? ` im ${ut.conf === 'East' ? 'Osten' : 'Westen'}` : ''}</td></tr>}{[...s.history].reverse().map(h => <tr><td>{seasonStr(h.season)}</td><td>{s.leagues[h.league].name}</td><td class="r num">{h.wins}–{h.losses}</td><td>{h.result === 'Meister' ? 'Meister' : h.result}</td></tr>)}</tbody></table>; })()}
        {(s.teams[s.userTeamId].retiredJerseys?.length ?? 0) > 0 && <div class="small" style={{ marginTop: 10 }}><Icon e="👕" /> Zurückgezogene Nummern: {s.teams[s.userTeamId].retiredJerseys!.map(j => `${j.no} (${j.name})`).join(', ')}</div>}
      </Card>
      {(() => {
        const ls = Object.values(s.leagues);
        const nbaHist = resolveNbaHistory(s);
        if (s.ext2k && s.leagues.NBA && nbaHist.length > 0) {
          const liveChamps = s.leagues.NBA.champions;
          const liveSeasons = new Set(liveChamps.map(c => c.season));
          const liveAwards = (s.awards ?? []).filter(a => a.league === 'NBA');
          type Row = {
            season: number;
            champ: { teamId?: string; label: string } | null;
            pick: (kind: string) => { playerId: string; name: string; abbr: string } | null;
          };
          const rows: Row[] = [
            ...liveChamps.map(c => ({
              season: c.season,
              champ: { teamId: c.team, label: c.name },
              pick: (kind: string) => {
                const a = liveAwards.find(x => x.season === c.season && x.award.startsWith(kind));
                return a ? { playerId: a.playerId, name: a.name, abbr: s.teams[a.teamId]?.abbr ?? '' } : null;
              },
            })),
            ...nbaHist.filter(h => !liveSeasons.has(h.season)).map(h => ({
              season: h.season,
              champ: h.champTeam ? { teamId: h.champTeam.id, label: h.champAbbr } : { label: h.champAbbr },
              pick: (kind: string) => {
                const w = h.awards.find(x => x.award.startsWith(kind));
                return w?.player ? { playerId: w.player.id, name: `${w.player.firstName} ${w.player.lastName}`, abbr: w.teamAbbr } : null;
              },
            })),
          ].sort((a, b) => b.season - a.season);
          const cell = (x: { playerId: string; name: string; abbr: string } | null) =>
            !x ? <span class="dim">–</span> : <><a href={`#/player/${x.playerId}`}>{x.name}</a> <span class="small dim">{x.abbr}</span></>;
          return <Card title="NBA-Meister & Haupt-Awards (ab 2017/18)">
            <div class="tbl-wrap"><table class="tbl">
              <thead><tr><th>Saison</th><th>Meister</th><th>Finals MVP</th><th>MVP</th><th>DPOY</th><th>ROY</th></tr></thead>
              <tbody>{rows.map(row => <tr key={row.season}>
                <td class="num"><b>{seasonStr(row.season)}</b></td>
                <td>{row.champ?.teamId && s.teams[row.champ.teamId] ? <TeamLink t={s.teams[row.champ.teamId]} /> : row.champ?.label ?? '–'}</td>
                <td class="small">{cell(row.pick('Finals MVP'))}</td>
                <td class="small">{cell(row.pick('Most Valuable Player') ?? row.pick('MVP'))}</td>
                <td class="small">{cell(row.pick('Defensive Player'))}</td>
                <td class="small">{cell(row.pick('Rookie of the Year'))}</td>
              </tr>)}</tbody>
            </table></div>
          </Card>;
        }
        const seasons = [...new Set(ls.flatMap(l => l.champions.map(c => c.season)))].sort((a, b) => b - a).slice(0, 5);
        return <Card title="Meister">{seasons.length === 0 ? <div class="muted">Noch keine Meister: Die erste Saison läuft. Nach den Finals stehen hier die Titelträger aller Ligen.</div> :
          <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Liga</th>{seasons.map(se => <th>{seasonStr(se)}</th>)}</tr></thead>
          <tbody>{ls.map(l => <tr><td class="muted">{l.name}</td>{seasons.map(se => { const c = l.champions.find(x => x.season === se); return <td>{!c ? <span class="dim">–</span> : s.teams[c.team] ? <TeamLink t={s.teams[c.team]} /> : c.name}</td>; })}</tr>)}</tbody></table></div>}</Card>;
      })()}
      <div class="grid g2" style={{ alignItems: 'start' }}>{(s.cupHistory?.length ?? 0) > 0 && <Card title="BBL-Pokal – Sieger">
        {[...s.cupHistory!].reverse().map(c => <div class="list-item"><span class="num dim" style={{ width: 70 }}>{seasonStr(c.season)}</span>{s.teams[c.winner] ? <TeamLink t={s.teams[c.winner]} /> : c.winner}<div class="spacer" /><span class="small muted num">{c.score}</span></div>)}
      </Card>}{(s.natCupHistory?.length ?? 0) > 0 && <Card title="Nationale Pokale – Sieger">
        {[...s.natCupHistory!].reverse().slice(0, 24).map(c => <div class="list-item small"><span class="num dim" style={{ width: 60 }}>{seasonStr(c.season)}</span><span class="dim" style={{ width: 130 }}>{NAT_CUP_NAME[c.league]}</span>{s.teams[c.winner] ? <TeamLink t={s.teams[c.winner]} /> : c.winner}<div class="spacer" /><span class="muted num">{c.score}</span></div>)}
      </Card>}</div>
      {(() => {
        const liveAw = (s.awards ?? []).filter(a => a.league === awLg && !a.award.startsWith('All-'));
        const liveSeasons = new Set(liveAw.map(a => a.season));
        const histAw = awLg === 'NBA' ? resolveNbaHistory(s).filter(h => !liveSeasons.has(h.season)).flatMap(h =>
          h.awards.filter(w => w.player).map(w => ({
            season: h.season,
            award: w.award,
            playerId: w.player!.id,
            name: `${w.player!.firstName} ${w.player!.lastName}`,
            abbr: w.teamAbbr,
          })),
        ) : [];
        const allAw = [
          ...liveAw.map(a => ({ season: a.season, award: a.award, playerId: a.playerId, name: a.name, abbr: s.teams[a.teamId]?.abbr ?? '' })),
          ...histAw,
        ];
        if (allAw.length === 0 && (s.awards ?? []).length === 0) return null;
        const seasons = [...new Set(allAw.map(a => a.season))].sort((a, b) => b - a);
        return <Card title="Auszeichnungen" right={Object.keys(s.leagues).length > 1 ? <LeaguePicker s={s} value={awLg} onChange={setAwLg} /> : undefined}>
          {allAw.length === 0 ? <div class="muted">In dieser Liga wurden noch keine Auszeichnungen vergeben.</div> : <div class="aw-grid">{seasons.map(se => <div class="aw-season" key={se}><div class="small muted" style={{ margin: '2px 0 6px' }}>Saison {seasonStr(se)}</div>
            {allAw.filter(a => a.season === se).sort((a, b) => awOrd(a.award) - awOrd(b.award)).map(a => <div class="list-item small"><b style={{ width: 54 }}>{awShort(a.award)}</b>{s.players[a.playerId] ? <a href={`#/player/${a.playerId}`}>{a.name}</a> : <span>{a.name}</span>}<div class="spacer" /><span class="dim">{a.abbr}</span></div>)}</div>)}</div>}
        </Card>;
      })()}
    </>}

    {(tab === 'records' || tab === 'career') && <div class="row"><LeaguePicker s={s} value={lg} onChange={setLg} /></div>}

    {tab === 'records' && <Card title={`Einzelspiel-Rekorde ${s.leagues[lg].name} (seit ${seasonStr(r.since ?? s.season)})`}>
      {!r.game[lg] ? <div class="muted">Noch keine Spiele.</div> : <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Kategorie</th><th class="r">Wert</th><th>Spieler / Team</th><th>Gegner</th><th>Datum</th></tr></thead>
        <tbody>{(Object.keys(REC_LABEL) as RecKey[]).map(k => { const x = r.game[lg]![k]; if (!x) return null; return <tr class={x.teamId === s.userTeamId ? 'me' : ''}>
          <td>{REC_LABEL[k]}</td><td class="r num"><b>{x.v}</b></td>
          <td>{x.playerId && s.players[x.playerId] ? <a href={`#/player/${x.playerId}`}>{x.name}</a> : x.name} <span class="dim small">{s.teams[x.teamId]?.abbr}</span></td>
          <td>{s.teams[x.oppId] ? <TeamLink t={s.teams[x.oppId]} short /> : '–'}</td>
          <td class="small muted">{x.season === s.season ? fmtDate(s, x.day, { day: 'numeric', month: 'short', year: 'numeric' }) : seasonStr(x.season)}</td>
        </tr>; })}</tbody></table></div>}
    </Card>}

    {tab === 'records' && <Card title={`Saison-Rekorde ${s.leagues[lg].name} (Hauptrunde)`}>
      {!r.season?.[lg] ? <div class="muted">Saison-Rekorde (beste Schnitte, beste Bilanz) werden am Ende jeder Hauptrunde eingetragen.</div> : <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Kategorie</th><th class="r">Wert</th><th>Spieler / Team</th><th>Saison</th></tr></thead>
        <tbody>{(Object.keys(SEASON_LABEL) as SeasonKey[]).map(k => { const x = r.season![lg]![k]; if (!x) return null; return <tr class={x.teamId === s.userTeamId ? 'me' : ''}>
          <td>{SEASON_LABEL[k]}</td><td class="r num"><b>{x.label}</b></td>
          <td>{x.playerId ? (s.players[x.playerId] ? <a href={`#/player/${x.playerId}`}>{x.name}</a> : x.name) : s.teams[x.teamId] ? <TeamLink t={s.teams[x.teamId]} /> : x.name}{x.playerId && <span class="dim small"> {s.teams[x.teamId]?.abbr}</span>}</td>
          <td class="small muted">{seasonStr(x.season)}</td>
        </tr>; })}</tbody></table></div>}
    </Card>}

    {tab === 'career' && <CareerBoard lg={lg} />}

    {tab === 'national' && <NationalTab />}

    {tab === 'hof' && <HallOfFame />}
  </div>;
}

function CareerBoard({ lg }: { lg: LeagueId }) {
  const s = useGame();
  const r = records(s);
  type Row = { id: string; name: string; active: boolean; team?: string; gp: number; pts: number; reb: number; ast: number };
  const rows: Row[] = [];
  for (const p of Object.values(s.players)) {
    if (!p.stats.some(x => x.league === lg)) continue;
    let gp = 0, pts = 0, reb = 0, ast = 0;
    for (const x of p.stats) if (!x.playoffs && x.league === lg) { gp += x.s.gp; pts += x.s.pts; reb += x.s.orb + x.s.drb; ast += x.s.ast; }
    if (gp) rows.push({ id: p.id, name: `${p.firstName} ${p.lastName}`, active: true, team: p.teamId ? s.teams[p.teamId]?.abbr : undefined, gp, pts, reb, ast });
  }
  // Ehemalige (zurückgetretene) Spieler mit ihren Werten in dieser Liga
  for (const l of r.legends) { const b = l.byLeague?.[lg]; if (b?.gp) rows.push({ id: l.id, name: l.name, active: false, ...b }); }
  const top = (k: 'pts' | 'reb' | 'ast' | 'gp') => [...rows].sort((a, b) => b[k] - a[k]).slice(0, 10);
  return <div class="grid g2">{([['pts', 'Punkte'], ['reb', 'Rebounds'], ['ast', 'Assists'], ['gp', 'Spiele']] as const).map(([k, label]) => <Card title={`${label} (Karriere, Hauptrunde)`}>
    {top(k).length === 0 ? <div class="muted">Noch keine Daten.</div> : top(k).map((x, i) => <div class="list-item"><span class="num dim" style={{ width: 20 }}>{i + 1}</span>
      {x.active ? <a href={`#/player/${x.id}`} style={{ color: 'inherit' }}>{x.name}</a> : <span>{x.name} <span class="small dim">(a. D.)</span></span>}{x.team && <span class="small dim">{x.team}</span>}
      <div class="spacer" />{k !== 'gp' && <span class="small dim num" style={{ marginRight: 10 }}>{dec((x[k] / x.gp), 1)} pro Spiel</span>}<b class="num">{x[k].toLocaleString('de-DE')}</b></div>)}
  </Card>)}</div>;
}

function NationalTab() {
  const s = useGame();
  const mineNat = (() => { const c: Record<string, number> = {}; for (const p of Object.values(s.players)) if (p.teamId === s.userTeamId && NAT_NAME[p.nat]) c[p.nat] = (c[p.nat] ?? 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'GER'; })();
  const [nat, setNat] = useState(s.natCoach?.nat ?? mineNat);
  const ranked = Object.keys(NAT_NAME).map(n => { const ps = nationalRoster(s, n); return { n, ps, str: nationStrength(ps) }; }).filter(x => x.ps.length >= 8).sort((a, b) => b.str - a.str);
  const sel = ranked.find(x => x.n === nat) ?? ranked[0];
  const next = (() => { for (let y = s.season; y < s.season + 4; y++) { const t = tournamentFor(y); if (t) return { y, t }; } return null; })();
  const titles: Record<string, number> = {}; for (const r of s.intl ?? []) titles[r.winner] = (titles[r.winner] ?? 0) + 1;
  return <>
    <NatCoachCard next={next} />
    <div class="grid g2">
      <Card title="Weltrangliste (Kaderstärke)">
        {next && <div class="small muted" style={{ marginBottom: 8 }}>Nächstes Turnier: <b>{next.t.name.includes(String(next.y)) ? next.t.name : `${next.t.name} ${next.y}`}</b> im Sommer nach Saison {seasonStr(next.y)}</div>}
        <table class="tbl"><thead><tr><th>#</th><th>Nation</th><th class="r">Stärke</th><th class="r">Titel</th></tr></thead>
          <tbody>{ranked.slice(0, 20).map((x, i) => <tr class={x.n === sel?.n ? 'me' : ''} style={{ cursor: 'pointer' }} onClick={() => setNat(x.n)}><td class="num dim">{i + 1}</td><td><Flag nat={x.n} /> {NAT_NAME[x.n]}</td><td class="r num">{dec(x.str, 1)}</td><td class="r num">{titles[x.n] ?? 0}</td></tr>)}</tbody></table>
      </Card>
      {sel && <Card title={`${NAT_NAME[sel.n]} – aktueller Kader`}>
        <table class="tbl"><thead><tr><th>Spieler</th><th>Pos</th><th class="r">Alter</th><th class="r">OVR</th><th>Klub</th></tr></thead>
          <tbody>{sel.ps.map(p => <tr class={p.teamId === s.userTeamId ? 'me' : ''}><td><a href={`#/player/${p.id}`}>{p.firstName} {p.lastName}</a></td><td class="dim">{p.pos}</td><td class="r num">{s.season - p.born}</td><td class="r num"><b>{ov(p)}</b></td><td class="small">{p.teamId && s.teams[p.teamId] ? <TeamLink t={s.teams[p.teamId]} short /> : <span class="muted">vereinslos</span>}</td></tr>)}</tbody></table>
        <div class="small muted" style={{ marginTop: 8 }}>Nominiert werden die 12 besten aktiven Spieler. NBA-Stars sagen bei WM und EuroBasket öfter ab.</div>
      </Card>}
    </div>
    <Card title="Turniere">
      {(s.intl ?? []).length === 0 ? <div class="muted">Noch kein Turnier gespielt. Im Sommer finden reihum WM, Olympia und EuroBasket statt (alle vier Jahre ein Pausenjahr).</div>
        : <table class="tbl"><thead><tr><th>Jahr</th><th>Turnier</th><th>Sieger</th><th class="r">Finale</th><th>Finalist</th><th>MVP</th></tr></thead>
          <tbody>{[...s.intl!].reverse().map(r => <tr><td class="num">{r.year}</td><td>{r.name}</td><td><b><Flag nat={r.winner} /> {NAT_NAME[r.winner] ?? r.winner}</b></td><td class="r num">{r.score[0]}–{r.score[1]}</td><td><Flag nat={r.runnerUp} /> {NAT_NAME[r.runnerUp] ?? r.runnerUp}</td><td class="small">{r.mvp ? <>{s.players[r.mvp.id] ? <a href={`#/player/${r.mvp.id}`}>{r.mvp.name}</a> : r.mvp.name} <span class="dim">{r.mvp.line}</span></> : '–'}</td></tr>)}</tbody></table>}
    </Card>
  </>;
}

function NatCoachCard({ next }: { next: { y: number; t: { name: string; europe: boolean } } | null }) {
  const s = useGame();
  const [pick, setPick] = useState('GER');
  const nc = s.natCoach;
  if (!nc) return <Card title="Nationaltrainer">
    <div class="row wrap" style={{ gap: 8 }}><span class="small muted">Du kannst zusätzlich eine Nationalmannschaft betreuen und sie für die Sommer-Turniere nominieren.</span><div class="spacer" />
      <select value={pick} onChange={e => setPick((e.target as HTMLSelectElement).value)}>{Object.entries(NAT_NAME).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => <option value={k}>{v}</option>)}</select>
      <button class="btn sm primary" onClick={() => { s.natCoach = { nat: pick, since: s.season }; commit(); }}>Übernehmen</button></div>
  </Card>;
  const pool = nationalPool(s, nc.nat, 24);
  const auto = !nc.squad?.length;
  const squad = auto ? pool.slice(0, 12).map(p => p.id) : nc.squad!;
  const toggle = (id: string) => { const cur = [...squad]; const i = cur.indexOf(id); if (i >= 0) cur.splice(i, 1); else if (cur.length < 12) cur.push(id); else return; nc.squad = cur; commit(); };
  const mine = (s.intl ?? []).filter(r => r.mine);
  const plays = next && (!next.t.europe || EUROPE.has(nc.nat));
  return <Card title={`Dein Nationalteam: ${NAT_NAME[nc.nat]}`} right={<button class="btn ghost sm" onClick={() => { if (confirm('Amt als Nationaltrainer abgeben?')) { s.natCoach = undefined; commit(); } }}>Amt abgeben</button>}>
    {(() => { const pv = next ? natPreview(s, next.y) : null; const c = nc.confidence ?? 60; return <div class="row wrap small" style={{ gap: 16, marginBottom: 8 }}>
      <span>Vertrauen des Verbands: <b class={c >= 60 ? 'good' : c < 40 ? 'bad' : ''}>{c} %</b></span>
      {pv && <span>Ziel: <b>{pv.goal}</b> <span class="dim">(Setzplatz {pv.seed}/{pv.size})</span></span>}
      <span>Gehalt: <b>{fmtMoney(natSalary(s, nc.nat), '€')}/Jahr</b>{nc.earned ? <span class="dim"> · bisher {fmtMoney(nc.earned, '€')}</span> : null}</span>
      <span class="dim">Unter 25 % Vertrauen wirst du entlassen.</span>
    </div>; })()}
    <NatTactics />
    <div class="small muted" style={{ marginBottom: 8 }}>{next ? (plays ? <>Nominierung für <b>{next.t.name.includes(String(next.y)) ? next.t.name : `${next.t.name} ${next.y}`}</b> (Sommer nach Saison {seasonStr(next.y)}). </> : <>{next.t.name} ohne dein Team (nur Europa). </>) : null}
      {squad.length}/12 nominiert{auto ? ' · automatisch die Besten' : ''}. Wer absagt, wird durch den Nächstbesten ersetzt.
      {!auto && <> <a href="javascript:void 0" onClick={() => { nc.squad = undefined; commit(); }}>Zurück auf automatisch</a></>}</div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>Spieler</th><th>Pos</th><th class="r">Alter</th><th class="r">OVR</th><th>Klub</th></tr></thead>
      <tbody>{pool.map(p => { const on = squad.includes(p.id); return <tr class={on ? 'me' : ''} style={{ cursor: 'pointer' }} onClick={() => toggle(p.id)}>
        <td><input type="checkbox" checked={on} disabled={!on && squad.length >= 12} /></td><td><a href={`#/player/${p.id}`} onClick={e => e.stopPropagation()}>{p.firstName} {p.lastName}</a></td><td class="dim">{p.pos}</td><td class="r num">{s.season - p.born}</td><td class="r num"><b>{ov(p)}</b></td>
        <td class="small">{p.teamId && s.teams[p.teamId] ? `${s.teams[p.teamId].abbr} · ${s.teams[p.teamId].leagueId}` : <span class="muted">vereinslos</span>}</td></tr>; })}</tbody></table></div>
    {mine.length > 0 && <div style={{ marginTop: 10 }}><b class="small">Deine Turniere</b>{[...mine].reverse().map(r => <div class="list-item small"><span class="num dim" style={{ width: 44 }}>{r.year}</span><span style={{ flex: 1 }}>{r.name}</span><b class={r.mine!.stage === 'Turniersieg' ? 'good' : ''}>{r.mine!.stage === 'Turniersieg' ? 'Titel' : r.mine!.stage === 'Finale' ? 'Finale' : r.mine!.stage}</b><span class="dim num" style={{ marginLeft: 8 }}>{r.mine!.games.filter(g => g.us > g.them).length}–{r.mine!.games.filter(g => g.us < g.them).length}</span></div>)}</div>}
  </Card>;
}

function NatTactics() {
  const s = useGame(); const nc = s.natCoach!; const hc = headCoach(s, s.userTeamId);
  const tac = nc.tactics ?? { ...s.teams[s.userTeamId].tactics, starters: null, minutes: {}, goTo: undefined };
  const pool = nationalPool(s, nc.nat, 24); const squad = nc.squad?.length ? pool.filter(p => nc.squad!.includes(p.id)) : pool.slice(0, 12);
  return <div style={{ marginBottom: 10 }}>
    <details><summary class="small" style={{ cursor: 'pointer', marginBottom: 8 }}><b>Taktik des Nationalteams</b> <span class="muted">(System, Verteidigung, Tempo, Rotation; aufklappen)</span></summary>
      <div class="grid" style={{ gap: 10 }}><TacticsEditor tac={tac} players={squad} ctx={s.leagues.EL.ctx} ruleset="FIBA" compact onChange={f => { nc.tactics = tac; f(); commit(); }} /></div>
    </details>
    <div class="small dim" style={{ marginTop: 6 }}>Es gelten FIBA-Regeln. An der Seitenlinie steht dein Trainerstab: Die Coaching-Qualität kommt von deinem Head Coach im Klub{hc ? ` (${hc.name}, Rating ${hc.rating})` : ''}.</div>
  </div>;
}

/** Hall of Fame: Jahrgänge, Filter (alle, dein Klub, je Liga), Auszeichnungen gebündelt */
function HallOfFame() {
  const s = useGame(); const r = records(s); const me = s.teams[s.userTeamId]; const L = s.leagues as Record<string, { name: string }>;
  const [f, setF] = useState<string>('all');
  const all = r.legends.filter(l => l.hof);
  const lgs = [...new Set(all.flatMap(l => Object.keys(l.byLeague ?? {})))].filter(id => L[id]).sort((a, b) => (all.filter(l => l.byLeague?.[b]).length) - (all.filter(l => l.byLeague?.[a]).length));
  const list = all.filter(l => f === 'all' ? true : f === 'club' ? l.teams.includes(me.abbr) : !!l.byLeague?.[f]);
  const classes = [...new Set(list.map(l => l.retired))].sort((a, b) => b - a);
  const bundle = (aw: string[]) => { const m = new Map<string, number>(); for (const a of aw) { const k = a.replace('🥇', 'Gold').trim().replace(/ \d{4}$/, '').replace('Defensive Player of the Year', 'DPOY').replace('Rookie of the Year', 'ROY').replace('Sixth Man of the Year', '6MOY').replace('Most Improved Player', 'MIP'); m.set(k, (m.get(k) ?? 0) + 1); }
    const ord = (k: string) => k.startsWith('MVP') ? 0 : k.startsWith('Finals') ? 1 : k.startsWith('DPOY') ? 2 : k.startsWith('All-') && !k.startsWith('All-Star') ? 3 : k.startsWith('All-Star') ? 4 : 5;
    return [...m.entries()].sort((a, b) => ord(a[0]) - ord(b[0]) || b[1] - a[1]); };
  const opts: [string, string][] = [['all', `Alle (${all.length})`], ['club', `${me.abbr} (${all.filter(l => l.teams.includes(me.abbr)).length})`], ...lgs.slice(0, 4).map(id => [id, L[id].name] as [string, string])];
  return <Card title={`Hall of Fame · ${all.length} Mitglieder`} right={all.length > 0 ? <Seg value={f} onChange={setF} options={opts} /> : undefined}>
    {all.length === 0 ? <div class="muted">Noch niemand aufgenommen. Große Karrieren (Titel, MVPs, viele Punkte) landen hier, sobald die Spieler zurücktreten.</div> :
      list.length === 0 ? <div class="muted">In dieser Auswahl ist noch niemand aufgenommen.</div> :
      classes.map(y => <div style={{ marginBottom: 14 }}>
        <div class="small muted" style={{ margin: '4px 0 8px', fontWeight: 700, letterSpacing: '.5px' }}>JAHRGANG {seasonStr(y)} · {list.filter(l => l.retired === y).length}</div>
        <div class="grid g2">{list.filter(l => l.retired === y).sort((a, b) => b.peak - a.peak).map(l => { const g = Math.max(1, l.gp); return <div class="card" style={{ background: 'var(--panel2)' }}>
          <div class="row"><Flag nat={l.nat} /><b style={{ fontSize: 16 }}>{l.name}</b><span class="pos">{l.pos}</span><div class="spacer" /><span class="small muted">Peak <b class="num" style={{ color: 'var(--text)' }}>{l.peak}</b></span></div>
          <div class="row" style={{ marginTop: 8, gap: 18 }}>
            {([['Spiele', String(l.gp)], ['Pkt/Sp.', `${dec((l.pts / g), 1)}`], ['Reb/Sp.', `${dec((l.reb / g), 1)}`], ['Ast/Sp.', `${dec((l.ast / g), 1)}`], ['Titel', String(l.titles)]] as const).map(([k, v]) => <div><div class="num" style={{ fontSize: 18, fontWeight: 750 }}>{v}</div><div class="small dim" style={{ whiteSpace: 'nowrap' }}>{k}</div></div>)}
          </div>
          <div class="small muted" style={{ marginTop: 8 }}>{l.teams.join(' · ')} · {l.pts.toLocaleString('de-DE')} Karrierepunkte</div>
          {l.awards.length > 0 && <div class="row wrap" style={{ marginTop: 6, gap: 4 }}>{bundle(l.awards).slice(0, 6).map(([k, n]) => <span class="pill warn small">{n > 1 ? `${n}× ` : ''}{k}</span>)}</div>}
        </div>; })}</div>
      </div>)}
  </Card>;
}
