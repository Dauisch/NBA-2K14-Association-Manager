import { ov, potShown } from '../components';
import { teamName } from '../../world/state';
import { dec } from '../../world/format';
import { vacancies, gmReputation, repLabel, applyChance, applyForJob } from '../../world/gmrep';
import { boardIds, onBoard, toggleBoard, moveBoard } from '../../world/bigboard';
import { rfaCandidates, qoAmount, qoTendered, toggleQo, myRfas, matchSheet, declineSheet } from '../../world/rfa';
import { fmtMoney } from '../../world/state';
import { draftOffers, acceptDraftOffer } from '../../world/drafttrade';
import { canStash } from '../../world/loan';
import { summerOpen, playSummerLeague } from '../../world/summer';
import { twoWayBlock, signTwoWay } from '../../world/twoway';
import { inviteWorkout, workoutOf, workoutSlots, workoutUsed } from '../../world/workout';
import { tournamentFor, NAT_NAME } from '../../world/national';
import { acceptJob, declineJobs } from '../../world/career';
import { teamStrength } from '../../world/create';
import { useEffect, useState } from 'preact/hooks';
import { useGame, commit, go } from '../store';
import { Card, RB, TeamLink, Flag, TeamBadge, toast } from '../components';
import { draftOrder, draftProspects, runDraft, processExpiring, startNewSeason } from '../../world/manage';
import { potRange } from '../../world/scouting';
import { teamPlayers } from '../../world/state';
import { archetype } from '../../engine/ratings';
import type { GameState } from '../../world/state';
import { seasonAvg } from './roster';
import { avgGrade, standings } from '../../world/season';
import { resolveEvent } from '../../world/events';
import { FOCUS } from '../../world/manage';
import { Icon } from '../icons';


/** Jobangebote bzw. Entlassung (Offseason und während der Saison) */
export function JobOffersCard({ s }: { s: GameState }) {
  if (!s.jobOffers?.length) return null;
  return <>
    <Card title={s.fired ? 'Du bist entlassen – wähle einen neuen Klub' : 'Jobangebote'}>
      <div class="grid" style={{ gap: 8 }}>{s.jobOffers.map(o => { const t = s.teams[o.teamId]; return <div class="choice" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <TeamBadge t={t} /><div style={{ flex: 1, minWidth: 0 }}><b>{teamName(t)}</b> <span class="small muted">{s.leagues[t.leagueId].name} · Stärke {Math.round(teamStrength(s, t.id))}</span><div class="small muted">{o.reason}</div>{t.leagueId !== s.teams[s.userTeamId].leagueId && <div class="small" style={{ marginTop: 2 }}><span class="pill small">Ligawechsel: {s.leagues[t.leagueId].name}{s.leagues[t.leagueId].ruleset !== s.leagues[s.teams[s.userTeamId].leagueId].ruleset ? ` · ${s.leagues[t.leagueId].ruleset}-Regeln` : ''}{s.leagues[t.leagueId].currency !== s.leagues[s.teams[s.userTeamId].leagueId].currency ? ` · Währung ${s.leagues[t.leagueId].currency}` : ''}</span></div>}</div>
        <a class="btn sm" href={`#/team/${t.id}`}>Ansehen</a>
        <button class="btn sm team" onClick={() => { acceptJob(s, t.id); commit(true); toast(`Willkommen bei ${t.name}!`); }}>Annehmen</button>
      </div>; })}</div>
      {!s.fired && <button class="btn ghost sm" style={{ marginTop: 8 }} onClick={() => { declineJobs(s); commit(); }}>Ich bleibe bei {s.teams[s.userTeamId].name}</button>}
    </Card>
  </>;
}

/** Saison-Rückblick (oben in der Offseason und in der Historie) */
export function RecapCard({ s, season }: { s: GameState; season?: number }) {
  const r = (s.recaps ?? []).find(x => x.season === (season ?? s.season));
  if (!r) return null;
  const t = s.teams[r.teamId];
  return <Card title={`Saison-Rückblick ${r.season - 1}/${String(r.season).slice(2)}`}>
    <div class="row wrap" style={{ gap: 12, alignItems: 'center' }}>
      {t && <TeamBadge t={t} size={44} />}<div><div style={{ fontSize: 26, fontWeight: 900 }} class="num">{r.wins}–{r.losses}</div><div class="small muted">{r.result} · {s.leagues[r.league as keyof typeof s.leagues]?.name}</div></div>
      <div class="spacer" />
      <div class="small"><div><Icon e="🏠" /> Heim {r.homeRec} · <Icon e="✈️" /> Auswärts {r.awayRec}</div><div><Icon e="🔥" /> Längste Siegesserie: {r.streak}</div>{r.attendance && <div><Icon e="👥" /> Ø {r.attendance.toLocaleString('de-DE')} Zuschauer</div>}<div><Icon e="🏛️" /> Vorstandsvertrauen {r.confidence} %</div></div>
    </div>
    <div class="grid g3" style={{ gap: 8, marginTop: 10 }}>{r.leaders.map(l => <a class="tile" href={`#/player/${l.pid}`}><span class="muted small">Top {l.cat}</span><b>{l.name}</b><span class="num">{dec(l.v, 1)} pro Spiel</span></a>)}</div>
    <div class="small" style={{ marginTop: 8 }}>
      {r.bestWin && <div><Icon e="✅" /> Höchster Sieg: {r.bestWin.score} gegen {r.bestWin.opp} (+{r.bestWin.diff})</div>}
      {r.worstLoss && <div><Icon e="❌" /> Höchste Niederlage: {r.worstLoss.score} gegen {r.worstLoss.opp} (−{r.worstLoss.diff})</div>}
      {r.awards.length > 0 && <div style={{ marginTop: 4 }}><Icon e="🏅" /> {r.awards.join(' · ')}</div>}
    </div>
  </Card>;
}

/** Offene GM-Stellen: aktiv bewerben, auch in anderen Ligen. */
export function VacancyCard({ s }: { s: GameState }) {
  const vs = vacancies(s);
  if (!vs.length) return null;
  const rep = gmReputation(s);
  return <Card title="Offene GM-Stellen">
    <div class="small muted" style={{ marginBottom: 8 }}>Dein Ruf als GM: <b>{rep}</b> ({repLabel(rep)}). Jede Bewerbung ist einmalig. Erfährt dein Vorstand davon, sinkt sein Vertrauen.</div>
    <div class="grid" style={{ gap: 6 }}>{vs.map(v => { const t = s.teams[v.teamId]; const c = applyChance(s, v); return <div class="list-item small">
      <TeamBadge t={t} /><div style={{ flex: 1, minWidth: 0 }}><b>{teamName(t)}</b> <span class="muted">{s.leagues[t.leagueId].name}</span><div class="dim">Anspruch {v.need} · Chance {Math.round(c * 100)} %</div></div>
      <a class="btn sm ghost" href={`#/team/${t.id}`}>Ansehen</a>
      {v.applied ? <span class={`pill ${v.applied === 'ok' ? 'good' : ''}`}>{v.applied === 'ok' ? 'Angebot ✓' : 'Absage'}</span>
        : <button class="btn sm" onClick={() => { const r = applyForJob(s, t.id); commit(); toast(r.text); }}>Bewerben</button>}
    </div>; })}</div>
  </Card>;
}

/** Sommertraining: bis zu 3 Spieler bekommen einen Schwerpunkt für den Sommer. */
function SummerTraining({ s }: { s: GameState }) {
  const ps = teamPlayers(s, s.userTeamId).sort((a, b) => ov(b) - ov(a)).slice(0, 10);
  const used = ps.filter(p => p.summerFocus).length;
  return <div style={{ marginTop: 14 }}>
    <b>Sommertraining</b> <span class="small muted">· bis zu 3 Spieler, gilt zum Saisonstart ({used}/3 gewählt). Junge, fleißige Spieler profitieren am meisten.</span>
    <div class="grid g2" style={{ marginTop: 8, gap: 6 }}>{ps.map(p => <div class="list-item small">
      <RB v={ov(p)} size="sm" /><span class="pos">{p.pos}</span><a href={`#/player/${p.id}`}>{p.lastName}</a><span class="dim">{s.season - p.born} J.</span><div class="spacer" />
      <select value={p.summerFocus ?? ''} disabled={!p.summerFocus && used >= 3} onChange={e => { const v = (e.target as HTMLSelectElement).value; p.summerFocus = v || undefined; commit(); }}>
        <option value="">kein Schwerpunkt</option>
        {['shooting', 'finishing', 'playmaking', 'defense', 'rebounding', 'physical'].map(k => <option value={k}>{FOCUS[k].name}</option>)}
      </select>
    </div>)}</div>
  </div>;
}

/** Saisonrückblick: Ergebnis, Vorstand, Entwicklung, Auszeichnungen. */
function Review({ s }: { s: GameState }) {
  const h = s.history.filter(x => x.season === s.season).pop();
  const user = s.teams[s.userTeamId];
  const ps = teamPlayers(s, user.id).filter(p => !p.youth);
  const dev = teamPlayers(s, user.id).map(p => { const st = p.history.find(x => x.season === s.season); return { p, d: st ? p.ovr - st.ovr : 0 }; }).sort((a, b) => b.d - a.d);
  const aw = (s.awards ?? []).filter(a => a.season === s.season && a.teamId === user.id);
  const avg = ps.map(p => ({ p, a: seasonAvg(s, p, user.id) })).filter(x => x.a.gp > 0);
  const best = (k: 'pts' | 'reb' | 'ast') => [...avg].sort((x, y) => y.a[k] - x.a[k])[0];
  const conf = s.board.confidence;
  const verdict = conf >= 70 ? ['good', 'Der Vorstand ist begeistert.'] : conf >= 45 ? ['', 'Der Vorstand ist zufrieden.'] : conf >= 25 ? ['warn', 'Der Vorstand ist unzufrieden – nächste Saison muss es besser laufen.'] : ['bad', 'Dein Job steht auf der Kippe.'];
  return <Card title={`Saisonrückblick ${s.season - 1}/${String(s.season).slice(2)}`}>
    <div class="grid g3">
      <div>
        <div class="num" style={{ fontSize: 34, fontWeight: 800 }}>{h ? `${h.wins}–${h.losses}` : '–'}</div>
        <div style={{ fontWeight: 700 }}>{h?.result === 'Meister' ? 'Meister!' : h?.result}</div>
        {user.domestic && (() => { const dl = s.leagues[user.domestic]; const st = standings(s, user.domestic); const i = st.findIndex(r => r.team.id === user.id); const r = st[i]; const champ = dl.champions.find(c => c.season === s.season)?.team === user.id; const cup = s.natCups?.[user.domestic]; return r && <div class="small" style={{ marginTop: 6 }}>{dl.name}: Platz {i + 1} ({r.w}–{r.l}){champ ? <b class="good"> · <Icon e="🏆" /> Meister</b> : ''}{cup?.season === s.season && cup.winner === user.id ? <b class="good"> · <Icon e="🏆" /> Pokalsieger</b> : ''}</div>; })()}
        <div class="small muted" style={{ marginTop: 6 }}>Ziel: {s.board.expectation}</div>
        <div class={`small ${verdict[0]}`} style={{ marginTop: 2 }}>{verdict[1]} ({conf}%)</div>
      </div>
      <div>
        <div class="small muted" style={{ marginBottom: 4 }}>Entwicklung (OVR seit Saisonstart)</div>
        {dev.slice(0, 3).filter(x => x.d > 0).map(x => <div class="list-item small"><span class="pos">{x.p.pos}</span><a href={`#/player/${x.p.id}`}>{x.p.lastName}</a><div class="spacer" /><b class="good">+{x.d}</b></div>)}
        {dev.slice(-2).filter(x => x.d < 0).map(x => <div class="list-item small"><span class="pos">{x.p.pos}</span><a href={`#/player/${x.p.id}`}>{x.p.lastName}</a><div class="spacer" /><b class="bad">{x.d}</b></div>)}
      </div>
      <div>
        <div class="small muted" style={{ marginBottom: 4 }}>Teambeste</div>
        {(['pts', 'reb', 'ast'] as const).map(k => { const b = best(k); return b ? <div class="list-item small"><span style={{ width: 34 }} class="muted">{k === 'pts' ? 'Pkt' : k === 'reb' ? 'Reb' : 'Ast'}</span><a href={`#/player/${b.p.id}`}>{b.p.lastName}</a><div class="spacer" /><b class="num">{dec(b.a[k], 1)}</b></div> : null; })}
        {(() => { const g = avg.filter(x => x.a.gp >= 10).map(x => ({ p: x.p, n: avgGrade(x.p, s.season) })).filter(x => x.n !== null).sort((x, y) => y.n! - x.n!)[0]; return g ? <div class="list-item small"><span style={{ width: 34 }} class="muted" title="Beste Durchschnittsnote">Note</span><a href={`#/player/${g.p.id}`}>{g.p.lastName}</a><div class="spacer" /><b class="num">{dec(g.n!, 1)}</b></div> : null; })()}
        {aw.map(a => <div class="small" style={{ marginTop: 4 }}><Icon e="🏅" /> {a.award}: <b>{a.name}</b></div>)}
      </div>
    </div>
    {(() => { const r = s.recaps?.find(x => x.season === s.season); return r && <div class="row wrap small muted" style={{ gap: 14, marginTop: 10, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
      <span><Icon e="🏠" /> Heim {r.homeRec}</span><span><Icon e="✈️" /> Auswärts {r.awayRec}</span><span><Icon e="🔥" /> Serie {r.streak} Siege</span>
      {r.bestWin && <span><Icon e="✅" /> {r.bestWin.score} gegen {r.bestWin.opp}</span>}{r.worstLoss && <span><Icon e="❌" /> {r.worstLoss.score} gegen {r.worstLoss.opp}</span>}
      {r.attendance && <span><Icon e="👥" /> Ø {r.attendance.toLocaleString('de-DE')}</span>}<span class="dim">Alle Rückblicke: Historie</span>
    </div>; })()}
  </Card>;
}

export function OffseasonPage() {
  const s = useGame();
  const [choice, setChoice] = useState<Record<number, string>>({});
  if (s.phase !== 'offseason') return <Card title="Offseason"><div class="muted">Die Offseason beginnt nach dem Ende aller Ligen. <a href="#/">Zurück</a></div></Card>;
  const step = s.offseasonStep ?? 'draft';
  const steps: [string, string][] = [['draft', '1. Draft'], ['resign', '2. Verträge'], ['freeagency', '3. Free Agency'], ['camp', '4. Neue Saison']];
  const user = s.userTeamId;
  const order = step === 'draft' ? draftOrder(s) : [];
  const myPicks = order.filter(o => o.owner === user);
  const pros = draftProspects(s).sort((a, b) => potRange(s, b)[1] - potRange(s, a)[1]);
  const expiring = teamPlayers(s, user).filter(p => p.contract && p.contract.expires <= s.season);
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Offseason {s.season}</h1></div>
    <Review s={s} />
    <JobOffersCard s={s} />
    <VacancyCard s={s} />
    <div class="row wrap">{steps.map(([k, l]) => <span class={`pill ${k === step ? 'good' : ''}`} style={{ padding: '6px 12px' }}>{l}</span>)}</div>

    {step === 'draft' && s.lottery?.season === s.season && s.teams[user].leagueId === 'NBA' && <LotteryCard />}
    {step === 'draft' && <Card title="NBA-Draft">
      {myPicks.length === 0 ? <div class="muted">Dein Team hat in diesem Draft keinen Pick{s.teams[user].leagueId !== 'NBA' ? ' (nur NBA-Teams draften)' : ''}.</div> : <>
        <div class="small muted" style={{ marginBottom: 8 }}>Deine Picks: {myPicks.map(o => `#${o.pick}`).join(', ')}. Wähle Wunschspieler. Ist er schon weg oder wählst du niemanden, zieht dein Team den höchsten verfügbaren Spieler deines Big Boards (★), sonst den, den dein Scout am höchsten einschätzt.</div>
        {myPicks.map(o => <div class="row" style={{ marginBottom: 6 }}><b style={{ width: 70 }}>Pick #{o.pick}</b>
          <select value={choice[o.pick] ?? ''} onChange={e => setChoice({ ...choice, [o.pick]: (e.target as HTMLSelectElement).value })}>
            <option value="">Automatisch (Big Board, sonst Scout-Empfehlung)</option>
            {pros.map(p => <option value={p.id}>{p.firstName} {p.lastName} · {p.pos} · {s.season - p.born} J. · OVR {ov(p)} · POT {potShown(s, p).join('–')}</option>)}
          </select></div>)}
      </>}
      {draftOffers(s).length > 0 && <div style={{ marginTop: 10 }}>
        <div class="small muted" style={{ marginBottom: 6 }}><Icon e="📞" /> Anrufe am Draft-Tag</div>
        {draftOffers(s).map(o => <div class="list-item small"><Icon n={o.kind === 'down' ? 'down' : 'up'} /><TeamLink t={s.teams[o.partner]} /><span style={{ flex: 1 }}>{o.text}</span>
          <button class="btn sm" onClick={() => { toast(acceptDraftOffer(s, o.id)); setChoice({}); commit(); }}>Annehmen</button></div>)}
      </div>}
      {boardIds(s).length > 0 && <div style={{ marginTop: 10 }}>
        <div class="small muted" style={{ marginBottom: 6 }}><Icon e="📋" /> Dein Big Board</div>
        {boardIds(s).map((id, i) => { const p = s.players[id]; return <div class="list-item small"><b class="num" style={{ width: 24 }}>{i + 1}.</b><a href={`#/player/${p.id}`}>{p.firstName} {p.lastName}</a><span class="pos">{p.pos}</span><span class="dim">POT {potShown(s, p).join('–')}</span><div class="spacer" />
          <button class="btn sm ghost" disabled={i === 0} onClick={() => { moveBoard(s, id, -1); commit(); }}>↑</button><button class="btn sm ghost" disabled={i === boardIds(s).length - 1} onClick={() => { moveBoard(s, id, 1); commit(); }}>↓</button><button class="btn sm ghost" onClick={() => { toggleBoard(s, id); commit(); }}>✕</button></div>; })}
      </div>}
      <details open={s.teams[user].leagueId === 'NBA'} style={{ marginTop: 10 }}><summary class="small" style={{ cursor: 'pointer' }}>Prospects ansehen ({pros.length})</summary>
      <div class="tbl-wrap" style={{ maxHeight: 360, overflow: 'auto', marginTop: 10 }}><table class="tbl">
        <thead><tr><th title="Big Board">★</th><th>Prospect</th><th>Pos</th><th class="r">Alter</th><th class="c">OVR</th><th class="c">POT</th><th>Typ</th>{s.teams[user].leagueId === 'NBA' && <th>Probetraining {workoutUsed(s)}/{workoutSlots(s)}</th>}</tr></thead>
        <tbody>{pros.slice(0, 40).map(p => <tr><td><button class="btn sm ghost" title="Auf dein Big Board" onClick={() => { toggleBoard(s, p.id); commit(); }}>{onBoard(s, p.id) ? '★' : '☆'}</button></td><td><a href={`#/player/${p.id}`}><Flag nat={p.nat} /> {p.firstName} {p.lastName}</a></td><td><span class="pos">{p.pos}</span></td><td class="r">{s.season - p.born}</td><td class="c"><RB v={ov(p)} size="sm" /></td><td class="c num">{potShown(s, p).join('–')}</td><td class="small muted">{archetype(p)}</td>{s.teams[user].leagueId === 'NBA' && <td>{workoutOf(s, p.id) ? <span class="pill good small" title={workoutOf(s, p.id)!.character}>✓</span> : <button class="btn sm" disabled={workoutUsed(s) >= workoutSlots(s)} onClick={() => { toast(inviteWorkout(s, p).text); commit(); }}>Einladen</button>}</td>}</tr>)}</tbody>
      </table></div></details>
      <button class="btn primary" style={{ marginTop: 12 }} disabled={!!s.fired} onClick={() => { runDraft(s, choice); commit(true); }}>Draft durchführen <Icon e="▶" /></button>
    </Card>}

    {step === 'resign' && <Card title="Auslaufende Verträge">
      {expiring.length === 0 ? <div class="muted">Keine auslaufenden Verträge.</div> : expiring.map(p => <div class="list-item">
        <RB v={ov(p)} size="sm" /><span class="pos">{p.pos}</span><a href={`#/player/${p.id}`}>{p.firstName} {p.lastName}</a><span class="small dim">{s.season - p.born} J.</span><div class="spacer" />{p.contract?.rookie && s.teams[user].leagueId === 'NBA' && <label class="small" style={{ display: 'flex', gap: 4, alignItems: 'center', marginRight: 8, cursor: 'pointer' }} title="Qualifying Offer: Er wird Restricted Free Agent, du darfst jedes Angebot matchen."><input type="checkbox" checked={qoTendered(s, p)} onChange={() => { toggleQo(s, p); commit(); }} /> Qualifying Offer ({fmtMoney(qoAmount(s, p), '$')})</label>}<a class="btn sm" href="#/contracts">Verlängern</a>
      </div>)}
      {rfaCandidates(s).length > 0 && <div class="small dim" style={{ marginTop: 6 }}><Icon e="🔒" /> Rookie-Verträge: Mit Qualifying Offer wird der Spieler Restricted Free Agent. Andere Klubs dürfen ihm ein Offer Sheet geben, das du matchen kannst. Unterschreibt er nirgends, spielt er ein Jahr zum Qualifying Offer bei dir.</div>}
      {(() => { const open = s.inbox.filter(m => m.event && !m.event.done && (m.event.kind === 'teamOption' || m.event.kind === 'bigLeap')); return open.length > 0 && <div style={{ marginTop: 12 }}>
        <div class="small muted" style={{ marginBottom: 6 }}>Offene Entscheidungen</div>
        {open.map(m => <div class="card" style={{ marginBottom: 8 }}><b>{m.subject}</b><div class="small muted" style={{ margin: '4px 0 8px' }}>{m.body}</div>
          <div class="row wrap" style={{ gap: 8 }}>{m.event!.choices.map((c, i) => <button class="btn sm" title={c.hint} onClick={() => { const r = resolveEvent(s, m, i); m.read = true; commit(); toast(r); }}>{c.label}</button>)}</div></div>)}
      </div>; })()}
      {(() => { const st = s.teams[s.userTeamId].leagueId === 'NBA' ? teamPlayers(s, s.userTeamId).filter(p => !canStash(s, p)) : []; return st.length > 0 && <div class="card small" style={{ marginTop: 10 }}><Icon e="🌍" /> Draft-and-Stash möglich: {st.map((p, i) => <>{i ? ', ' : ''}<a href={`#/player/${p.id}`}>{p.firstName[0]}. {p.lastName}</a></>)}. Im Spielerprofil kannst du ihn ein Jahr in Europa parken: Er bekommt Spielzeit und belastet nicht den Cap.</div>; })()}
      <div class="small dim" style={{ margin: '8px 0' }}>Nicht verlängerte Spieler werden Free Agents. Offene Teamoptionen werden sonst gezogen.</div>
      <button class="btn primary" disabled={!!s.fired} onClick={() => { processExpiring(s); commit(true); }}>Weiter zur Free Agency <Icon e="▶" /></button>
    </Card>}

    {step === 'freeagency' && <Card title="Free Agency">
      <div>Jetzt kannst du vereinslose Spieler verpflichten und Trades machen. Die KI-Teams schlagen zu, sobald du die neue Saison startest.</div>
      <div class="row wrap" style={{ marginTop: 10 }}>
        <a class="btn team" href="#/market/fa">Free Agents ansehen</a><a class="btn" href="#/market/trade">Tausch / Ablöse</a><a class="btn" href="#/roster">Kader</a>
        <div class="spacer" />
        <button class="btn primary" disabled={!!s.fired} onClick={() => { startNewSeason(s); commit(true); go('/'); }}>Neue Saison starten <Icon e="▶" /></button>
      </div>
      <RfaBox s={s} />
      <SummerTraining s={s} />
      {s.natCoach && tournamentFor(s.season) && <div class="card small" style={{ marginTop: 10 }}><Icon e="🌍" /> Diesen Sommer: <b>{tournamentFor(s.season)!.name}</b>. <a href="#/history/national">Kader für {NAT_NAME[s.natCoach.nat]} nominieren →</a></div>}
    </Card>}

    {step !== 'draft' && s.teams[s.userTeamId].leagueId === 'NBA' && <SummerCard s={s} />}

    {step !== 'draft' && s.draftLog?.season === s.season && <DraftNight />}
    <Card title="Meister dieser Saison">
      {Object.values(s.leagues).map(l => { const c = l.champions.find(x => x.season === s.season); return c ? <div class="list-item"><b style={{ width: 190, flexShrink: 0 }}>{l.name}</b><TeamLink t={s.teams[c.team]} /> <Icon e="🏆" /></div> : null; })}
    </Card>
  </div>;
}

function SummerCard({ s }: { s: GameState }) {
  const sl = s.summer?.season === s.season ? s.summer : null;
  const why = summerOpen(s);
  const nm = (id: string) => s.players[id] ? `${s.players[id].firstName[0]}. ${s.players[id].lastName}` : '?';
  return <Card title="Summer League">
    {!sl && <><div class="small muted" style={{ marginBottom: 8 }}>Rookies, junge Spieler und Two-Way-Spieler spielen 5 Spiele in Las Vegas, aufgefüllt mit eingeladenen Free Agents bis 23. Danach kennen die Scouts ihr Potenzial genauer, gute Auftritte heben die Moral.</div>
      <button class="btn team" disabled={!!why} title={why} onClick={() => { const r = playSummerLeague(s); if (r) toast(r); commit(); }}>Summer League spielen <Icon e="▶" /></button></>}
    {sl && <>
      <div class="row wrap" style={{ gap: 6, marginBottom: 8 }}>{sl.games.map(g => <span class={`pill small ${g.score[0] > g.score[1] ? 'good' : 'bad'}`}>{g.score[0] > g.score[1] ? 'S' : 'N'} {g.score[0]}:{g.score[1]} {s.teams[g.opp]?.abbr}</span>)}</div>
      <div class="tbl-wrap"><table class="tbl small"><thead><tr><th>Spieler</th><th class="r">Sp</th><th class="r">Min</th><th class="r">Pkt</th><th class="r">Reb</th><th class="r">Ast</th><th class="r" title="Game Score pro Spiel">GmSc</th><th></th></tr></thead><tbody>
        {sl.rows.map(r => <tr><td><a href={`#/player/${r.id}`}>{nm(r.id)}</a>{r.id === sl.mvp ? ' ⭐' : ''}{r.invite ? <span class="small muted"> · eingeladen</span> : ''}</td><td class="r num">{r.gp}</td><td class="r num">{dec((r.min / r.gp), 1)}</td><td class="r num">{dec((r.pts / r.gp), 1)}</td><td class="r num">{dec((r.reb / r.gp), 1)}</td><td class="r num">{dec((r.ast / r.gp), 1)}</td><td class="r num">{dec((r.gs / r.gp), 1)}</td>
          <td>{r.invite && s.players[r.id] && !s.players[r.id].teamId && !twoWayBlock(s, s.players[r.id]) ? <button class="btn sm" onClick={() => { const m = signTwoWay(s, s.players[r.id]); toast(m ?? 'Two-Way-Vertrag unterschrieben'); commit(); }}>Two-Way</button> : null}</td></tr>)}
      </tbody></table></div>
    </>}
  </Card>;
}

function RfaBox({ s }: { s: GameState }) {
  const list = myRfas(s);
  if (!list.length) return null;
  return <div class="card" style={{ marginTop: 12 }}>
    <b><Icon e="🔒" /> Restricted Free Agents</b>
    {list.map(p => { const sh = p.rfa!.sheet; return <div class="list-item">
      <RB v={ov(p)} size="sm" /><span class="pos">{p.pos}</span><a href={`#/player/${p.id}`}>{p.firstName} {p.lastName}</a><span class="small dim">{s.season - p.born} J.</span>
      <div class="spacer" />
      {sh ? <><span class="small">Offer Sheet <b>{s.teams[sh.teamId].name}</b>: {fmtMoney(sh.salary, '$')} × {sh.years} J.</span>
        <button class="btn sm team" onClick={() => { toast(matchSheet(s, p)); commit(); }}>Matchen</button>
        <button class="btn sm" onClick={() => { toast(declineSheet(s, p)); commit(); }}>Ziehen lassen</button></>
        : <span class="small muted">Kein Offer Sheet. Unterschreibt er nicht, nimmt er zum Saisonstart das QO an ({fmtMoney(p.rfa!.qo, '$')}, 1 J.).</span>}
    </div>; })}
  </div>;
}

/** Draft-Lotterie als kleine Show: Plätze 14 bis 1 werden nacheinander aufgedeckt (einmal pro Saison). */
function LotteryCard() {
  const s = useGame(); const lot = s.lottery!; const user = s.userTeamId;
  const N = Math.min(14, lot.order.length);
  const [shown, setShown] = useState(() => lot.seen ? N : 0);
  const [run, setRun] = useState(false);
  useEffect(() => {
    if (!run || shown >= N) { if (shown >= N && !lot.seen) { lot.seen = true; commit(); } return; }
    const tm = setTimeout(() => setShown(x => x + 1), shown >= N - 3 ? 1500 : 650);
    return () => clearTimeout(tm);
  }, [run, shown]);
  const inLot = lot.order.slice(0, N).includes(user);
  const row = (id: string, i: number) => { const before = lot.pre.indexOf(id); const d = before - i; return <div class="list-item small" style={{ background: id === user ? 'color-mix(in srgb, var(--team) 22%, transparent)' : undefined, borderRadius: 6 }}>
    <b class="num" style={{ width: 26 }}>#{i + 1}</b><TeamLink t={s.teams[id]} /><div class="spacer" />{d > 0 ? <b class="good">▲{d}</b> : d < 0 ? <span class="bad">▼{-d}</span> : <span class="dim">–</span>}
  </div>; };
  const visible = (i: number) => i >= N || i >= N - shown;
  return <Card title="Draft-Lotterie" right={shown < N ? <span class="row" style={{ gap: 6 }}>{!run && <button class="btn sm primary" onClick={() => setRun(true)}><Icon e="▶" /> Ziehung starten</button>}<button class="btn sm ghost" onClick={() => { setShown(N); setRun(true); }}>Alle aufdecken</button></span> : undefined}>
    {shown < N && <div class="small muted" style={{ marginBottom: 8 }}>{inLot ? 'Dein Team ist in der Lotterie. ' : ''}Die Plätze werden von {N} bis 1 aufgedeckt.</div>}
    <div class="grid g2" style={{ gap: 4 }}>{lot.order.map((id, i) => visible(i) ? row(id, i) : <div class="list-item small" style={{ opacity: 0.6 }}><b class="num" style={{ width: 26 }}>#{i + 1}</b><span class="muted">{i === N - shown - 1 && run ? 'wird gezogen…' : '?'}</span></div>)}</div>
  </Card>;
}

/** Draft-Abend: die erste Runde Pick für Pick (einmal als Show, danach als Liste), zweite Runde eingeklappt. */
function DraftNight() {
  const s = useGame(); const dl = s.draftLog!; const user = s.userTeamId;
  const r1 = dl.picks.filter(x => x.round === 1), r2 = dl.picks.filter(x => x.round !== 1);
  const [shown, setShown] = useState(() => dl.seen ? r1.length : 0);
  const [all2, setAll2] = useState(false);
  useEffect(() => {
    if (shown >= r1.length) { if (!dl.seen) { dl.seen = true; commit(); } return; }
    const mine = r1[shown]?.team === user;
    const tm = setTimeout(() => setShown(x => x + 1), mine ? 1600 : 420);
    return () => clearTimeout(tm);
  }, [shown]);
  const row = (x: typeof dl.picks[number]) => <div class="list-item small" style={{ background: x.team === user ? 'color-mix(in srgb, var(--team) 22%, transparent)' : undefined, borderRadius: 6 }}>
    <b class="num" style={{ width: 30 }}>#{x.pick}</b><TeamLink t={s.teams[x.team]} short />
    {x.from && x.from !== x.team && <span class="dim">(von {s.teams[x.from]?.abbr})</span>}
    {s.players[x.pid] ? <a href={`#/player/${x.pid}`} class="ell">{x.name}</a> : <span class="ell">{x.name}</span>}<span class="pos">{x.pos}</span>
    <div class="spacer" /><span class="muted num">{x.age} J. · OVR {s.players[x.pid] ? ov(s.players[x.pid]) : x.ovr}</span></div>;
  return <Card title={`Draft ${dl.season}`} right={shown < r1.length ? <button class="btn sm ghost" onClick={() => setShown(r1.length)}>Alle zeigen</button> : undefined}>
    <div class="small muted" style={{ marginBottom: 6 }}>1. Runde{shown < r1.length ? ` · Pick ${shown + 1} ist dran…` : ''}</div>
    <div class="grid g2" style={{ gap: 4 }}>{r1.slice(0, shown).map(row)}</div>
    {shown >= r1.length && r2.length > 0 && <div style={{ marginTop: 10 }}>
      <button class="btn sm ghost" onClick={() => setAll2(!all2)}>{all2 ? '▾' : '▸'} 2. Runde ({r2.length} Picks{r2.some(x => x.team === user) ? ', mit deinem Pick' : ''})</button>
      {all2 && <div class="grid g2" style={{ gap: 4, marginTop: 6 }}>{r2.map(row)}</div>}
    </div>}
  </Card>;
}
