import { dec } from '../../world/format';
import { fmtDate } from '../../world/state';
import { useState } from 'preact/hooks';
import { useGame, go } from '../store';
import { Seg, LeaguePicker, Card, TeamLink, Table, type Col } from '../components';
import type { LeagueId, Player } from '../../engine/types';
import { advanced, playerTotals, teamTotals, teamRatings, type Adv } from '../../world/advanced';
import { lineupRows, zoneProfile, ZONE_LABEL } from '../../world/analytics';
import { standings, awardRows, AWARD_SCORE, isRookie, isSixth, type AwardRow } from '../../world/season';
import { Icon } from '../icons';

type K = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'fg' | 'tp' | 'ft' | 'min' | 'ts' | 'gmsc' | 'pm';
const LABEL: Record<K, string> = { pts: 'Punkte', reb: 'Rebounds', ast: 'Assists', stl: 'Steals', blk: 'Blocks', fg: 'FG%', tp: '3P%', ft: 'FT%', min: 'Minuten', ts: 'True Shooting %', gmsc: 'Game Score', pm: 'Plus/Minus' };
const pct = (v: number) => dec(v, 1);

export function StatsPage({ league }: { league?: string }) {
  const s = useGame();
  const me = s.teams[s.userTeamId];
  // Doppelstarter: solange in der Hauptliga noch nicht gespielt wurde, zuerst die nationale Liga zeigen
  const lg = (league as LeagueId) ?? (me.domestic && !s.games.some(g => g.played && g.league === me.leagueId) && s.games.some(g => g.played && g.league === me.domestic) ? me.domestic : me.leagueId);
  const [po, setPo] = useState(false);
  const [view, setView] = useState<'lead' | 'adv' | 'teams' | 'race' | 'ana'>('lead');
  const rows = Object.values(s.players).map(p => {
    const st = p.stats.filter(x => x.season === s.season && x.league === lg && x.playoffs === po);
    if (!st.length) return null;
    const t = playerTotals(p, { season: s.season, league: lg, playoffs: po });
    const team = st[st.length - 1].teamId;
    const a: Adv = advanced(t, teamTotals(s, team, s.season, po));
    const g = t.gp || 1;
    return { p, team, gp: t.gp, a, pts: t.pts / g, reb: (t.orb + t.drb) / g, ast: t.ast / g, stl: t.stl / g, blk: t.blk / g, min: t.min / g,
      // Quoten erst mit genug Versuchen (pro Spiel und absolut, sonst stehen nach einem Spieltag lauter 100 % oben)
      fg: t.fga >= Math.max(4 * g, 8) ? t.fgm / t.fga * 100 : 0, tp: t.tpa >= Math.max(1.2 * g, 4) ? t.tpm / t.tpa * 100 : 0, ft: t.fta >= Math.max(1.2 * g, 4) ? t.ftm / t.fta * 100 : 0,
      ts: t.fga >= Math.max(4 * g, 8) ? a.ts : 0, gmsc: a.gmsc, pm: a.pm };
  }).filter((x): x is NonNullable<typeof x> => !!x);
  type R = typeof rows[number];
  const maxGp = Math.max(1, ...rows.map(r => r.gp));
  const qualified = rows.filter(r => r.gp >= maxGp * 0.5);
  const PCT = new Set(['fg', 'tp', 'ft', 'ts']);
  const board = (k: K) => [...qualified].filter(r => !PCT.has(k as string) || r[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 10);
  const mine = (r: R) => (r.p.teamId === s.userTeamId ? 'me' : '');

  const advCols: Col<R>[] = [
    { key: 'name', label: 'Spieler', get: r => r.p.lastName, render: r => <a href={`#/player/${r.p.id}/stats`} style={{ color: 'inherit', fontWeight: 600 }}>{(r.p as Player).firstName[0]}. {r.p.lastName}</a> },
    { key: 'team', label: 'Team', get: r => s.teams[r.team]?.abbr ?? '', render: r => <TeamLink t={s.teams[r.team]} short /> },
    { key: 'gp', label: 'Sp', get: r => r.gp, align: 'r' },
    { key: 'min', label: 'Min', get: r => r.min, render: r => dec(r.min, 1), align: 'r' },
    { key: 'pts', label: 'Pkt', get: r => r.pts, render: r => dec(r.pts, 1), align: 'r' },
    { key: 'ts', label: 'TS%', title: 'True Shooting: Wurfeffizienz inkl. Dreier und Freiwürfe', get: r => r.a.ts, render: r => pct(r.a.ts), align: 'r' },
    { key: 'efg', label: 'eFG%', title: 'Effektive Feldwurfquote (Dreier zählen 1,5-fach)', get: r => r.a.efg, render: r => pct(r.a.efg), align: 'r' },
    { key: 'usg', label: 'USG%', title: 'Anteil der Team-Angriffe, die der Spieler abschließt', get: r => r.a.usg, render: r => pct(r.a.usg), align: 'r' },
    { key: 'astp', label: 'AST%', title: 'Anteil der Team-Körbe, die er auflegt', get: r => r.a.astPct, render: r => pct(r.a.astPct), align: 'r' },
    { key: 'orbp', label: 'OREB%', get: r => r.a.orbPct, render: r => pct(r.a.orbPct), align: 'r' },
    { key: 'drbp', label: 'DREB%', get: r => r.a.drbPct, render: r => pct(r.a.drbPct), align: 'r' },
    { key: 'stlp', label: 'STL%', get: r => r.a.stlPct, render: r => dec(r.a.stlPct, 1), align: 'r' },
    { key: 'blkp', label: 'BLK%', get: r => r.a.blkPct, render: r => dec(r.a.blkPct, 1), align: 'r' },
    { key: 'tovp', label: 'TOV%', title: 'Ballverluste pro 100 eigene Abschlüsse', get: r => r.a.tovPct, render: r => pct(r.a.tovPct), align: 'r' },
    { key: 'astto', label: 'A/TO', get: r => r.a.astTo, render: r => dec(r.a.astTo, 2), align: 'r' },
    { key: 'gmsc', label: 'GmSc', title: 'Game Score pro Spiel (Hollinger)', get: r => r.a.gmsc, render: r => <b>{dec(r.a.gmsc, 1)}</b>, align: 'r' },
    { key: 'per36', label: 'GmSc/36', get: r => r.a.per36, render: r => dec(r.a.per36, 1), align: 'r' },
    { key: 'pm', label: '+/-', get: r => r.a.pm, render: r => <span style={{ color: r.a.pm > 0 ? 'var(--good)' : r.a.pm < 0 ? 'var(--bad)' : undefined }}>{r.a.pm > 0 ? '+' : ''}{dec(r.a.pm, 1)}</span>, align: 'r' },
  ];

  const teamRows = standings(s, lg).map(r => ({ ...r, ...teamRatings(s, r.team.id) }));
  type T = typeof teamRows[number];
  const sign = (v: number) => `${v > 0 ? '+' : ''}${dec(v, 1)}`;
  const teamCols: Col<T>[] = [
    { key: 'team', label: 'Team', get: r => r.team.name, render: r => <TeamLink t={r.team} /> },
    { key: 'wl', label: 'Bilanz', get: r => r.w - r.l, render: r => `${r.w}-${r.l}`, align: 'r' },
    { key: 'ortg', label: 'ORtg', title: 'Punkte pro 100 Angriffe', get: r => r.ortg, render: r => dec(r.ortg, 1), align: 'r' },
    { key: 'drtg', label: 'DRtg', title: 'Gegenpunkte pro 100 Angriffe (weniger ist besser)', get: r => -r.drtg, render: r => dec(r.drtg, 1), align: 'r' },
    { key: 'net', label: 'Net', get: r => r.net, render: r => <b style={{ color: r.net > 0 ? 'var(--good)' : 'var(--bad)' }}>{sign(r.net)}</b>, align: 'r' },
    { key: 'pace', label: 'Pace', title: 'Angriffe pro Spiel', get: r => r.pace, render: r => dec(r.pace, 1), align: 'r' },
    { key: 'ppg', label: 'Pkt', get: r => r.pf / Math.max(1, r.w + r.l), render: r => dec((r.pf / Math.max(1, r.w + r.l)), 1), align: 'r' },
    { key: 'opp', label: 'Gegner', get: r => -r.pa / Math.max(1, r.w + r.l), render: r => dec((r.pa / Math.max(1, r.w + r.l)), 1), align: 'r' },
  ];

  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Statistiken</h1><div class="spacer" />
      {/* Feste Reihenfolge, nichts verschwindet beim Reiterwechsel (Luis 13.12.): nicht passende Auswahl nur ausgegraut */}
      <div style={{ opacity: view === 'teams' || view === 'race' || view === 'ana' ? 0.35 : 1, pointerEvents: view === 'teams' || view === 'race' || view === 'ana' ? 'none' : undefined }}><Seg value={po ? 'po' : 'rs'} onChange={v => setPo(v === 'po')} options={[['rs', 'Hauptrunde'], ['po', 'Playoffs']]} /></div>
      <Seg value={view} onChange={setView} options={[['lead', 'Bestenlisten'], ['adv', 'Erweitert'], ['teams', 'Teams'], ['race', 'Award-Rennen'], ['ana', 'Analyse']]} />
      <div style={{ visibility: view === 'ana' ? 'hidden' : undefined }}><LeaguePicker s={s} value={lg} onChange={v => go(`/stats/${v}`)} /></div>
    </div>
    {view === 'ana' ? <Analysis />
    : view === 'race' ? <AwardRace lg={lg as LeagueId} />
    : view === 'teams' ? (teamRows.every(r => r.games === 0) ? <div class="card muted">Noch keine Spiele.</div> :
      <Card title="Team-Effizienz (Hauptrunde)"><Table key="teams" rows={teamRows} cols={teamCols} initial={['net', -1]} rowClass={r => (r.team.id === s.userTeamId ? 'me' : '')} /></Card>)
    : qualified.length === 0 ? <div class="card muted">Noch keine Statistiken.</div>
    : view === 'adv' ? <Card title="Erweiterte Spielerwerte"><Table key="adv" rows={qualified} cols={advCols} initial={['gmsc', -1]} rowClass={mine} limit={50} /></Card>
    : <div class="grid g3">{(Object.keys(LABEL) as K[]).map(k => <Card title={LABEL[k]}>
        {board(k).map((r, i) => <div class="list-item" style={{ background: r.p.teamId === s.userTeamId ? 'color-mix(in srgb, var(--team) 14%, transparent)' : undefined }}>
          <span class="num dim" style={{ width: 18 }}>{i + 1}</span><TeamLink t={s.teams[r.team]} short /><a href={`#/player/${r.p.id}`} style={{ color: 'inherit' }}>{(r.p as Player).firstName[0]}. {r.p.lastName}</a><div class="spacer" /><b class="num">{k === 'pm' && r[k] > 0 ? '+' : ''}{dec(r[k], 1)}</b>
        </div>)}
        {board(k).length === 0 && <div class="small muted">Noch zu wenige Versuche für eine Quote.</div>}
      </Card>)}</div>}
  </div>;
}

function AwardRace({ lg }: { lg: LeagueId }) {
  const s = useGame();
  const L = s.leagues[lg];
  const { rows, winPct } = awardRows(s, L, 0.3);
  const potm = (s.potm ?? []).filter(x => x.season === s.season && x.league === lg);
  const potmCard = potm.length > 0 && <Card title="Spieler des Monats">{potm.map(x => <div class="list-item small"><span class="muted" style={{ width: 60 }}>{fmtDate(s, x.day - 15, { month: 'long' })}</span><TeamLink t={s.teams[x.teamId]} short /><a href={`#/player/${x.playerId}`} style={{ color: 'inherit' }}>{x.name}</a><div class="spacer" /><span class="muted num">{x.line}</span></div>)}</Card>;
  if (!rows.length) return <>{potmCard}<div class="card muted">Das Award-Rennen startet, wenn alle Spieler etwa ein Drittel der Spiele absolviert haben.</div></>;
  const gain = (r: AwardRow) => { const h = r.p.history.find(x => x.season === s.season); return h ? r.p.ovr - h.ovr : 0; };
  const races: [string, (r: AwardRow) => number, (r: AwardRow) => boolean][] = [
    ['MVP', r => AWARD_SCORE.mvp(r, winPct), () => true],
    ['Defensive Player of the Year', AWARD_SCORE.dpoy, () => true],
    ['Rookie of the Year', AWARD_SCORE.roy, r => isRookie(s, r)],
    ['Sixth Man of the Year', AWARD_SCORE.sixth, isSixth],
    ['Most Improved Player', r => gain(r) * 2 + r.eff * 0.15, r => !isRookie(s, r) && gain(r) >= 3],
  ];
  return <div class="grid g2">{potmCard && <div style={{ gridColumn: '1 / -1' }}>{potmCard}</div>}{races.map(([name, f, ok]) => {
    const top = rows.filter(ok).sort((a, b) => f(b) - f(a)).slice(0, 5);
    const max = top.length ? f(top[0]) : 1;
    return <Card title={name}>{top.length ? top.map((r, i) => <div class="list-item" style={{ background: r.p.teamId === s.userTeamId ? 'color-mix(in srgb, var(--team) 14%, transparent)' : undefined }}>
      <span class="num dim" style={{ width: 18 }}>{i + 1}</span><TeamLink t={s.teams[r.team]} short /><a href={`#/player/${r.p.id}`} style={{ color: 'inherit', minWidth: 0 }} class="ell">{r.p.firstName[0]}. {r.p.lastName}</a>
      <div class="spacer" /><span class="small muted num">{name.startsWith('Most') ? `OVR +${gain(r)}` : name.startsWith('Defensive') ? `${dec(r.spg, 1)}/${dec(r.bpg, 1)}/${dec(r.rpg, 1)}` : `${dec(r.ppg, 1)}/${dec(r.rpg, 1)}/${dec(r.apg, 1)}`}</span>
      <div class="bar" style={{ width: 60 }}><i style={{ width: `${Math.max(5, f(r) / max * 100)}%`, background: i === 0 ? 'var(--good)' : 'var(--accent)' }} /></div>
    </div>) : <div class="muted">Noch keine Kandidaten.</div>}</Card>;
  })}
    <div class="small dim" style={{ gridColumn: '1 / -1' }}>Werte: Punkte/Rebounds/Assists pro Spiel (Defensive: Steals/Blocks/Rebounds). Der Balken zeigt den Abstand zum Führenden. Gewertet wird am Saisonende (mindestens 60 % der Spiele).</div>
  </div>;
}

function Analysis() {
  const s = useGame();
  const a = s.analytics?.season === s.season ? s.analytics : null;
  const [minMin, setMinMin] = useState(10);
  if (!a || !a.games) return <div class="card muted">Die Analyse sammelt Daten aus deinen eigenen Spielen. Nach dem ersten Pflichtspiel geht es los.</div>;
  const name = (id: string) => s.players[id]?.lastName ?? '?';
  const lus = lineupRows(s, minMin);
  type L = typeof lus[number];
  const sign = (v: number) => `${v > 0 ? '+' : ''}${dec(v, 1)}`;
  const luCols: Col<L>[] = [
    { key: 'five', label: 'Aufstellung', get: r => r.ids.map(name).join(' '), render: r => <span class="small">{r.ids.map(id => s.players[id]).sort((x, y) => ['PG', 'SG', 'SF', 'PF', 'C'].indexOf(x?.pos ?? '') - ['PG', 'SG', 'SF', 'PF', 'C'].indexOf(y?.pos ?? '')).map((p, i) => <>{i ? ' · ' : ''}<a href={`#/player/${p?.id}`} style={{ color: 'inherit' }}>{p?.lastName ?? '?'}</a></>)}</span> },
    { key: 'min', label: 'Min', get: r => r.min, render: r => Math.round(r.min), align: 'r' },
    { key: 'ortg', label: 'ORtg', title: 'Punkte pro 100 eigene Angriffe', get: r => r.ortg, render: r => dec(r.ortg, 0), align: 'r' },
    { key: 'drtg', label: 'DRtg', title: 'Gegenpunkte pro 100 Angriffe (weniger ist besser)', get: r => -r.drtg, render: r => dec(r.drtg, 0), align: 'r' },
    { key: 'net', label: 'Net', get: r => r.net, render: r => <b style={{ color: r.net > 0 ? 'var(--good)' : 'var(--bad)' }}>{sign(r.net)}</b>, align: 'r' },
    { key: 'pm', label: '+/-', get: r => r.pm, render: r => sign(r.pm).replace('.0', ''), align: 'r' },
  ];
  const team = zoneProfile(a.team), opp = zoneProfile(a.opp);
  const pl = Object.entries(a.players).map(([id, z]) => ({ p: s.players[id], z: zoneProfile(z) })).filter(x => x.p && x.p.teamId === s.userTeamId && x.z.reduce((n, k) => n + k.att, 0) >= 20);
  type P = typeof pl[number];
  const zcol = (i: number): Col<P> => ({ key: `z${i}`, label: ZONE_LABEL[team[i].zone], get: r => r.z[i].att, render: r => r.z[i].att ? <span>{dec(r.z[i].pct, 0)}% <span class="dim small">({r.z[i].att})</span></span> : <span class="dim">–</span>, align: 'r' });
  const pCols: Col<P>[] = [
    { key: 'name', label: 'Spieler', get: r => r.p.lastName, render: r => <a href={`#/player/${r.p.id}`} style={{ color: 'inherit', fontWeight: 600 }}>{r.p.firstName[0]}. {r.p.lastName}</a> },
    { key: 'fga', label: 'Würfe', get: r => r.z.reduce((n, k) => n + k.att, 0), align: 'r' },
    ...[0, 1, 2, 3, 4].map(zcol),
  ];
  const best = [...lus].filter(r => r.min >= 20).sort((x, y) => y.net - x.net)[0];
  return <div class="grid" style={{ gap: 14 }}>
    <Card title={`Fünfer-Aufstellungen (${a.games} Spiele)`} right={<Seg value={minMin} onChange={setMinMin} options={[[5, 'ab 5 Min'], [10, 'ab 10'], [30, 'ab 30']]} />}>
      {best && <div class="small" style={{ marginBottom: 8 }}><Icon e="💡" /> Stärkster Fünfer (ab 20 Min): <b>{best.ids.map(name).join(', ')}</b> mit {sign(best.net)} Punkten pro 100 Angriffe.</div>}
      {lus.length ? <Table key={`lu${minMin}`} rows={lus} cols={luCols} initial={['min', -1]} limit={15} /> : <div class="muted small">Noch keine Aufstellung mit so vielen Minuten.</div>}
    </Card>
    <Card title="Wurfprofil: ihr und eure Gegner">
      <div class="grid" style={{ gap: 8 }}>
        {team.map((z, i) => <div class="row" style={{ gap: 10, alignItems: 'center' }}>
          <span style={{ width: 120 }} class="small">{ZONE_LABEL[z.zone]}</span>
          <div style={{ flex: 1 }}>
            <div class="row small" style={{ gap: 6, alignItems: 'center' }}><span style={{ width: 52 }} class="dim">Ihr</span><div class="bar" style={{ flex: 1 }}><i style={{ width: `${z.share}%`, background: 'var(--accent)' }} /></div><span class="num" style={{ width: 120, textAlign: 'right' }}>{dec(z.share, 0)}% · {dec(z.pct, 0)}% Quote</span></div>
            <div class="row small" style={{ gap: 6, alignItems: 'center' }}><span style={{ width: 52 }} class="dim">Gegner</span><div class="bar" style={{ flex: 1 }}><i style={{ width: `${opp[i].share}%`, background: 'var(--bad)' }} /></div><span class="num" style={{ width: 120, textAlign: 'right' }}>{dec(opp[i].share, 0)}% · {dec(opp[i].pct, 0)}% Quote</span></div>
          </div>
          <span class="small" style={{ width: 90, textAlign: 'right' }} title="Punkte pro Wurf (ohne Freiwürfe)">{dec(z.pps, 2)} vs <span class={z.pps >= opp[i].pps ? 'good' : 'bad'}>{dec(opp[i].pps, 2)}</span></span>
        </div>)}
        <div class="small dim">Balken = Anteil der Würfe aus der Zone. Rechts: Punkte pro Wurf (ihr gegen eure Gegner). Wenig Mitteldistanz und viele Würfe am Korb oder von der Dreierlinie sind meist effizienter.</div>
      </div>
    </Card>
    <Card title="Wurfzonen eurer Spieler">{pl.length ? <Table key="pz" rows={pl} cols={pCols} initial={['fga', -1]} /> : <div class="muted small">Noch zu wenige Würfe.</div>}</Card>
  </div>;
}
