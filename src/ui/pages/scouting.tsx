import { ov, potShown } from '../components';
import { dec } from '../../world/format';
import { useState } from 'preact/hooks';
import { missionTargets, missionDays, missionAccuracy, startMission } from '../../world/missions';
import { inviteWorkout, workoutOf, workoutOpen, workoutSlots, workoutUsed } from '../../world/workout';
import { useGame, commit, go } from '../store';
import { Card, Seg, Table, RB, Flag, TeamLink, toast, type Col } from '../components';
import type { Player } from '../../engine/types';
import { archetype } from '../../engine/ratings';
import { teamPlayers } from '../../world/state';
import { potRange, knowledge, scoutPlayer, staffRating, scoutQueue, scoutCapacity } from '../../world/scouting';
import { draftProspects, draftOrder } from '../../world/manage';
import { Icon } from '../icons';
import { facilities, FACILITIES } from '../../world/facilities';
import { teamName } from '../../world/state';

export function ScoutingPage({ tab }: { tab?: string }) {
  const s = useGame();
  const t = tab ?? 'youth';
  const cols = (extra: Col<Player>[] = []): Col<Player>[] => [
    { key: 'name', label: 'Name', get: p => p.lastName, render: p => <a href={`#/player/${p.id}`} style={{ color: 'inherit', fontWeight: 650 }}><Flag nat={p.nat} /> {p.firstName} {p.lastName}</a> },
    { key: 'pos', label: 'Pos', get: p => p.pos, render: p => <span class="pos">{p.pos}</span> },
    { key: 'age', label: 'Alter', get: p => s.season - p.born, align: 'r' },
    { key: 'h', label: 'Größe', get: p => p.heightCm, render: p => <span class="num">{p.heightCm}</span>, align: 'r' },
    { key: 'ovr', label: 'OVR', get: p => ov(p), render: p => <RB v={ov(p)} size="sm" />, align: 'c' },
    { key: 'pot', label: 'POT', get: p => potShown(s, p)[1], render: p => { const r = potShown(s, p); return <span class="num" style={{ fontWeight: 700 }}>{r[0]}–{r[1]}</span>; }, align: 'c' },
    { key: 'know', label: 'Wissen', get: p => knowledge(s, p), render: p => <span class="small muted">{Math.round(knowledge(s, p))}%</span>, align: 'r' },
    { key: 'type', label: 'Typ', get: p => archetype(p), render: p => <span class="small muted">{archetype(p)}</span> },
    ...extra,
  ];
  const scoutBtn: Col<Player> = { key: 'sc', label: '', get: () => 0, render: p => scoutQueue(s).some(x => x.pid === p.id) ? <span class="pill"><Icon e="⏳" /> unterwegs</span> : <button class="btn sm" onClick={() => { toast(scoutPlayer(s, p)); commit(); }}><Icon e="🔭" /> Scouten</button> };
  const cmb: Col<Player>[] = [
    { key: 'cv', label: 'Sprung', title: 'Draft Combine: max. Vertikalsprung (cm)', align: 'r', get: p => p.combine?.vert ?? 0, render: p => p.combine ? dec(p.combine.vert, 0) : '–' },
    { key: 'cs', label: 'Sprint', title: 'Draft Combine: ¾-Feld-Sprint (s), kleiner ist schneller', align: 'r', get: p => -(p.combine?.sprint ?? 9), render: p => p.combine ? dec(p.combine.sprint, 2).replace('.', ',') : '–' },
    { key: 'cw', label: 'Spannw.', title: 'Draft Combine: Spannweite minus Größe (cm)', align: 'r', get: p => p.combine ? p.combine.wing - p.combine.height : -99, render: p => p.combine ? `${p.combine.wing - p.combine.height >= 0 ? '+' : ''}${p.combine.wing - p.combine.height}` : '–' },
  ];
  const wkBtn: Col<Player> = { key: 'wk', label: '', get: p => (workoutOf(s, p.id) ? 1 : 0), render: p => workoutOf(s, p.id) ? <a class="pill good" href={`#/player/${p.id}`}>✓ Probetraining</a> : <button class="btn sm" disabled={!!workoutOpen(s) || workoutUsed(s) >= workoutSlots(s)} title={workoutOpen(s) || `${workoutSlots(s) - workoutUsed(s)} frei`} onClick={() => { const r = inviteWorkout(s, p); toast(r.text); commit(); }}><Icon e="🏀" /> Probetraining</button> };
  const queue = scoutQueue(s);
  const youth = teamPlayers(s, s.userTeamId).filter(p => p.youth);
  const prospects = draftProspects(s);
  const talents = Object.values(s.players).filter(p => !p.retired && !p.draftYear && p.teamId !== s.userTeamId && s.season - p.born <= 21);
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Scouting & Jugend</h1><span class="small muted">Chefscout: {staffRating(s, 'scout')}/99</span><div class="spacer" />
      <Seg value={t} onChange={v => go(`/scouting/${v}`)} options={[['youth', 'Eigene Jugend'], ['talents', 'Talente weltweit'], ['draft', 'NBA-Draft']]} />
    </div>
    {s.phase !== 'offseason' && (t !== 'youth' || queue.length > 0) && <div class="row wrap small" style={{ gap: 8 }}><span class="muted">Scouts unterwegs: {queue.length}/{scoutCapacity(s)}</span>{queue.map(x => s.players[x.pid] ? <a class="pill" href={`#/player/${x.pid}`}><Icon e="🔭" /> {s.players[x.pid].lastName} · noch {Math.max(0, x.due - s.day)} T.</a> : null)}</div>}
    {t === 'youth' && (() => {
      const team = s.teams[s.userTeamId]; const nba = team.leagueId === 'NBA';
      const best = youth.reduce<Player | null>((b, p) => !b || potShown(s, p)[1] > potRange(s, b)[1] ? p : b, null);
      const lvl = facilities(team).youth;
      return <div class="grid g4">
        <div class="tile"><span class="muted small">Jugendspieler</span><span class="big num">{youth.length}</span><span class="small muted">{nba ? 'NBA: Talente über den Draft' : 'rücken mit 19 auf'}</span></div>
        <div class="tile"><span class="muted small">Bestes Potenzial</span><span class="big num">{best ? `${potRange(s, best)[0]}–${potRange(s, best)[1]}` : '–'}</span><span class="small muted ell">{best ? <a href={`#/player/${best.id}`} style={{ color: 'inherit' }}>{best.firstName} {best.lastName}</a> : 'noch niemand'}</span></div>
        <div class="tile"><span class="muted small">{FACILITIES.youth.name}</span><span class="big num">{lvl}<span class="small muted" style={{ fontFamily: 'var(--font)', fontWeight: 500 }}> / 5</span></span><a class="small" href="#/finances">Ausbauen</a></div>
        <div class="tile"><span class="muted small">Scouts unterwegs</span><span class="big num">{queue.length}<span class="small muted" style={{ fontFamily: 'var(--font)', fontWeight: 500 }}> / {scoutCapacity(s)}</span></span><span class="small muted">Chefscout {staffRating(s, 'scout')}/99</span></div>
      </div>;
    })()}
    <MissionCard />
    {t === 'youth' && <Card title="Eigene Jugend" right={<span class="small muted">Jugendspieler rücken mit 19 automatisch auf. Du kannst sie früher hochziehen.</span>}>
      {youth.length === 0 ? <div class="muted">{s.teams[s.userTeamId].leagueId === 'NBA' ? 'NBA-Teams haben keine eigene Jugend – Talente kommen über den Draft.' : 'Keine Jugendspieler.'}</div> :
        <Table rows={youth} cols={cols([{ key: 'up', label: '', get: () => 0, render: p => <button class="btn sm team" onClick={() => { p.youth = false; commit(); toast(`${p.lastName} gehört jetzt zum Profikader`); }}><Icon e="⬆" /> Profikader</button> }])} initial={['pot', -1]} />}
    </Card>}
    {t === 'youth' && (() => {
      const radar = [...talents].sort((a, b) => potRange(s, b)[1] - potRange(s, a)[1] || b.ovr - a.ovr).slice(0, 6);
      return radar.length > 0 && <Card title="Talente auf dem Radar" right={<a class="small" href="#/scouting/talents">Alle Talente</a>}>
        <div class="small muted" style={{ marginBottom: 8 }}>Die vielversprechendsten Spieler bis 21 Jahre bei anderen Vereinen, nach dem, was deine Scouts wissen.</div>
        <div class="card pad0" style={{ boxShadow: 'none' }}><Table rows={radar} cols={cols([{ key: 'team', label: 'Team', get: p => p.teamId ?? '', render: p => p.teamId ? <TeamLink t={s.teams[p.teamId]} short /> : <span class="pill warn">FA</span> }, scoutBtn])} initial={['pot', -1]} /></div>
      </Card>;
    })()}
    {t === 'talents' && <>
      <div class="small muted">Spieler bis 21 Jahre in allen Ligen. Ohne Scouting ist die Potenzial-Spanne groß.</div>
      <div class="card pad0"><Table rows={talents} cols={cols([{ key: 'team', label: 'Team', get: p => p.teamId ?? '', render: p => p.teamId ? <TeamLink t={s.teams[p.teamId]} short /> : <span class="pill warn">FA</span> }, scoutBtn])} initial={['pot', -1]} limit={50} /></div>
    </>}
    {t === 'draft' && <>
      <div class="small muted">{prospects.length ? `Draftklasse ${s.season}: ${prospects.length} Prospects. Der Draft findet in der Offseason statt.` : 'Die Draftklasse wird in der Saison bekannt.'}</div>

      {prospects.length > 0 && (() => {
        const order = draftOrder(s).filter(o => o.round === 1);
        const est = (p: typeof prospects[number]) => { const r = potShown(s, p); return p.ovr * 0.4 + (r[0] + r[1]) / 2 * 0.6 - (s.season - p.born - 19) * 0.5; };
        const board = [...prospects].sort((x, y) => est(y) - est(x));
        const mine = order.filter(o => o.owner === s.userTeamId);
        return <Card title="Mock Draft (Experten-Prognose, 1. Runde)" right={mine.length ? <span class="pill good">Deine Picks: {mine.map(o => `#${o.pick}`).join(', ')}</span> : <span class="pill">Kein eigener Erstrundenpick</span>}>
          <div class="cols2">{order.map((o, i) => { const p = board[i]; if (!p) return null; const r = potShown(s, p); const pk = s.picks.find(x => x.id === o.id); return <div class="list-item small" style={{ background: o.owner === s.userTeamId ? 'color-mix(in srgb, var(--team) 22%, transparent)' : undefined, borderRadius: 6 }}>
            <span class="num muted" style={{ width: 24 }}>{o.pick}</span><TeamLink t={s.teams[o.owner]} short />
            {o.original !== o.owner && <span class="dim" title={`Ursprünglich von ${teamName(s.teams[o.original])}`}>(von {s.teams[o.original]?.abbr}{pk?.prot ? `, T${pk.prot}` : ''})</span>}
            <a href={`#/player/${p.id}`} class="ell" style={{ color: 'inherit' }}>{p.firstName} {p.lastName}</a><span class="pos">{p.pos}</span>
            <div class="spacer" /><span class="muted num">{s.season - p.born} J · POT {r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`}</span>
          </div>; })}</div>
          <div class="small dim" style={{ marginTop: 6 }}>Reihenfolge nach aktueller Tabelle (vor der Lotterie). Die Experten kennen die Spieler auch nur so gut wie die Scouts.</div>
        </Card>;
      })()}
      {prospects.length > 0 && s.teams[s.userTeamId].leagueId === 'NBA' && <div class="small muted"><Icon e="🏀" /> Probetrainings: {workoutUsed(s)}/{workoutSlots(s)} genutzt. {workoutOpen(s) || 'Danach kennst du Potenzial, Charakter und Gesundheit eines Prospects genau.'}</div>}
      {prospects.length > 0 && <div class="card pad0"><Table rows={prospects} cols={cols([...(prospects.some(p => p.combine) ? cmb : []), ...(s.teams[s.userTeamId].leagueId === 'NBA' ? [scoutBtn, wkBtn] : [scoutBtn])])} initial={['pot', -1]} limit={30} /></div>}
      {s.picks.length > 0 && <AllPicksCard />}
    </>}
  </div>;
}

function MissionCard() {
  const s = useGame();
  const [target, setTarget] = useState(s.teams[s.userTeamId].leagueId === 'NBA' ? 'draft' : 'BBL');
  const m = s.scouting.mission;
  const name = (id: string) => missionTargets(s).find(x => x[0] === id)?.[1] ?? id;
  return <Card title="Scouting-Reise">
    {m ? <div class="row wrap" style={{ gap: 10 }}><span>Der Chefscout ist unterwegs: <b>{name(m.target)}</b></span><span class="pill">noch {Math.max(0, m.due - s.day)} Tage</span>
      <div style={{ flex: '1 1 160px', height: 6, background: 'var(--line)', borderRadius: 3, overflow: 'hidden' }}><div style={{ width: `${Math.round((s.day - m.start) / Math.max(1, m.due - m.start) * 100)}%`, height: '100%', background: 'var(--team)' }} /></div></div>
      : <div class="row wrap" style={{ gap: 8 }}>
        <span class="small muted" style={{ flex: '1 1 260px' }}>Der Chefscout schaut sich eine ganze Liga an ({s.phase === 'offseason' ? 'sofort' : `${missionDays(s)} Tage`}): danach kennst du alle Spieler dort grob (Genauigkeit {Math.round(missionAccuracy(s))} %) und bekommst Geheimtipps.</span>
        <select value={target} onChange={e => setTarget((e.target as HTMLSelectElement).value)}>{missionTargets(s).map(([id, n]) => <option value={id}>{n}</option>)}</select>
        <button class="btn team" onClick={() => { toast(startMission(s, target)); commit(); }}>Losschicken</button>
      </div>}
  </Card>;
}

/** Übersicht aller Draft-Picks je Team nach Jahrgang (markiert getradete Picks mit „von XXX“). */
function AllPicksCard() {
  const s = useGame();
  const years = [...new Set(s.picks.map(p => p.season))].sort((a, b) => a - b);
  const [yr, setYr] = useState(years[0] ?? s.season);
  const activeYr = years.includes(yr) ? yr : (years[0] ?? s.season);
  const teams = Object.values(s.teams).filter(t => t.leagueId === 'NBA').sort((a, b) => teamName(a).localeCompare(teamName(b)));
  return <Card title={`Draft-Picks aller Teams · ${activeYr}`} right={<Seg value={activeYr} onChange={setYr} options={years.map(y => [y, String(y)] as [number, string])} />}>
    <div class="cols2">{teams.map(t => {
      const mine = s.picks.filter(p => p.season === activeYr && p.owner === t.id).sort((a, b) => a.round - b.round || (a.originalTeam === t.id ? -1 : 1) - (b.originalTeam === t.id ? -1 : 1));
      return <div class="list-item small" style={{ flexWrap: 'wrap', gap: 6, background: t.id === s.userTeamId ? 'color-mix(in srgb, var(--team) 22%, transparent)' : undefined, borderRadius: 6 }}>
        <span style={{ minWidth: 52 }}><TeamLink t={t} short /></span>
        {mine.length === 0 ? <span class="dim">–</span> : mine.map(p => {
          const traded = p.originalTeam !== t.id;
          return <span class={`pill ${traded ? 'good' : ''}`}>R{p.round}{traded ? ` (von ${s.teams[p.originalTeam]?.abbr}${p.prot ? `, T${p.prot}` : ''})` : p.prot ? ` (T${p.prot})` : ''}</span>;
        })}
      </div>;
    })}</div>
  </Card>;
}
