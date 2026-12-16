import { teamName } from '../../world/state';
import { dec } from '../../world/format';
import { travelInfo } from '../../world/travel';
import { userRested } from '../../world/medical';
import { injuryLabel } from '../../world/season';
import { scoutReport } from '../../world/scoutreport';
import { useMemo } from 'preact/hooks';
import { seriesOdds, homeA } from '../../world/series';
import { useGame, commit } from '../store';
import { Card, TeamBadge, RB, DayRB, Fitness } from '../components';
import { POSITIONS } from '../../engine/types';
import { posRating } from '../../engine/ratings';
import { activeRoster, nextUserGame, pendingPlayoffGame, previewOdds, standings, restedToday, isDerby, isRevenge, aiPlan, isNeutral } from '../../world/season';
import { teamRatings } from '../../world/advanced';
import { fmtDate, teamPlayers, type GameState } from '../../world/state';
import { teamStrength } from '../../world/create';
import { autoStarters } from './tactics';
import { seasonAvg } from './roster';
import { Icon } from '../icons';

function form(s: GameState, id: string) {
  return s.games.filter(g => g.played && (g.home === id || g.away === id)).slice(-5).map(g => (g.home === id ? g.score![0] > g.score![1] : g.score![1] > g.score![0]));
}

export function PreviewPage() {
  const s = useGame();
  const g = nextUserGame(s) ?? pendingPlayoffGame(s);
  const odds = useMemo(() => (g ? previewOdds(s, g) : null), [g?.id, s.day, s.gamePlan?.gameId === g?.id ? s.gamePlan?.stop : '']);
  if (!g || !odds) return <div class="empty">Kein Spiel angesetzt.</div>;
  const ids = [g.home, g.away];
  const teams = ids.map(id => s.teams[id]);
  const starters = ids.map(id => { const t = s.teams[id]; const st = t.tactics.starters; return st ? st.map(x => s.players[x]).filter(Boolean) : autoStarters(activeRoster(s, id, g)); });
  const rt = ids.map(id => teamRatings(s, id));
  const rows = ids.map(id => standings(s, s.teams[id].leagueId).find(r => r.team.id === id));
  const injured = ids.map(id => teamPlayers(s, id).filter(p => !p.youth && p.injury && p.injury.daysOut > 0));
  const myIdx = g.home === s.userTeamId ? 0 : 1;
  const pMe = myIdx === 0 ? odds.pHome : 1 - odds.pHome;
  const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const dist = (a: string, b: string) => { const x = hex(a), y = hex(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  const awayCol = dist(teams[0].colors[0], teams[1].colors[0]) < 90 ? (dist(teams[0].colors[0], teams[1].colors[1]) < 90 ? '#8a93a8' : teams[1].colors[1]) : teams[1].colors[0];
  const star = ids.map(id => teamPlayers(s, id).filter(p => !p.youth).map(p => ({ p, a: seasonAvg(s, p, id) })).sort((a, b) => b.a.pts - a.a.pts)[0]);
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Spielvorschau</h1><div class="spacer" /><span class="muted">{!g.cup ? <b>{s.leagues[g.league].name} · </b> : null}{fmtDate(s, g.day)}{isNeutral(g) ? ' · Neutraler Ort' : ''}{isDerby(s, g) ? '· Derby' : ''}{isRevenge(s, g) ? '· Revanche für das Playoff-Aus' : ''}{g.cup ? ` · ${g.cup}` : ''}{g.playoff ? ` · ${g.playoff.label}` : ''}</span></div>
    <div class="card">
      <div class="row" style={{ justifyContent: 'space-between', gap: 10 }}>
        {[1, 0].map((i, pos) => { const t = teams[i]; return <div class="row" style={{ gap: 12, flexDirection: pos ? 'row-reverse' : 'row', textAlign: pos ? 'right' : 'left' }}>
          <TeamBadge t={t} size={58} />
          <div><a href={`#/team/${t.id}`} style={{ color: 'inherit', fontWeight: 800, fontSize: 19 }}>{teamName(t)}</a>
            <div class="small muted">{i === 0 ? 'Heim' : 'Gast'} · {rows[i] ? `${rows[i]!.w}–${rows[i]!.l}` : ''} · Stärke {teamStrength(s, t.id)}</div>
            <div class="form-dots" style={{ justifyContent: pos ? 'flex-end' : 'flex-start', marginTop: 4 }}>{form(s, t.id).map(w => <i style={{ background: w ? 'var(--good)' : 'var(--bad)' }}>{w ? 'S' : 'N'}</i>)}</div></div>
        </div>; })}
      </div>
      <div style={{ marginTop: 16 }}>
        <div class="row small" style={{ justifyContent: 'space-between' }}><b>{Math.round((1 - odds.pHome) * 100)}%</b><span class="muted">Siegchance (Einschätzung des Co-Trainers)</span><b>{Math.round(odds.pHome * 100)}%</b></div>
        <div class="odds"><i style={{ width: `${(1 - odds.pHome) * 100}%`, background: awayCol }} /><i style={{ width: `${odds.pHome * 100}%`, background: teams[0].colors[0] }} /></div>
        <div class="small muted" style={{ textAlign: 'center', marginTop: 6 }}>Erwartetes Ergebnis etwa {Math.round(odds.avg[1])}:{Math.round(odds.avg[0])} (Gast : Heim) · {pMe >= 0.65 ? 'Wir sind klarer Favorit.' : pMe >= 0.52 ? 'Leichter Vorteil für uns.' : pMe >= 0.45 ? 'Offenes Spiel.' : pMe >= 0.3 ? 'Wir sind Außenseiter.' : 'Schwere Aufgabe.'}</div>
      </div>
    </div>
    {g.playoff && (() => {
      const sr = s.leagues[g.league].playoffs?.series.find(x => x.id === g.playoff!.seriesId);
      if (!sr || sr.bestOf <= 1) return null;
      const meA = sr.a === s.userTeamId;
      // Heimvorteil ca. ±6 Prozentpunkte um die neutrale Chance
      const homeNow = g.home === s.userTeamId;
      const neutral = Math.min(0.95, Math.max(0.05, pMe + (homeNow ? -0.06 : 0.06)));
      const pA = meA ? neutral : 1 - neutral;
      const odds = seriesOdds(sr, Math.min(0.97, pA + 0.06), Math.max(0.03, pA - 0.06));
      const mine = meA ? odds : 1 - odds;
      const w = meA ? sr.winsA : sr.winsB, l = meA ? sr.winsB : sr.winsA;
      const need = Math.ceil(sr.bestOf / 2);
      const n = sr.winsA + sr.winsB;
      return <Card title={`${g.playoff!.label}`}>
        <div class="row wrap" style={{ gap: 16, alignItems: 'center' }}>
          <div><div class="small muted">Serie (best of {sr.bestOf})</div><div class="big num">{w}–{l}</div></div>
          <div class="row" style={{ gap: 4 }}>{Array.from({ length: sr.bestOf }, (_, i) => { const atHome = homeA(sr.bestOf, i) === meA; return <span class="pill small" title={atHome ? 'Heimspiel' : 'Auswärts'} style={{ minWidth: 30, textAlign: 'center', outline: i === n ? '2px solid var(--accent)' : undefined }}>{i + 1}{atHome && <Icon n="home" size={11} style={{ marginLeft: 3 }} />}</span>; })}</div>
          <div style={{ flex: 1, minWidth: 180 }}><div class="small muted">Chance aufs Weiterkommen</div><div class="bar"><i style={{ width: `${mine * 100}%`, background: mine >= 0.5 ? 'var(--good)' : 'var(--bad)' }} /></div><b>{Math.round(mine * 100)}%</b></div>
        </div>
        <div class="small muted" style={{ marginTop: 8 }}>{w === need - 1 && l === need - 1 ? 'Entscheidungsspiel: Wer gewinnt, ist weiter.' : w === need - 1 ? 'Ein Sieg fehlt noch zum Weiterkommen.' : l === need - 1 ? 'Mit einer Niederlage ist die Saison vorbei.' : `${need} Siege braucht es.`} {(meA ? 'Ihr habt' : 'Der Gegner hat') + 'Heimrecht (Spiele mit sind eure Heimspiele).'}</div>
      </Card>;
    })()}
    {(() => {
      const opp = ids[1 - myIdx];
      const season = s.games.filter(x => x.played && x.score && ((x.home === s.userTeamId && x.away === opp) || (x.away === s.userTeamId && x.home === opp)));
      const w = season.filter(x => (x.home === s.userTeamId) === (x.score![0] > x.score![1])).length;
      const all = s.h2h?.[`${s.userTeamId}|${opp}`];
      if (!season.length && !all) return null;
      return <div class="card small row wrap" style={{ gap: 14 }}><b>Direkter Vergleich</b>
        <span>Diese Saison: <b class="num">{w}–{season.length - w}</b></span>
        {all && <span>Seit du im Amt bist: <b class="num">{all[0]}–{all[1]}</b></span>}
        {season.map(x => <a href={`#/game/${x.id}`} class="pill">{x.home === s.userTeamId ? 'vs' : '@'} {x.score![1]}:{x.score![0]}</a>)}
      </div>;
    })()}
    {(() => {
      const opp = ids[1 - myIdx]; const r = scoutReport(s, g, opp);
      return <Card title={`Scouting-Bericht: ${s.teams[opp].name}`}>
        <div class="row wrap small" style={{ gap: 12, marginBottom: 8 }}><span>Angriffssystem: <b>{r.system}</b></span>{r.form.length > 0 && <span class="row" style={{ gap: 3 }}>Form: {r.form.map(x => <span class={`pill small ${x === 'S' ? 'good' : 'bad'}`}>{x}</span>)}</span>}</div>
        {r.thin ? <div class="small muted">Noch zu wenige Spiele für statistische Auffälligkeiten.</div> : r.notes.length ? r.notes.map(n => <div class="small" style={{ padding: '2px 0' }}><span class={n.good ? 'good' : 'bad'}>{n.good ? '▲' : '▼'}</span> {n.text}</div>) : <div class="small muted">Keine besonderen Auffälligkeiten, ein Team ohne klare Ausreißer.</div>}
        <div class="small" style={{ marginTop: 8 }}><Icon e="💡" /> <b>Tipp des Scouts:</b> {r.tip} <a href="#/tactics/system">Zur Taktik</a></div>
      </Card>;
    })()}
    {(() => {
      const opp = ids[1 - myIdx];
      const cands = teamPlayers(s, opp).filter(p => !p.youth && !(p.injury && p.injury.daysOut > 0)).map(p => ({ p, a: seasonAvg(s, p, opp) })).sort((a, b) => (b.a.pts - a.a.pts) || (b.p.ovr - a.p.ovr)).slice(0, 3);
      const cur = s.gamePlan?.gameId === g.id ? s.gamePlan.stop : undefined;
      const set = (id?: string) => { s.gamePlan = id ? { gameId: g.id, stop: id } : undefined; commit(); };
      return <Card title="Matchplan">
        <div class="small muted" style={{ marginBottom: 8 }}>Soll dein Team einen gegnerischen Spieler doppeln? Er bekommt den Ball seltener und wirft schlechter, dafür stehen seine Mitspieler freier. Gilt nur für dieses Spiel.</div>
        <div class="row wrap" style={{ gap: 8 }}>
          <button class={`btn sm ${!cur ? 'team' : ''}`} onClick={() => set()}>Normal verteidigen</button>
          {cands.map(c => <button class={`btn sm ${cur === c.p.id ? 'team' : ''}`} onClick={() => set(c.p.id)}><Icon e="🎯" /> {c.p.lastName} doppeln <span class="muted">({c.a.gp ? `${dec(c.a.pts, 1)} Pkt` : `OVR ${c.p.ovr}`})</span></button>)}
        </div>
        {(() => { const ai = aiPlan(s, s.teams[opp], g); return ai && s.players[ai] ? <div class="small warn" style={{ marginTop: 8 }}><Icon e="🔎" /> Scouting: Der Gegner wird wohl <a href={`#/player/${ai}`}>{s.players[ai].firstName} {s.players[ai].lastName}</a> doppeln. Seine Mitspieler bekommen dann mehr Platz.</div> : null; })()}
      </Card>;
    })()}
    <div class="grid g2">
      <Card title="Duelle der Starting Five">
        {POSITIONS.map((pos, i) => { const a = starters[1][i], b = starters[0][i]; /* Gast links, Heim rechts */ if (!a || !b) return null; const ra = posRating(a.ratings, a.heightCm, pos), rb = posRating(b.ratings, b.heightCm, pos); return <div class="cmp-row" style={{ gridTemplateColumns: '1fr 40px 44px 40px 1fr' }}>
          <a href={`#/player/${a.id}`} style={{ textAlign: 'right', color: ra >= rb ? 'var(--good)' : 'inherit' }}>{a.lastName}</a><RB v={ra} size="sm" /><span class="pos" style={{ textAlign: 'center' }}>{pos}</span><RB v={rb} size="sm" /><a href={`#/player/${b.id}`} style={{ color: rb >= ra ? 'var(--good)' : 'inherit' }}>{b.lastName}</a>
        </div>; })}
      </Card>
      <Card title="Zahlen der Saison">
        {rt[0].games + rt[1].games === 0 ? <div class="muted">Noch keine Spiele.</div> : <table class="tbl"><thead><tr><th class="r">{teams[1].abbr}</th><th class="c"></th><th>{teams[0].abbr}</th></tr></thead><tbody>
          {([['Offensiv-Rating', 'ortg', false], ['Defensiv-Rating', 'drtg', true], ['Netto', 'net', false], ['Tempo', 'pace', null]] as const).map(([l, k, low]) => { const a = rt[1][k], b = rt[0][k]; const better = low === null ? -1 : (low ? a < b : a > b) ? 0 : 1; return <tr><td class={`r num ${better === 0 ? 'good' : ''}`}>{dec(a, 1)}</td><td class="c small muted">{l}</td><td class={`num ${better === 1 ? 'good' : ''}`}>{dec(b, 1)}</td></tr>; })}
          <tr><td class="r small">{star[1] ? `${star[1].p.lastName} ${dec(star[1].a.pts, 1)}` : '–'}</td><td class="c small muted">Topscorer</td><td class="small">{star[0] ? `${star[0].p.lastName} ${dec(star[0].a.pts, 1)}` : '–'}</td></tr>
        </tbody></table>}
      </Card>
      <Card title="Ausfälle & Fitness">
        {[1, 0].map(i => { const id = ids[i]; return <div style={{ marginBottom: 8 }}><b class="small">{teams[i].abbr}</b>
          {(() => { const tv = travelInfo(s, g, id); return tv.km > 0 || tv.b2b ? <span class={`small ${tv.pen >= 0.02 ? 'warn' : 'muted'}`} title="Weite Anreise, Zeitzonen und Back-to-Backs kosten etwas Tagesform. Ein Ruhetag dazwischen hilft."> · <Icon e="✈️" /> {tv.km > 0 ? `${tv.km.toLocaleString('de-DE')} km aus ${tv.from}` : 'kurze Anreise'}{tv.tz ? `, ${tv.tz} Zeitzone${tv.tz > 1 ? 'n' : ''}` : ''}{tv.b2b ? ', Back-to-Back' : tv.rest >= 2 ? `, ${tv.rest} Ruhetage` : ''}{tv.pen >= 0.005 ? ` (Form −${(Math.round(tv.pen * 40 * 10) / 10).toLocaleString('de-DE')})` : ''}</span> : null; })()}
          {injured[i].length === 0 ? <span class="small muted"> · keine Ausfälle</span> : injured[i].map(p => <div class="list-item small"><span class="pos">{p.pos}</span><a href={`#/player/${p.id}`}>{p.lastName}</a><span class="muted">{injuryLabel(p.injury!)}</span><div class="spacer" /><Fitness p={p} /></div>)}
        </div>; })}
      </Card>
      <Card title="Deine Starter heute" right={(() => { const r = [...restedToday(s, s.userTeamId, g).map(p => p.id), ...userRested(s, s.userTeamId, g)]; return r.length ? <a class="pill warn" href="#/medical">Pause: {[...new Set(r)].map(id => s.players[id].lastName).join(', ')}</a> : undefined; })()}>
        {starters[myIdx].map((p, i) => <div class="list-item"><span class="pos">{POSITIONS[i]}</span><a href={`#/player/${p.id}`}>{p.firstName[0]}. {p.lastName}</a><div class="spacer" /><DayRB p={p} /><Fitness p={p} /></div>)}
        <a class="btn sm" style={{ marginTop: 8 }} href="#/tactics">Aufstellung ändern</a> {!g.id.startsWith('next-') && <a class="btn sm primary" style={{ marginTop: 8 }} href={`#/live/${g.id}`}><Icon e="▶" /> Live spielen</a>}
      </Card>
    </div>
  </div>;
}
