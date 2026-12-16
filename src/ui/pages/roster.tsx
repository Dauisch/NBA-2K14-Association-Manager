import { ov, potShown } from '../components';
import { Face } from '../portraits';
import { dec } from '../../world/format';
import { farmName, farmBlock, toggleFarm, glLine } from '../../world/farm';
import { foreignStatus } from '../../world/foreign';
import { convertTenDay } from '../../world/tenday';
import { loanedOut } from '../../world/loan';
import { twoWayPlayers, toggleCallUp, convertTwoWay, convertBlock, releaseTwoWay, TWO_WAY_GAMES, TWO_WAY_SLOTS } from '../../world/twoway';
import { avgGrade } from '../../world/season';
import { gradeColor } from './game';
import { teamChemistry, captainOf, setCaptain } from '../../world/chemistry';
import { useState } from 'preact/hooks';
import { roleOf, setRole, expectedRole, ROLE_NAMES, type Role } from '../../world/roles';
import { useGame, commit } from '../store';
import { Table, RB, DayRB, Fitness, Morale, FormArrow, Flag, Seg, toast, type Col } from '../components';
import type { Player, RatingKey } from '../../engine/types';
import { RATING_GROUPS, RATING_NAMES } from '../../engine/types';
import { archetype } from '../../engine/ratings';
import { teamPlayers, fmtMoney, type GameState } from '../../world/state';
import { potRange } from '../../world/scouting';
import { Icon } from '../icons';

export function seasonAvg(s: GameState, p: Player, teamId?: string) {
  const st = p.stats.filter(x => x.season === s.season && !x.playoffs && (!teamId || x.teamId === teamId));
  const t = { gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, pm: 0 };
  for (const x of st) { t.gp += x.s.gp; t.min += x.s.min; t.pts += x.s.pts; t.reb += x.s.orb + x.s.drb; t.ast += x.s.ast; t.stl += x.s.stl; t.blk += x.s.blk; t.tov += x.s.tov; t.fgm += x.s.fgm; t.fga += x.s.fga; t.tpm += x.s.tpm; t.tpa += x.s.tpa; t.ftm += x.s.ftm; t.fta += x.s.fta; t.pm += x.s.pm; }
  const g = Math.max(1, t.gp);
  return { gp: t.gp, min: t.min / g, pts: t.pts / g, reb: t.reb / g, ast: t.ast / g, stl: t.stl / g, blk: t.blk / g, tov: t.tov / g, fg: t.fga ? t.fgm / t.fga * 100 : 0, tp: t.tpa ? t.tpm / t.tpa * 100 : 0, ft: t.fta ? t.ftm / t.fta * 100 : 0, pm: t.pm / g };
}

export function playerCols(s: GameState, mode: string, teamId?: string): Col<Player>[] {
  const tid = teamId ?? s.userTeamId; const cur = s.teams[tid] ? s.leagues[s.teams[tid].leagueId].currency : '$';
  const base: Col<Player>[] = [
    { key: 'no', label: '#', get: p => p.jersey, align: 'c' },
    { key: 'name', label: 'Name', get: p => p.lastName, render: p => <a href={`#/player/${p.id}`} style={{ color: 'inherit', fontWeight: 650, display: 'inline-flex', alignItems: 'center', gap: 6 }}>{p.ext2k?.pt !== undefined && <Face p={p} colors={(p.teamId && s.teams[p.teamId]?.colors) || ['#444', '#888']} size={44} />}<Flag nat={p.nat} /> {p.firstName} {p.lastName}{p.youth && <Icon n="sprout" size={13} class="good" title="Jugendspieler" />}{teamId === s.userTeamId ? <Flags s={s} p={p} /> : null}{p.teamId && captainOf(s, p.teamId)?.id === p.id ? <span class="pill" style={{ marginLeft: 6, padding: '0 5px', fontSize: 10 }} title="Kapitän">C</span> : null}</a> },
    { key: 'pos', label: 'Pos', get: p => ['PG', 'SG', 'SF', 'PF', 'C'].indexOf(p.pos), render: p => <span class="pos">{p.pos}</span>, align: 'c' },
    { key: 'age', label: 'Alter', get: p => s.season - p.born, align: 'r' },
    { key: 'ovr', label: 'OVR', get: p => ov(p), render: p => <RB v={ov(p)} size="sm" />, align: 'c' },
  ];
  if (mode === 'overview') return [...base,
    ...(teamId === s.userTeamId ? [{ key: 'role', label: 'Rolle', title: 'Erwartete Spielzeit: Star 32, Starter 27, Rotation 18, Bank 8, Talent 10 Minuten', get: (p: Player) => ['star', 'starter', 'rotation', 'bench', 'prospect'].indexOf(roleOf(s, p)), render: (p: Player) => <select class="role-sel" value={roleOf(s, p)} onChange={e => { toast(setRole(s, p, (e.target as HTMLSelectElement).value as Role)); commit(); }}>{(Object.keys(ROLE_NAMES) as Role[]).map(r => <option value={r}>{ROLE_NAMES[r]}{r === expectedRole(s, p) ? ' ✓' : ''}</option>)}</select> }] : []),
    { key: 'pot', label: 'POT', get: p => potShown(s, p)[1], render: p => { const r = potShown(s, p); return <span class="num muted">{r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`}</span>; }, align: 'c', title: 'Potenzial (Schätzung des Staffs)' },
    { key: 'day', label: 'Heute', get: p => ov(p), render: p => <DayRB p={p} />, align: 'c', title: 'Tagesrating' },
    ...(teamId && s.teams[teamId]?.domestic ? [((t) => { const gp = (p: Player, lg: string) => p.stats.filter(x => x.season === s.season && x.league === lg && x.teamId === teamId).reduce((a, x) => a + x.s.gp, 0); return { key: 'load', label: `${t.leagueId} / ${t.domestic}`, title: `Einsätze diese Saison: ${s.leagues[t.leagueId].name} / ${s.leagues[t.domestic!].name} (inkl. Playoffs)`, get: (p: Player) => gp(p, t.leagueId) + gp(p, t.domestic!), render: (p: Player) => <span class="num small">{gp(p, t.leagueId)}<span class="muted"> / {gp(p, t.domestic!)}</span></span>, align: 'c' as const }; })(s.teams[teamId])] : []),
    { key: 'fit', label: 'Fitness', get: p => (p.injury && p.injury.daysOut > 0 ? -1 : p.fitness), render: p => <Fitness p={p} />, align: 'c' },
    { key: 'mor', label: 'Moral', get: p => p.morale, render: p => <Morale p={p} />, align: 'c' },
    { key: 'form', label: 'Form', get: p => p.form, render: p => <FormArrow p={p} />, align: 'c' },
    { key: 'grade', label: 'Ø Note', title: 'Durchschnittliche Spielnote dieser Saison (2–10)', get: p => avgGrade(p, s.season) ?? 0, render: p => { const g = avgGrade(p, s.season); return g === null ? <span class="dim">–</span> : <b class="num" style={{ color: gradeColor(g) }}>{dec(g, 1)}</b>; }, align: 'c' },
    { key: 'type', label: 'Typ', hide: typeof window !== 'undefined' && window.innerWidth < 1600, get: p => archetype(p), render: p => <span class="small muted">{archetype(p)}</span> },
    { key: 'sal', label: 'Gehalt', get: p => p.contract?.salary ?? 0, render: p => <span class="num">{p.contract ? fmtMoney(p.contract.salary, cur) : '–'}</span>, align: 'r' },
    { key: 'exp', label: 'bis', get: p => p.contract?.expires ?? 0, render: p => <span class={`num ${p.contract && p.contract.expires <= s.season ? 'warn' : ''}`}>{p.contract ? `${p.contract.expires}` : '–'}</span>, align: 'r' },
  ];
  if (mode === 'stats') return [...base,
    ...(['gp', 'min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fg', 'tp', 'ft', 'pm'] as const).map(k => ({
      key: k, label: { gp: 'Sp', min: 'Min', pts: 'Pkt', reb: 'Reb', ast: 'Ast', stl: 'Stl', blk: 'Blk', tov: 'TO', fg: 'FG%', tp: '3P%', ft: 'FT%', pm: '+/-' }[k],
      get: (p: Player) => seasonAvg(s, p, teamId)[k], render: (p: Player) => { const v = seasonAvg(s, p, teamId)[k]; return <span class="num">{k === 'gp' ? v : dec(v, 1)}</span>; }, align: 'r' as const,
    })),
  ];
  // Attribute
  const group = RATING_GROUPS.find(g => g.name === mode) ?? RATING_GROUPS[0];
  return [...base, ...group.keys.map((k: RatingKey) => ({ key: k, label: RATING_NAMES[k].split(' ')[0].slice(0, 8), title: RATING_NAMES[k], get: (p: Player) => p.ratings[k], render: (p: Player) => <RB v={p.ratings[k]} size="sm" />, align: 'c' as const }))];
}

export function RosterPage() {
  const s = useGame();
  const [mode, setMode] = useState('overview');
  const ps = teamPlayers(s, s.userTeamId);
  const senior = ps.filter(p => !p.youth), youth = ps.filter(p => p.youth);
  const cols = playerCols(s, mode, s.userTeamId);
  return <div>
    <div class="page-h"><h1>Kader</h1><span class="muted">{senior.length} Spieler{youth.length ? ` · ${youth.length} Jugend` : ''}</span>
      {(() => { const ch = teamChemistry(s, s.userTeamId); const names = ch.newcomers.map(id => s.players[id]?.lastName).filter(Boolean).join(', '); return <span class={`pill ${ch.chem >= 85 ? 'good' : ch.chem >= 70 ? '' : 'warn'}`} title={`Eingespielte Teams treffen etwas besser. Neue Leistungsträger brauchen rund 15 Spiele.${names ? ` Noch nicht eingespielt: ${names}.` : ''}`}><Icon e="🤝" /> Teamchemie {ch.chem}%</span>; })()}
      {(() => { const cap = captainOf(s, s.userTeamId); return <label class="small row" style={{ gap: 6 }} title="Der Kapitän prägt die Kabine: gute Führung hebt die Teamchemie, schwache senkt sie.">Kapitän
        <select value={cap?.id ?? ''} onChange={e => { const m = setCaptain(s, s.userTeamId, (e.target as HTMLSelectElement).value); if (m) toast(m); commit(); }}>
          {[...senior].sort((a, b) => b.ratings.leadership - a.ratings.leadership).map(p => <option value={p.id}>{p.lastName} (Führung {Math.round(p.ratings.leadership)})</option>)}
        </select></label>; })()}
      {(() => { const t = s.teams[s.userTeamId]; const fs = foreignStatus(s, t.id, t.domestic && t.leagueId !== 'BBL' && t.domestic === 'BBL' ? 'BBL' : t.leagueId); return fs && <span class={`pill ${fs.short ? 'warn' : ''}`} title={`${fs.rule.name}: Im Spieltagskader (${fs.rule.size}) dürfen höchstens ${fs.rule.max} Ausländer stehen. Fehlen fitte Deutsche, bleiben Plätze leer.${fs.short ? ` Aktuell fehlen ${fs.short} fitte Deutsche.` : ''}`}><Icon e="🇩🇪" /> {fs.homeFit} Deutsche fit · {fs.away} Ausländer</span>; })()}
      <div class="spacer" />
      <Seg value={mode} onChange={setMode} options={[['overview', 'Übersicht'], ['stats', 'Statistik'], ...RATING_GROUPS.map(g => [g.name, g.name] as [string, string])]} />
    </div>
    <div class="card pad0"><Table rows={senior} cols={cols} initial={['ovr', -1]} /></div>
    {youth.length > 0 && <>
      <h2 style={{ margin: '20px 0 10px' }}>Jugend</h2>
      <div class="card pad0"><Table rows={youth} cols={cols} initial={['ovr', -1]} /></div>
    </>}
    <FarmCard />
    <TenDayCard />
    <TwoWayCard />
    {loanedOut(s).length > 0 && <>
      <h2 style={{ margin: '20px 0 10px' }}>{s.teams[s.userTeamId].leagueId === 'NBA' ? 'In Europa geparkt ' : 'Verliehen '}</h2>
      <div class="card">{loanedOut(s).map(p => { const st = p.stats.filter(x => x.season === s.season && x.teamId === p.teamId && !x.playoffs); const gp = st.reduce((a, x) => a + x.s.gp, 0), min = st.reduce((a, x) => a + x.s.min, 0), pts = st.reduce((a, x) => a + x.s.pts, 0);
        return <div class="list-item"><span class="pos">{p.pos}</span><a href={`#/player/${p.id}`}>{p.firstName[0]}. {p.lastName}</a><span class="small muted">bei {s.teams[p.teamId!]?.name}</span><div class="spacer" /><span class="small num">{gp} Sp · {gp ? dec((min / gp), 1) : '0'} Min · {gp ? dec((pts / gp), 1) : '0'} Pkt</span><RB v={ov(p)} size="sm" /></div>; })}</div>
    </>}
  </div>;
}

function FarmCard() {
  const s = useGame();
  const t = s.teams[s.userTeamId];
  const name = farmName(t.leagueId);
  if (!name || s.phase === 'offseason') return null;
  const RANK: Record<string, number> = { prospect: 0, bench: 1, rotation: 2, starter: 3, star: 4 };
  const list = teamPlayers(s, t.id).filter(p => p.farm || !farmBlock(s, p)).sort((a, b) => Number(b.farm ?? 0) - Number(a.farm ?? 0) || RANK[roleOf(s, a)] - RANK[roleOf(s, b)] || b.hidden.potential - a.hidden.potential);
  if (!list.length) return null;
  const nba = t.leagueId === 'NBA';
  return <>
    <h2 style={{ margin: '20px 0 10px' }}>{nba ? 'G League' : 'Doppellizenz · ProA'}</h2>
    <div class="card">
      {list.map(p => <div class="list-item wrap"><span class="pos">{p.pos}</span><a href={`#/player/${p.id}`}>{p.firstName[0]}. {p.lastName}</a><span class="small muted">{s.season - p.born} J.</span>
        {p.farm && <span class="pill small good">{nba ? 'G League' : 'ProA + BBL'}</span>}
        {(() => { const l = nba ? glLine(s, p) : undefined; return l && <span class="small muted num" title={`G League ${l.gp} Spiele, Bestwert ${l.best} Punkte`}>{dec(l.pts / l.gp, 1)} Pkt · {dec(l.reb / l.gp, 1)} Reb · {dec(l.ast / l.gp, 1)} Ast · {dec(l.min / l.gp, 0)} Min ({l.gp} Sp.)</span>; })()}
        {!p.farm && <span class={`pill small ${roleOf(s, p) === 'starter' || roleOf(s, p) === 'star' ? 'warn' : ''}`} title={roleOf(s, p) === 'starter' || roleOf(s, p) === 'star' ? 'Stammspieler: fehlt dann bei deinen Spielen' : ''}>{ROLE_NAMES[roleOf(s, p)]}</span>}
        <div class="spacer" /><RB v={ov(p)} size="sm" />
        <button class={`btn sm ${p.farm ? '' : 'team'}`} onClick={() => { toast(toggleFarm(s, p)); commit(); }}>{p.farm ? 'Zurückholen' : nba ? 'In die G League' : 'Doppellizenz'}</button>
      </div>)}
      <div class="small dim" style={{ marginTop: 6 }}>{nba ? 'Spieler unter 26 mit höchstens 3 NBA-Jahren sammeln in der G League Spielzeit (zwei Spiele pro Woche) und entwickeln sich, fehlen aber bei NBA-Spielen. Wie in der NBA läuft das Gehalt weiter und sie zählen weiter zum 15er-Kader; zurückholen geht jederzeit.' : 'Spieler bis 22 spielen mit Doppellizenz zusätzlich in der ProA: mehr Spielzeit für die Entwicklung, dafür etwas weniger Frische. Für die BBL bleiben sie verfügbar.'}</div>
    </div>
  </>;
}

function TenDayCard() {
  const s = useGame();
  const list = teamPlayers(s, s.userTeamId).filter(p => p.tenDay);
  if (!list.length) return null;
  return <>
    <h2 style={{ margin: '20px 0 10px' }}>Zehn-Tages-Verträge</h2>
    <div class="card">
      {list.map(p => { const left = Math.max(0, Math.ceil(p.tenDay!.until - s.day));
        return <div class="list-item wrap"><span class="pos">{p.pos}</span><a href={`#/player/${p.id}`}>{p.firstName[0]}. {p.lastName}</a><span class="small muted">{s.season - p.born} J.</span>
          <span class={`pill small ${left <= 2 ? 'warn' : ''}`}><Icon e="⏱️" /> noch {left} {left === 1 ? 'Tag' : 'Tage'} · {p.tenDay!.n}. von 2</span>
          <div class="spacer" /><RB v={ov(p)} size="sm" />
          <button class="btn sm team" title="Minimum-Vertrag bis Saisonende" onClick={() => { toast(convertTenDay(s, p)); commit(); }}>Fest übernehmen</button>
          <button class="btn sm" title="Minimum-Vertrag bis Saisonende plus ein weiteres Jahr" onClick={() => { toast(convertTenDay(s, p, true)); commit(); }}>+1 Jahr</button>
        </div>; })}
      <div class="small dim" style={{ marginTop: 6 }}>Läuft der Vertrag aus, wird er wieder Free Agent. Nach zwei Zehn-Tages-Verträgen geht es nur noch mit einem normalen Vertrag.</div>
    </div>
  </>;
}

function TwoWayCard() {
  const s = useGame();
  if (s.teams[s.userTeamId].leagueId !== 'NBA') return null;
  const tw = twoWayPlayers(s, s.userTeamId);
  return <>
    <h2 style={{ margin: '20px 0 10px' }}>Two-Way · G League <span class="small muted">{tw.length}/{TWO_WAY_SLOTS} Plätze</span></h2>
    <div class="card">
      {!tw.length && <div class="small muted">Noch keine Two-Way-Spieler. Free Agents bis 25 mit höchstens 3 NBA-Jahren findest du unter <a href="#/market">Trades → Free Agents</a>. Sie zählen nicht zum Kader und nicht zum Cap und dürfen bis zu {TWO_WAY_GAMES} NBA-Spiele machen (keine Playoffs).</div>}
      {tw.map(p => { const w = p.twoWay!; const full = w.gp >= TWO_WAY_GAMES; const cb = convertBlock(s, p);
        return <div class="list-item wrap"><span class="pos">{p.pos}</span><a href={`#/player/${p.id}`}>{p.firstName[0]}. {p.lastName}</a><span class="small muted">{s.season - p.born} J.</span>
          <span class={`pill small ${w.up ? 'good' : ''}`}>{w.up ? 'NBA-Kader' : 'G League'}</span>
          <span class={`small num ${w.gp >= TWO_WAY_GAMES - 5 ? 'warn' : 'muted'}`} title="NBA-Spiele dieser Saison">{w.gp}/{TWO_WAY_GAMES} Sp</span>
          <div class="spacer" /><RB v={ov(p)} size="sm" />
          <button class="btn sm" disabled={full} title={full ? 'Limit erreicht' : 'Steht bei NBA-Spielen zur Verfügung (spielt, wenn er zu den besten 13 gehört)'} onClick={() => { toggleCallUp(s, p); commit(); }}>{w.up ? 'In die G League' : 'Hochziehen'}</button>
          <button class="btn sm team" disabled={!!cb} title={cb ?? 'Normaler Vertrag zum Minimum, zählt dann zum Kader und Cap'} onClick={() => { const r = convertTwoWay(s, p); toast(r ?? `${p.lastName} hat jetzt einen NBA-Vertrag`); commit(); }}>Umwandeln</button>
          <button class="btn sm" onClick={() => { releaseTwoWay(s, p); toast(`${p.lastName} entlassen`); commit(); }}>Entlassen</button>
        </div>; })}
    </div>
  </>;
}

/** Kleine Status-Symbole am Namen: Vertragsjahr, Trade-Block, Nationalspieler, offene Versprechen. */
function Flags({ s, p }: { s: GameState; p: Player }) {
  const f: [string, string][] = [];
  if (p.contract && p.contract.expires <= s.season && !p.youth) f.push(['📝', `Vertragsjahr: Der Vertrag läuft nach dieser Saison aus${p.cy ? '. Er spielt um seinen nächsten Vertrag (+1 Tagesform)' : ''}`]);
  if (p.transferListed) f.push(['🏷️', 'Steht auf dem Trade-Block']);
  if (p.farm) f.push([s.teams[s.userTeamId].leagueId === 'NBA' ? '🏟️' : '🔁', s.teams[s.userTeamId].leagueId === 'NBA' ? 'In der G League' : 'Doppellizenz (ProA)']);
  if (p.tenDay) f.push(['⏱️', `Zehn-Tages-Vertrag bis Tag ${p.tenDay.until}`]);
  if (p.suspended) f.push(['⛔', `Gesperrt für ${p.suspended} Spiel(e) nach Platzverweis`]);
  if (p.contract?.noTrade) f.push(['🚫', 'No-Trade-Klausel: kann Trades per Veto stoppen']);
  if (p.intl && p.intl.caps > 0) f.push(['🌐', `Nationalspieler (${p.intl.caps} Länderspiele)`]);
  if (p.promises?.length) f.push(['🤝', `Offenes Versprechen: ${p.promises.map(x => x.text).join(', ')}`]);
  if (!f.length) return null;
  return <span style={{ marginLeft: 4, display: 'inline-flex', verticalAlign: 'middle' }}>{f.map(([i, t]) => <Icon e={i} size={13} title={t} class="dim" style={{ marginLeft: 3 }} />)}</span>;
}
