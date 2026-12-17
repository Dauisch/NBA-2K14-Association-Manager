import { ov, potShown } from '../components';
import { teamName } from '../../world/state';
import { dec } from '../../world/format';
import { maxSalary } from '../../world/maxdeal';
import { tenDayOpen, tenDayBlock, tenDayCount, signTenDay } from '../../world/tenday';
import { PROTECTIONS, protChance } from '../../world/protect';
import { formatPick } from '../../data/nba-picks';
import { faAsk } from '../../world/transfers';
import { PITCH, pitchDone, pitchHint, doPitch, type PitchKey } from '../../world/pitch';
import { rivalOffers } from '../../world/rivals';
import { twoWayBlock, signTwoWay, twoWaySalary, twoWayPlayers, TWO_WAY_GAMES, TWO_WAY_SLOTS } from '../../world/twoway';
import { rosterNeeds } from '../../world/needs';
import { toggleShortlist } from '../../world/shortlist';
import { useState, useEffect } from 'preact/hooks';
import { AgentBar, StarterPromise, OptionPick, BonusPick, NtcPick } from '../agentbar';
import { preferredYears } from '../../world/agent';
import { useGame, commit, go } from '../store';
import { Card, Seg, Table, RB, Flag, TeamLink, TeamBadge, Modal, toast, type Col } from '../components';
import { Face } from '../portraits';
import type { Player, Pos } from '../../engine/types';
import { archetype } from '../../engine/ratings';
import { fmtMoney, teamPlayers } from '../../world/state';
import { askingSalary, freeAgents, playerValue, payroll, luxuryTax, apron1, apron2, taxLine } from '../../world/manage';
import { potRange } from '../../world/scouting';
import { deadlineDay, tradesClosed } from '../../world/transfers';
import { fmtDate as fmtD } from '../../world/state';
import { signFreeAgent, evaluateTrade, executeTrade, evaluateMultiTrade, executeMultiTrade, transferFee, willingness, capSpace, acceptOffer, suggestTrade, type TradeProposal, type MultiTradeAsset } from '../../world/transfers';
import { Icon } from '../icons';

export function MarketPage({ tab, arg }: { tab?: string; arg?: string }) {
  const t = tab ?? 'fa';
  const s = useGame();
  const ul = s.teams[s.userTeamId].leagueId;
  const dl = deadlineDay(s, ul), closed = tradesClosed(s, ul);
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Trades</h1>
      {s.phase !== 'offseason' && <span class={`pill ${closed ? 'bad' : dl - s.day <= 7 ? 'warn' : ''}`}>{closed ? 'Trade-Deadline vorbei – nur Free Agents' : `Trade-Deadline: ${fmtD(s, dl, { day: 'numeric', month: 'short' })} (in ${dl - s.day} Tagen)`}</span>}
      <a class="btn small" href="#/deadline"><Icon e="⏰" /> Deals der Saison</a>
      <div class="spacer" />
      <Seg value={t} onChange={v => go(`/market/${v}`)} options={[['fa', 'Free Agents'], ['search', 'Spielersuche'], ['watch', `Beobachtet${s.shortlist?.length ? ` (${s.shortlist.length})` : ''}`], ['next', 'Kommende FA'], ['trade', 'Trade'], ['finder', 'Trade-Suche'], ['offers', 'Angebote']]} />
    </div>
    {(t === 'search' || (t === 'fa' && !arg)) && <NeedsCard />}
    {(t === 'search' || t === 'trade') && !arg && <RumorCard />}
    {t === 'fa' && <FreeAgents pre={arg} />}
    {t === 'search' && <Search key={arg} pre={arg} />}
    {t === 'watch' && <Search watch />}
    {t === 'trade' && <Trade pre={arg} />}
    {t === 'finder' && <TradeFinder />}
    {t === 'offers' && <Offers />}
    {t === 'next' && <NextClass />}
  </div>;
}

function SignModal({ p, onClose }: { p: Player; onClose: () => void }) {
  const s = useGame();
  const team = s.teams[s.userTeamId];
  const lg = s.leagues[team.leagueId];
  const ask = Math.round(faAsk(s, p) / 10000) * 10000;
  const rivals = rivalOffers(s, p);
  const [sal, setSal] = useState(ask);
  const [yrs, setYrs] = useState(preferredYears(s, p));
  const [promise, setPromise] = useState(false);
  const [opt, setOpt] = useState<'player' | 'team' | undefined>(undefined);
  const [counter, setCounter] = useState<{ salary: number; years: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [bpct, setBpct] = useState(0);
  const [ntc, setNtc] = useState(false);
  const step = team.leagueId === 'NBA' ? 250000 : 10000;
  return <Modal onClose={onClose}>
    <h2>{p.firstName} {p.lastName} verpflichten</h2>
    <AgentBar s={s} p={p} />
    <div class="muted small" style={{ marginBottom: 12 }}>{p.pos} · {s.season - p.born} J. · OVR {ov(p)} · Forderung ca. {fmtMoney(ask, lg.currency)}</div>
    {rivals.length > 0 && <div class="card small" style={{ marginBottom: 12 }}><Icon e="⚔️" /> Konkurrenz: {rivals.map((r, i) => <>{i ? ', ' : ''}<b>{s.teams[r.teamId].name}</b> bietet ca. {fmtMoney(r.amount, lg.currency)}</>)}
      <div class="muted" style={{ marginTop: 4 }}>{ask > Math.round(askingSalary(s, p, team.leagueId) * willingness(s, p, team.id) / 10000) * 10000 ? `Deshalb verlangt er von dir mehr als sonst${willingness(s, p, rivals[0].teamId) < willingness(s, p, team.id) ? ', zumal ihn der andere Klub mehr reizt' : ''}.` : 'Dein Angebot muss trotzdem seine Forderung erreichen.'}</div></div>}
    {ask >= lg.minSalary * 1.6 && <PitchBox p={p} onDone={() => setSal(Math.round(faAsk(s, p) / 10000) * 10000)} />}
    <div class="small muted">Gehalt pro Saison: <b style={{ color: 'var(--text)' }}>{fmtMoney(sal, lg.currency)}</b></div>
    <input type="range" min={lg.minSalary} max={team.leagueId === 'NBA' ? Math.min(Math.max(ask * 2, lg.minSalary * 3), maxSalary(s, p, false).amount) : Math.max(ask * 2, lg.minSalary * 3)} step={step} value={sal} onInput={e => setSal(+(e.target as HTMLInputElement).value)} />
    {team.leagueId === 'NBA' && <div class="small dim">{maxSalary(s, p, false).label}: {fmtMoney(maxSalary(s, p, false).amount, '$')}</div>}
    <div class="small muted" style={{ marginTop: 10 }}>Laufzeit</div>
    <Seg value={yrs} onChange={setYrs} options={[[1, '1 Jahr'], [2, '2 Jahre'], [3, '3 Jahre'], [4, '4 Jahre'], [5, '5 Jahre']]} />
    <div class="small" style={{ marginTop: 12 }}>Platz im Budget{team.leagueId === 'NBA' ? ' (Cap)' : ''}: <b>{fmtMoney(capSpace(s, team.id), lg.currency)}</b>
      {team.leagueId === 'NBA' && (() => { const before = luxuryTax(s, team.id), after = luxuryTax(s, team.id, payroll(s, team.id) + sal); return after > before ? <span class="bad"> · Luxussteuer +{fmtMoney(after - before, lg.currency)}</span> : null; })()}</div>
    <StarterPromise p={p} value={promise} onChange={setPromise} />
    <OptionPick value={opt} onChange={setOpt} years={yrs} />
    <BonusPick s={s} p={p} pct={bpct} onChange={setBpct} base={sal} cur={lg.currency} />
    <NtcPick s={s} p={p} value={ntc} onChange={setNtc} />
    {msg && <div class="card" style={{ marginTop: 12 }}>{msg}{counter && <div style={{ marginTop: 8 }}><button class="btn sm team" onClick={() => { setSal(counter.salary); setYrs(counter.years); const r = signFreeAgent(s, p, counter.salary, counter.years, promise, opt, Math.round(sal * bpct / 10000) * 10000, ntc); setMsg(r.reason); setCounter(r.counter ?? null); commit(); if (r.ok) { toast(r.reason); onClose(); } }}>Gegenangebot annehmen</button></div>}</div>}
    <div class="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
      <button class="btn" onClick={onClose}>Abbrechen</button>
      <button class="btn primary" onClick={() => { const r = signFreeAgent(s, p, sal, yrs, promise, opt, Math.round(sal * bpct / 10000) * 10000, ntc); setMsg(r.reason); setCounter(r.counter ?? null); commit(); if (r.ok) { commit(); toast(r.reason); onClose(); } }}>Angebot machen</button>
    </div>
  </Modal>;
}

function FreeAgents({ pre }: { pre?: string }) {
  const s = useGame();
  const [sign, setSign] = useState<Player | null>(pre ? s.players[pre] ?? null : null);
  const [pos, setPos] = useState<'all' | Pos>('all');
  const lgId = s.teams[s.userTeamId].leagueId;
  const cur = s.leagues[lgId].currency;
  const list = freeAgents(s).filter(p => pos === 'all' || p.pos === pos);
  const needs = rosterNeeds(s).filter(n => n.weight > 0.5);
  const fits = (p: Player) => needs.some(n => (n.arch && archetype(p) === n.arch) || (n.pos && !n.arch && p.pos === n.pos));
  const cols: Col<Player>[] = [
    { key: 'name', label: 'Name', get: p => p.lastName, render: p => <><a href={`#/player/${p.id}`} style={{ color: 'inherit', fontWeight: 650 }}><Flag nat={p.nat} /> {p.firstName} {p.lastName}</a>{p.waiver ? <span class="pill small warn" style={{ marginLeft: 6 }} title="Steht 2 Tage auf der Waiver-Liste: Andere Klubs können ihn samt Vertrag holen, danach ist er frei">Waivers</span> : null}{p.rfa && !p.teamId ? <span class="pill small" style={{ marginLeft: 6 }} title="Restricted Free Agent: Sein alter Klub darf Angebote matchen">RFA</span> : null}{p.buyout?.season === s.season ? <span class="pill small warn" style={{ marginLeft: 6 }} title="Vertrag nach der Deadline aufgelöst: will zu einem Titelkandidaten und ist günstig">Buyout</span> : null}</> },
    { key: 'pos', label: 'Pos', get: p => p.pos, render: p => <span class="pos">{p.pos}</span> },
    { key: 'age', label: 'Alter', get: p => s.season - p.born, align: 'r' },
    { key: 'ovr', label: 'OVR', get: p => ov(p), render: p => <RB v={ov(p)} size="sm" />, align: 'c' },
    { key: 'pot', label: 'POT', get: p => potShown(s, p)[1], render: p => { const r = potShown(s, p); return <span class="num muted">{r[0]}–{r[1]}</span>; }, align: 'c' },
    { key: 'type', label: 'Typ', get: p => archetype(p), render: p => <span class="small muted">{archetype(p)}</span> },
    { key: 'fit', label: 'Bedarf', get: p => (fits(p) ? 1 : 0), render: p => fits(p) ? <span class="pill small good" title="Passt zu einer Lücke, die dein Co-Trainer sieht">✓ passt</span> : null, align: 'c' },
    { key: 'ask', label: 'Forderung', get: p => faAsk(s, p), render: p => { const r = rivalOffers(s, p).length; return <span class="num">{r ? <span class="bidders" title={`${r} andere${r === 1 ? 'r' : ''} Klub${r === 1 ? '' : 's'} biete${r === 1 ? 't' : 'n'} mit`}>+{r} Bieter</span> : null}{fmtMoney(faAsk(s, p), cur)}</span>; }, align: 'r' },
    { key: 'act', label: '', get: () => 0, render: p => <div class="row" style={{ gap: 4, flexWrap: 'nowrap' }}><button class="btn sm" onClick={() => setSign(p)}>Verpflichten</button>
      {lgId === 'NBA' && tenDayOpen(s) && (() => { const why = tenDayBlock(s, p); return <button class="btn sm" disabled={!!why} title={why ?? `Zehn-Tages-Vertrag zum Minimum (${tenDayCount(s, p) + 1}. von 2). Zählt zum Kader.`} onClick={() => { const r = signTenDay(s, p); toast(r ?? `${p.lastName} unterschreibt für 10 Tage`); commit(); }}>10 Tage</button>; })()}
      {lgId === 'NBA' && (() => { const why = twoWayBlock(s, p); return <button class="btn sm" disabled={!!why} title={why ?? `Two-Way-Vertrag: ${fmtMoney(twoWaySalary(s), cur)}, zählt nicht zum Kader und Cap, max. ${TWO_WAY_GAMES} NBA-Spiele`} onClick={() => { const r = signTwoWay(s, p); toast(r ?? `${p.lastName} unterschreibt Two-Way`); commit(); }}>Two-Way</button>; })()}</div> },
  ];
  return <>
    <div class="row wrap"><Seg value={pos} onChange={setPos} options={[['all', 'Alle'], ['PG', 'PG'], ['SG', 'SG'], ['SF', 'SF'], ['PF', 'PF'], ['C', 'C']]} /><span class="small muted">{list.length} vereinslose Spieler · Kader: {teamPlayers(s, s.userTeamId).filter(p => !p.youth).length} Spieler{lgId === 'NBA' ? ` · Two-Way: ${twoWayPlayers(s, s.userTeamId).length}/${TWO_WAY_SLOTS}` : ''}</span></div>
    <div class="card pad0"><Table rows={list} cols={cols} initial={['ovr', -1]} limit={30} /></div>
    {sign && <SignModal p={sign} onClose={() => setSign(null)} />}
  </>;
}

function NeedsCard() {
  const s = useGame();
  const needs = rosterNeeds(s);
  if (!needs.length) return null;
  return <Card title="Kaderbedarf laut Co-Trainer">
    {needs.map(n => <div class="list-item"><Icon e={n.icon} style={{ width: 24, justifyContent: 'center' }} /><span style={{ flex: 1 }}>{n.text}</span>
      <a class="btn sm" href={`#/market/search/${encodeURIComponent([n.pos ?? '', n.arch ?? ''].join('~'))}`}><Icon e="🔍" /> Suchen</a></div>)}
  </Card>;
}

function Search({ watch, pre }: { watch?: boolean; pre?: string }) {
  const [prePos, preArch] = (pre ? decodeURIComponent(pre) : '').split('~');
  const s = useGame();
  const [pos, setPos] = useState<'all' | Pos>((prePos as Pos) || 'all');
  const [lg, setLg] = useState<string>('all');
  const [maxAge, setMaxAge] = useState(40);
  const [minOvr, setMinOvr] = useState(0);
  const [q, setQ] = useState('');
  const [arch, setArch] = useState(preArch ?? '');
  const [listed, setListed] = useState(false);
  const myLg = s.teams[s.userTeamId].leagueId;
  const cur = s.leagues[myLg].currency;
  const list = watch ? (s.shortlist ?? []).map(id => s.players[id]).filter(Boolean) : Object.values(s.players).filter(p => !p.retired && !p.draftYear && p.teamId !== s.userTeamId && (pos === 'all' || p.pos === pos) && (s.season - p.born) <= maxAge && p.ovr >= minOvr
    && (lg === 'all' || (lg === 'FA' ? !p.teamId : p.teamId && s.teams[p.teamId].leagueId === lg)) && (!q || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q.toLowerCase())) && (!arch || archetype(p) === arch) && (!listed || p.transferListed));
  const cols: Col<Player>[] = [
    { key: 'name', label: 'Name', get: p => p.lastName, render: p => <a href={`#/player/${p.id}`} style={{ color: 'inherit', fontWeight: 650 }}><Flag nat={p.nat} /> {p.firstName} {p.lastName}</a> },
    { key: 'team', label: 'Team', get: p => p.teamId ?? '', render: p => p.teamId ? <span class="row" style={{ gap: 6 }}><TeamLink t={s.teams[p.teamId]} short />{p.transferListed && <span class="pill warn small" title="Steht auf dem Trade-Block">TL</span>}</span> : <span class="pill warn">FA</span> },
    { key: 'pos', label: 'Pos', get: p => p.pos, render: p => <span class="pos">{p.pos}</span> },
    { key: 'age', label: 'Alter', get: p => s.season - p.born, align: 'r' },
    { key: 'ovr', label: 'OVR', get: p => ov(p), render: p => <RB v={ov(p)} size="sm" />, align: 'c' },
    { key: 'pot', label: 'POT', get: p => potShown(s, p)[1], render: p => { const r = potShown(s, p); return <span class="num muted">{r[0]}–{r[1]}</span>; }, align: 'c' },
    { key: 'type', label: 'Typ', get: p => archetype(p), render: p => <span class="small muted">{archetype(p)}</span> },
    { key: 'sal', label: 'Gehalt', get: p => p.contract?.salary ?? 0, render: p => <span class="num small">{p.contract ? fmtMoney(p.contract.salary, p.teamId ? s.leagues[s.teams[p.teamId].leagueId].currency : cur) : '–'}</span>, align: 'r' },
    { key: 'val', label: 'Wert', get: p => playerValue(p, s.season), render: p => <span class="num">{dec(playerValue(p, s.season), 0)}</span>, align: 'r' },
    { key: 'act', label: '', get: () => 0, render: p => <a class="btn sm" href={p.teamId ? `#/market/trade/${p.id}` : `#/market/fa/${p.id}`}>{p.teamId ? 'Anfragen' : 'Verpflichten'}</a> },
  ];
  if (watch) return list.length ? <div class="card pad0"><Table key="watch" rows={list} cols={[...cols.slice(0, -1), { key: 'rm', label: '', get: () => 0, render: p => <div class="row" style={{ justifyContent: 'flex-end' }}>{cols[cols.length - 1].render!(p)}<button class="btn sm ghost" title="Entfernen" onClick={() => { toggleShortlist(s, p.id); commit(); }}>✕</button></div> }]} initial={['ovr', -1]} /></div>
    : <Card><div class="muted">Noch niemand beobachtet. Auf jeder Spielerseite gibt es „☆ Beobachten“. Du bekommst dann Bescheid, wenn der Spieler vereinslos wird, wechselt oder auf den Trade-Block kommt.</div></Card>;
  return <>
    <Card>
      <div class="row wrap">
        <input type="text" placeholder="Name…" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
        <Seg value={pos} onChange={setPos} options={[['all', 'Alle'], ['PG', 'PG'], ['SG', 'SG'], ['SF', 'SF'], ['PF', 'PF'], ['C', 'C']]} />
        {Object.keys(s.leagues).length > 1 && <select value={lg} onChange={e => setLg((e.target as HTMLSelectElement).value)}><option value="all">Alle Ligen</option><option value="NBA">NBA</option><option value="EL">EuroLeague</option><option value="BBL">BBL</option>{Object.values(s.leagues).filter(l => !['NBA', 'EL', 'BBL'].includes(l.id)).map(l => <option value={l.id}>{l.name}</option>)}<option value="FA">Vereinslos</option></select>}
        <select value={arch} onChange={e => setArch((e.target as HTMLSelectElement).value)}><option value="">Alle Typen</option>{['Floor General', 'Scoring Guard', '3&D Wing', 'Slasher', 'Point Forward', 'Stretch Four', 'Rim Runner', 'Post Scorer', 'Rim Protector', 'Two-Way Star', 'Allrounder'].map(a => <option>{a}</option>)}</select>
        <label class="small muted">max. Alter <input type="number" value={maxAge} style={{ width: 70 }} onInput={e => setMaxAge(+(e.target as HTMLInputElement).value || 40)} /></label>
        <label class="small muted"><input type="checkbox" checked={listed} onChange={e => setListed((e.target as HTMLInputElement).checked)} /> nur Trade-Block</label>
        <label class="small muted">min. OVR <input type="number" value={minOvr} style={{ width: 70 }} onInput={e => setMinOvr(+(e.target as HTMLInputElement).value || 0)} /></label>
      </div>
    </Card>
    <div class="small muted">{list.length} Treffer (max. 200 angezeigt)</div>
    <div class="card pad0"><Table rows={list} cols={cols} initial={['ovr', -1]} limit={50} /></div>
  </>;
}

function Trade({ pre }: { pre?: string }) {
  const s = useGame();
  const me = s.teams[s.userTeamId];
  const leagueTeams = Object.values(s.teams).filter(t => t.leagueId === me.leagueId).sort((x, y) => teamName(x).localeCompare(teamName(y)));
  const [teamCount, setTeamCount] = useState<2 | 3 | 4>(2);
  const preP = pre ? s.players[pre] : undefined;
  const [other, setOther] = useState<string>(pendingTrade?.team ?? (preP?.teamId && preP.teamId !== me.id ? preP.teamId : leagueTeams.find(t => t.id !== me.id)!.id));
  const [prop, setProp] = useState<TradeProposal>(pendingTrade?.prop ?? { give: [], get: preP && preP.teamId === other ? [preP.id] : [], givePicks: [], getPicks: [], fee: 0 });
  const [msg, setMsg] = useState(pendingTrade ? 'Das ist unser Angebot. Schick es ab, dann sind wir dabei.' : '');
  pendingTrade = null;
  const ot = s.teams[other];
  const [pickSt, setPickSt] = useState<{ side: 'give' | 'get'; kind: 'p' | 'k' } | null>(null);
  const pick = pickSt?.side ?? null;
  const cur = s.leagues[me.leagueId].currency;
  const toggle = (k: keyof TradeProposal, id: string) => { const arr = prop[k] as string[]; setProp({ ...prop, [k]: arr.includes(id) ? arr.filter(x => x !== id) : [...arr, id] }); setMsg(''); };
  const ev = (prop.get.length || prop.getPicks.length) ? evaluateTrade(s, other, prop) : null;
  const byPick = (a: typeof s.picks[number], b: typeof s.picks[number]) => a.season - b.season || a.round - b.round || (a.originalTeam === a.owner ? -1 : 1) - (b.originalTeam === b.owner ? -1 : 1) || a.originalTeam.localeCompare(b.originalTeam);
  const myPicks = s.picks.filter(p => p.owner === me.id).sort(byPick), theirPicks = s.picks.filter(p => p.owner === other).sort(byPick);
  const pickName = (id: string) => { const p = s.picks.find(x => x.id === id)!; return formatPick(s, p); };
  const euro = me.leagueId !== 'NBA' || ot.leagueId !== 'NBA';
  const modeBar = leagueTeams.length >= 3 && <div class="row wrap" style={{ gap: 10, alignItems: 'center' }}>
    <span class="small muted">Trade-Format:</span>
    <Seg value={teamCount} onChange={v => setTeamCount(v)} options={[
      [2, '2 Teams'] as [2 | 3 | 4, string],
      [3, '3 Teams'] as [2 | 3 | 4, string],
      ...(leagueTeams.length >= 4 ? [[4, '4 Teams'] as [2 | 3 | 4, string]] : []),
    ]} />
    {teamCount > 2 && <span class="small dim">Wähle je abgegebenem Spieler/Pick das Zielteam. Jedes beteiligte Team muss zustimmen und die Cap-Regeln einhalten.</span>}
  </div>;
  if (teamCount === 3 || teamCount === 4) return <>{modeBar}<MultiTrade count={teamCount} pre={pre} /></>;
  const plist = (teamId: string, k: 'give' | 'get') => <div class="pick-list">
    <div class="pick-row pick-head"><span /><span>OVR</span><span>Pos</span><span>Spieler</span><span class="r">Alter</span><span class="r">Gehalt</span></div>
    {teamPlayers(s, teamId).filter(p => !p.youth || k === 'give').sort((a, b) => ov(b) - ov(a)).map(p =>
    <label class={`pick-row ${(prop[k] as string[]).includes(p.id) ? 'on' : ''}`}>
      <input type="checkbox" checked={(prop[k] as string[]).includes(p.id)} onChange={() => toggle(k, p.id)} />
      <RB v={ov(p)} size="sm" /><span class="pos">{p.pos}</span><span class="ell">{p.firstName} {p.lastName}</span><span class="r num muted">{s.season - p.born}</span>
      <span class="r num muted">{p.contract ? fmtMoney(p.contract.salary, s.leagues[s.teams[teamId].leagueId].currency) : ''}</span>
    </label>)}</div>;
  return <>
    {modeBar}
    {euro && <Card><span class="small muted">Ablöse: <input type="number" step={50000} min={0} value={prop.fee} style={{ width: 130 }} onInput={e => setProp({ ...prop, fee: Math.max(0, +(e.target as HTMLInputElement).value) })} /> {cur}</span></Card>}
    <div class="grid g2">
      <Card title={`Du gibst · ${teamName(me)}`} right={<TeamBadge t={me} size={30} />}><div class="tside">
        <div class="ttile"><div class="ttile-h">Spieler</div><Slots kind="p" teamId={me.id} ids={prop.give} onAdd={() => setPickSt({ side: 'give', kind: 'p' })} onRemove={id => toggle('give', id)} pickName={pickName} /></div>
        <div class="ttile"><div class="ttile-h">Draft-Picks</div><Slots kind="k" teamId={me.id} ids={prop.givePicks} onAdd={() => setPickSt({ side: 'give', kind: 'k' })} onRemove={id => toggle('givePicks', id)} pickName={pickName} /></div>
      </div><CapBox teamId={me.id} out={prop.give} inn={prop.get} />
        {prop.givePicks.map(id => s.picks.find(k => k.id === id)!).filter(k => k.round === 1 && k.originalTeam === s.userTeamId && s.teams[s.userTeamId].leagueId === 'NBA').map(k => <div class="small" style={{ marginTop: 6 }}><Icon e="🛡️" /> Schutz für {pickName(k.id)}: <Seg value={prop.prot?.[k.id] ?? k.prot ?? 0} onChange={v => { setProp({ ...prop, prot: { ...prop.prot, [k.id]: v } }); setMsg(''); }} options={PROTECTIONS.filter(n => !k.prot || (n > 0 && n >= k.prot)).map(n => [n, n ? `Top-${n}` : 'Ohne'] as [number, string])} />
          {(prop.prot?.[k.id] ?? k.prot) ? <span class="dim"> Landet er in den Top-{prop.prot?.[k.id] ?? k.prot}, behältst du ihn. Chance laut Co-GM: {Math.round(protChance(s, k, prop.prot?.[k.id] ?? k.prot ?? 0) * 100)} %. Um so viel sinkt sein Wert für den Partner.</span> : null}</div>)}
      </Card>
      <Card title="Du bekommst" right={<select value={other} onChange={e => { setOther((e.target as HTMLSelectElement).value); setProp({ give: prop.give, get: [], givePicks: prop.givePicks, getPicks: [], fee: 0 }); setMsg(''); }}>
          {Object.values(s.teams).filter(t => t.leagueId === me.leagueId && t.id !== me.id).sort((x, y) => teamName(x).localeCompare(teamName(y))).map(t => <option value={t.id}>{teamName(t)}</option>)}
        </select>}><div class="tside">
        <div class="ttile"><div class="ttile-h">Spieler</div><Slots kind="p" teamId={other} ids={prop.get} onAdd={() => setPickSt({ side: 'get', kind: 'p' })} onRemove={id => toggle('get', id)} pickName={pickName} /></div>
        <div class="ttile"><div class="ttile-h">Draft-Picks</div><Slots kind="k" teamId={other} ids={prop.getPicks} onAdd={() => setPickSt({ side: 'get', kind: 'k' })} onRemove={id => toggle('getPicks', id)} pickName={pickName} /></div>
      </div><CapBox teamId={other} out={prop.get} inn={prop.give} />
        {euro && prop.get.length === 1 && <div class="small muted" style={{ marginTop: 8 }}>Geschätzte Ablöse/Buyout: <b>{fmtMoney(transferFee(s, s.players[prop.get[0]]), cur)}</b></div>}
      </Card>
    </div>
    {pickSt && <Modal onClose={() => setPickSt(null)}><h3 style={{ marginTop: 0 }}>{pickSt.kind === 'p' ? (pick === 'give' ? 'Spieler abgeben' : `Spieler von ${teamName(ot)} holen`) : (pick === 'give' ? 'Draft-Picks abgeben' : `Draft-Picks von ${teamName(ot)}`)}</h3>
      <div style={{ maxHeight: '60vh', overflow: 'auto' }}>{pickSt.kind === 'p' ? plist(pick === 'give' ? me.id : other, pick!) :
        ((pick === 'give' ? myPicks : theirPicks).length ? <div class="row wrap">{(pick === 'give' ? myPicks : theirPicks).map(p => { const k = pick === 'give' ? 'givePicks' : 'getPicks'; return <button class={`btn ${prop[k].includes(p.id) ? 'team' : ''}`} onClick={() => toggle(k, p.id)}>{pickName(p.id)}</button>; })}</div> : <div class="muted">Keine Draft-Picks vorhanden.</div>)}</div>
      <div class="row" style={{ marginTop: 12 }}><div class="spacer" /><button class="btn primary" onClick={() => setPickSt(null)}>Fertig</button></div>
    </Modal>}
    {me.leagueId === 'NBA' && (prop.give.length > 0 || prop.get.length > 0) && <CapCheck give={prop.give} get={prop.get} />}
    <div class="card sticky-actions row wrap">
      <div style={{ flex: 1 }}>
        {ev && <div class="row" style={{ gap: 10 }}>
          <span>Einschätzung:</span>
          <div class="bar" style={{ width: 160 }}><i style={{ width: `${Math.min(100, ev.score / 1.3 * 100)}%`, background: ev.score >= 1.08 ? 'var(--good)' : ev.score >= 0.85 ? 'var(--warn)' : 'var(--bad)' }} /></div>
          <span class="small muted">{ev.score >= 1.08 ? 'gute Chancen' : ev.score >= 0.85 ? 'knapp' : 'zu wenig'}</span>
        </div>}
        {msg && <div class="trade-say"><b>{ot.abbr}-GM:</b> {msg}</div>}
      </div>
      <button class="btn" disabled={!(prop.get.length || prop.getPicks.length || prop.give.length || prop.givePicks.length)} title="Lässt den Co-GM ein passendes Paket suchen" onClick={() => { const r = suggestTrade(s, other, prop); if (r) { setProp(r.prop); setMsg(r.text); } else setMsg('Kein passendes Paket gefunden. Versuch es mit anderen Spielern oder einem anderen Team.'); }}><Icon e="🔎" /> Was wollt ihr dafür?</button>
      <button class="btn primary" disabled={!ev} onClick={() => { const r = evaluateTrade(s, other, prop); setMsg(r.reason); if (r.ok) { executeTrade(s, other, prop); commit(); toast('Trade abgeschlossen!'); setProp({ give: [], get: [], givePicks: [], getPicks: [], fee: 0 }); } }}>Angebot abschicken</button>
    </div>
  </>;
}

/** 3- und 4-Team-Trade: jedes beteiligte Team gibt Spieler/Picks mit frei wählbarem Zielteam ab. */
function MultiTrade({ count, pre }: { count: 3 | 4; pre?: string }) {
  const s = useGame();
  const me = s.teams[s.userTeamId];
  const cur = s.leagues[me.leagueId].currency;
  const pool = Object.values(s.teams).filter(t => t.leagueId === me.leagueId).sort((x, y) => teamName(x).localeCompare(teamName(y)));
  const preP = pre ? s.players[pre] : undefined;

  const [teams, setTeams] = useState<string[]>(() => {
    const picked: string[] = [me.id];
    if (preP?.teamId && preP.teamId !== me.id && s.teams[preP.teamId]?.leagueId === me.leagueId) picked.push(preP.teamId);
    for (const t of pool) {
      if (picked.length >= count) break;
      if (!picked.includes(t.id)) picked.push(t.id);
    }
    return picked;
  });
  const [players, setPlayers] = useState<MultiTradeAsset[]>(() =>
    preP?.teamId && preP.teamId !== me.id && s.teams[preP.teamId]?.leagueId === me.leagueId
      ? [{ id: preP.id, from: preP.teamId, to: me.id }]
      : [],
  );
  const [picks, setPicks] = useState<MultiTradeAsset[]>([]);
  const [picker, setPicker] = useState<{ teamId: string; kind: 'p' | 'k' } | null>(null);
  const [msg, setMsg] = useState('');

  // Team-Liste synchronisieren, wenn zwischen 3 und 4 Teams umgeschaltet wird
  useEffect(() => {
    setTeams(prev => {
      if (prev.length === count) return prev;
      if (prev.length < count) {
        const next = [...prev];
        for (const t of pool) {
          if (next.length >= count) break;
          if (!next.includes(t.id)) next.push(t.id);
        }
        return next;
      }
      const next = prev.slice(0, count);
      const keep = new Set(next);
      setPlayers(ps => ps.filter(a => keep.has(a.from) && keep.has(a.to)));
      setPicks(ks => ks.filter(a => keep.has(a.from) && keep.has(a.to)));
      return next;
    });
  }, [count]);
  const activeTeams = teams.length === count
    ? teams
    : teams.length > count
      ? teams.slice(0, count)
      : [...teams, ...pool.filter(t => !teams.includes(t.id)).slice(0, count - teams.length).map(t => t.id)];

  const byPick = (a: typeof s.picks[number], b: typeof s.picks[number]) => a.season - b.season || a.round - b.round || (a.originalTeam === a.owner ? -1 : 1) - (b.originalTeam === b.owner ? -1 : 1) || a.originalTeam.localeCompare(b.originalTeam);
  const pickName = (id: string) => { const p = s.picks.find(x => x.id === id)!; return formatPick(s, p); };
  const defaultDest = (from: string) => (from === me.id ? activeTeams[1] : me.id);

  const changeTeam = (idx: number, newTid: string) => {
    const oldTid = activeTeams[idx];
    if (oldTid === newTid) return;
    const next = activeTeams.map((x, i) => (i === idx ? newTid : x));
    setTeams(next);
    setPlayers(players.filter(a => a.from !== oldTid).map(a => (a.to === oldTid ? { ...a, to: newTid } : a)));
    setPicks(picks.filter(a => a.from !== oldTid).map(a => (a.to === oldTid ? { ...a, to: newTid } : a)));
    setMsg('');
  };

  const toggleAsset = (kind: 'p' | 'k', from: string, id: string) => {
    const list = kind === 'p' ? players : picks;
    const setList = kind === 'p' ? setPlayers : setPicks;
    if (list.some(a => a.id === id)) setList(list.filter(a => a.id !== id));
    else setList([...list, { id, from, to: defaultDest(from) }]);
    setMsg('');
  };

  const setDest = (kind: 'p' | 'k', id: string, to: string) => {
    const list = kind === 'p' ? players : picks;
    const setList = kind === 'p' ? setPlayers : setPicks;
    setList(list.map(a => (a.id === id ? { ...a, to } : a)));
    setMsg('');
  };

  const setPickProt = (id: string, prot: number) => {
    setPicks(picks.map(a => (a.id === id ? { ...a, prot } : a)));
    setMsg('');
  };

  const hasAny = players.length > 0 || picks.length > 0;
  const proposal = { teams: activeTeams, players, picks };
  const ev = hasAny ? evaluateMultiTrade(s, proposal) : null;
  const myOut = players.filter(a => a.from === me.id).map(a => a.id);
  const myIn = players.filter(a => a.to === me.id).map(a => a.id);

  return <>
    <div class="grid g2">
      {activeTeams.map((tid, idx) => {
        const tm = s.teams[tid];
        const isMe = idx === 0;
        const outP = players.filter(a => a.from === tid);
        const inP = players.filter(a => a.to === tid);
        const outK = picks.filter(a => a.from === tid);
        const inK = picks.filter(a => a.to === tid);
        const te = ev?.perTeam[tid];
        const destOptions = activeTeams.filter(x => x !== tid);
        const outSal = outP.reduce((acc, a) => acc + (s.players[a.id]?.contract?.salary ?? 0), 0);
        return <Card key={`${idx}-${tid}`}
          title={isMe ? `Du · ${teamName(tm)}` : `Partner ${idx} · ${tm.abbr}`}
          right={<div class="row" style={{ gap: 6, alignItems: 'center' }}>
            {te && !isMe && <span class={`pill small ${te.ok ? 'good' : te.score >= 0.85 ? 'warn' : 'bad'}`} title={te.reason}>{te.ok ? '✓ nimmt an' : te.score >= 0.85 ? 'knapp' : '✗ nein'}</span>}
            {isMe ? <TeamBadge t={tm} size={28} /> : <select value={tid} onChange={e => changeTeam(idx, (e.target as HTMLSelectElement).value)}>
              {pool.filter(t => t.id === tid || !activeTeams.includes(t.id)).map(t => <option value={t.id}>{teamName(t)}</option>)}
            </select>}
          </div>}>
          <div class="grid" style={{ gap: 8 }}>
            <div>
              <div class="row" style={{ alignItems: 'center', marginBottom: 6 }}>
                <span class="small muted"><b>Gibt ab</b>{outSal > 0 ? ` · ${fmtMoney(outSal, cur)}` : ''}</span>
                <div class="spacer" />
                <button class="btn sm" onClick={() => setPicker({ teamId: tid, kind: 'p' })}><Icon n="plus" size={14} /> Spieler</button>
                <button class="btn sm" onClick={() => setPicker({ teamId: tid, kind: 'k' })}><Icon n="plus" size={14} /> Pick</button>
              </div>
              {outP.length === 0 && outK.length === 0 && <div class="small dim">Noch keine Spieler oder Picks gewählt.</div>}
              <div class="tslots">
                {outP.map(a => {
                  const p = s.players[a.id];
                  return <div class="tslot" key={a.id}>
                    <Face p={p} colors={tm.colors} size={34} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div class="row" style={{ gap: 5 }}><RB v={ov(p)} size="sm" /><span class="pos">{p.pos}</span><a class="ell" href={`#/player/${p.id}`}>{p.firstName[0]}. {p.lastName}</a></div>
                      <div class="small muted">{s.season - p.born} J. · {p.contract ? fmtMoney(p.contract.salary, cur) : 'ohne Vertrag'}</div>
                    </div>
                    <select class="small" style={{ width: 84 }} title="Zielteam" value={a.to} onChange={e => setDest('p', a.id, (e.target as HTMLSelectElement).value)}>
                      {destOptions.map(d => <option value={d}>→ {s.teams[d].abbr}</option>)}
                    </select>
                    <button class="tslot-x" aria-label="Entfernen" onClick={() => toggleAsset('p', tid, a.id)}><Icon n="close" size={14} /></button>
                  </div>;
                })}
                {outK.map(a => {
                  const k = s.picks.find(x => x.id === a.id)!;
                  const canProtect = isMe && k.round === 1 && k.originalTeam === me.id && me.leagueId === 'NBA';
                  return <div key={a.id}>
                    <div class="tslot">
                      <span class="tslot-pick">Pick</span>
                      <b class="ell" style={{ flex: 1 }}>{pickName(a.id)}</b>
                      <select class="small" style={{ width: 84 }} title="Zielteam" value={a.to} onChange={e => setDest('k', a.id, (e.target as HTMLSelectElement).value)}>
                        {destOptions.map(d => <option value={d}>→ {s.teams[d].abbr}</option>)}
                      </select>
                      <button class="tslot-x" aria-label="Entfernen" onClick={() => toggleAsset('k', tid, a.id)}><Icon n="close" size={14} /></button>
                    </div>
                    {canProtect && <div class="small" style={{ marginTop: 4 }}><Icon e="🛡️" /> Schutz: <Seg value={a.prot ?? k.prot ?? 0} onChange={v => setPickProt(a.id, v)} options={PROTECTIONS.filter(n => !k.prot || (n > 0 && n >= k.prot)).map(n => [n, n ? `Top-${n}` : 'Ohne'] as [number, string])} /></div>}
                  </div>;
                })}
              </div>
            </div>
            <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
              <div class="small muted" style={{ marginBottom: 4 }}><b>Erhält</b></div>
              {inP.length === 0 && inK.length === 0 ? <div class="small dim">Noch keine Zugänge.</div> : <div class="row wrap" style={{ gap: 5 }}>
                {inP.map(a => { const p = s.players[a.id]; return <span class="pill small" key={a.id}><b>{ov(p)}</b> {p.firstName[0]}. {p.lastName} <span class="dim">({s.teams[a.from].abbr})</span></span>; })}
                {inK.map(a => <span class="pill small" key={a.id}>Pick {pickName(a.id)} <span class="dim">({s.teams[a.from].abbr})</span></span>)}
              </div>}
            </div>
            <CapBox teamId={tid} out={outP.map(a => a.id)} inn={inP.map(a => a.id)} />
            {te && !te.ok && <div class="small bad">{te.reason}</div>}
          </div>
        </Card>;
      })}
    </div>

    {picker && (() => {
      const tm = s.teams[picker.teamId];
      const chosenP = new Set(players.map(a => a.id));
      const chosenK = new Set(picks.map(a => a.id));
      const tPicks = s.picks.filter(p => p.owner === picker.teamId).sort(byPick);
      return <Modal onClose={() => setPicker(null)}>
        <h3 style={{ marginTop: 0 }}>{picker.kind === 'p' ? `Spieler von ${teamName(tm)} abgeben` : `Draft-Picks von ${teamName(tm)}`}</h3>
        <div style={{ maxHeight: '60vh', overflow: 'auto' }}>
          {picker.kind === 'p' ? <div class="pick-list">
            <div class="pick-row pick-head"><span /><span>OVR</span><span>Pos</span><span>Spieler</span><span class="r">Alter</span><span class="r">Gehalt</span></div>
            {teamPlayers(s, picker.teamId).filter(p => !p.youth || picker.teamId === me.id).sort((a, b) => ov(b) - ov(a)).map(p =>
              <label class={`pick-row ${chosenP.has(p.id) ? 'on' : ''}`}>
                <input type="checkbox" checked={chosenP.has(p.id)} onChange={() => toggleAsset('p', picker.teamId, p.id)} />
                <RB v={ov(p)} size="sm" /><span class="pos">{p.pos}</span><span class="ell">{p.firstName} {p.lastName}</span><span class="r num muted">{s.season - p.born}</span>
                <span class="r num muted">{p.contract ? fmtMoney(p.contract.salary, cur) : ''}</span>
              </label>)}
          </div> : (tPicks.length ? <div class="row wrap">{tPicks.map(k =>
            <button class={`btn ${chosenK.has(k.id) ? 'team' : ''}`} onClick={() => toggleAsset('k', picker.teamId, k.id)}>{pickName(k.id)}</button>)}</div>
            : <div class="muted">Keine Draft-Picks vorhanden.</div>)}
        </div>
        <div class="row" style={{ marginTop: 12 }}><div class="spacer" /><button class="btn primary" onClick={() => setPicker(null)}>Fertig</button></div>
      </Modal>;
    })()}

    {me.leagueId === 'NBA' && (myOut.length > 0 || myIn.length > 0) && <CapCheck give={myOut} get={myIn} />}

    <div class="card sticky-actions row wrap">
      <div style={{ flex: 1 }}>
        {ev && <div class="row wrap" style={{ gap: 12, alignItems: 'center' }}>
          {activeTeams.slice(1).map(tid => {
            const te = ev.perTeam[tid];
            return <div class="row small" style={{ gap: 6, alignItems: 'center' }} key={tid} title={te?.reason}>
              <b>{s.teams[tid].abbr}:</b>
              <div class="bar" style={{ width: 70 }}><i style={{ width: `${Math.min(100, (te?.score ?? 0) / 1.3 * 100)}%`, background: te?.ok ? 'var(--good)' : (te?.score ?? 0) >= 0.85 ? 'var(--warn)' : 'var(--bad)' }} /></div>
              <span class={te?.ok ? 'good' : (te?.score ?? 0) >= 0.85 ? 'warn' : 'bad'}>{te?.ok ? '✓' : '✗'}</span>
            </div>;
          })}
        </div>}
        {msg && <div class="trade-say">{msg}</div>}
      </div>
      <button class="btn" disabled={!hasAny} onClick={() => { setPlayers([]); setPicks([]); setMsg(''); }}>Zurücksetzen</button>
      <button class="btn primary" disabled={!hasAny} onClick={() => {
        const r = evaluateMultiTrade(s, proposal);
        setMsg(r.reason);
        if (r.ok) {
          executeMultiTrade(s, proposal);
          commit();
          toast(`${count}-Team-Trade abgeschlossen!`);
          setPlayers([]); setPicks([]); setMsg('');
        }
      }}>{count}-Team-Trade abschicken</button>
    </div>
  </>;
}

function Offers() {
  const s = useGame();
  const cur = s.leagues[s.teams[s.userTeamId].leagueId].currency;
  const open = s.offers.filter(o => o.status === 'open');
  return <Card title="Angebote anderer Teams">
    {open.length === 0 && <div class="muted">Keine offenen Angebote.</div>}
    {open.map(o => <div class="list-item" style={{ flexWrap: 'wrap' }}>
      <TeamLink t={s.teams[o.fromTeam]} />
      <span>will <b>{o.playerIds.map(id => s.players[id]?.lastName).join(', ')}</b> für {o.fee ? <b>{fmtMoney(o.fee, cur)}</b> : <b>{o.getPlayerIds.map(id => `${s.players[id]?.firstName} ${s.players[id]?.lastName} (OVR ${s.players[id] ? ov(s.players[id]) : ''})`).join(', ')}</b>}</span>
      <div class="spacer" />
      <button class="btn sm" onClick={() => { o.status = 'rejected'; commit(); }}>Ablehnen</button>
      <button class="btn sm primary" onClick={() => { acceptOffer(s, o); commit(); toast(o.status === 'accepted' ? 'Trade abgeschlossen' : 'Angebot nicht mehr gültig'); }}>Annehmen</button>
    </div>)}
  </Card>;
}

function RumorCard() {
  const s = useGame();
  const rs = (s.rumors ?? []).filter(r => s.day - r.day <= 35 && s.players[r.pid]);
  if (!rs.length) return null;
  return <Card title="Gerüchteküche">
    <div class="grid small" style={{ gap: 6 }}>{rs.slice(0, 5).map(r => { const p = s.players[r.pid]; const moved = !r.mine && p.teamId !== r.teamId; return <div class="row" style={{ gap: 8, alignItems: 'center', opacity: moved ? 0.5 : 1 }}>
      <span class="dim" style={{ minWidth: 48 }}>{fmtD(s, r.day, { day: "numeric", month: "short" })}</span>
      <span style={{ flex: 1 }}>{r.text}{moved ? ' (inzwischen gewechselt)' : ''}</span>
      {!r.mine && !moved && <a class="btn sm" href={`#/market/trade/${p.id}`}>Anfragen</a>}
      {r.mine && <a class="btn sm" href={`#/player/${p.id}`}>Spieler</a>}
    </div>; })}</div>
    <div class="small dim" style={{ marginTop: 6 }}>Gerüchte aus Medien und Umfeld. Nicht jede Spur führt zu einem Deal.</div>
  </Card>;
}

/** Assistant GM: Was der Trade für Cap, Steuer und Aprons bedeutet. */
function CapCheck({ give, get }: { give: string[]; get: string[] }) {
  const s = useGame();
  const me = s.userTeamId;
  const sal = (ids: string[]) => ids.reduce((a, id) => a + (s.players[id]?.contract?.salary ?? 0), 0);
  const out = sal(give), inn = sal(get);
  const before = payroll(s, me), after = before - out + inn;
  const lg = s.leagues.NBA;
  const level = (v: number) => v > apron2(s) ? 'über dem Second Apron' : v > apron1(s) ? 'über dem First Apron' : v > taxLine(s) ? 'über der Tax-Linie' : v > lg.salaryCap ? 'über dem Cap' : 'unter dem Cap';
  const taxB = luxuryTax(s, me, before), taxA = luxuryTax(s, me, after);
  return <div class="card small" style={{ display: 'grid', gap: 4 }}>
    <div><b><Icon e="🧮" /> Assistant GM:</b> Gehälter raus {fmtMoney(out, '$')}, rein {fmtMoney(inn, '$')} · Saldo {inn >= out ? '+' : '−'}{fmtMoney(Math.abs(inn - out), '$')}</div>
    <div class="muted">Payroll danach {fmtMoney(after, '$')}, {level(after)}{level(after) !== level(before) ? ` (vorher ${level(before)})` : ''}.{taxA !== taxB ? ` Luxussteuer ${taxA > taxB ? '+' : '−'}${fmtMoney(Math.abs(taxA - taxB), '$')}.` : ''}{after > lg.salaryCap && inn > out * 1.25 + 250000 ? ' Achtung: Über dem Cap dürfen höchstens 125 % des abgegebenen Gehalts zurückkommen.' : ''}</div>
  </div>;
}

function PitchBox({ p, onDone }: { p: Player; onDone: () => void }) {
  const s = useGame();
  const [keys, setKeys] = useState<PitchKey[]>([]);
  if (pitchDone(s, p)) { const f = p.pitch!.f; return <div class="small muted" style={{ marginBottom: 10 }}><Icon e="🎤" /> Gespräch geführt: Forderung {f < 1 ? '−' : f > 1 ? '+' : '±'}{Math.abs(Math.round((f - 1) * 100))} %.</div>; }
  const toggle = (k: PitchKey) => setKeys(keys.includes(k) ? keys.filter(x => x !== k) : keys.length < 2 ? [...keys, k] : [keys[1], k]);
  return <div class="card small" style={{ marginBottom: 12 }}>
    <b><Icon e="🎤" /> Pitch-Gespräch</b> <span class="muted">· einmal pro Saison: Betone zwei Argumente. Trifft es, was ihm wichtig ist, und kann dein Klub es liefern, sinkt die Forderung.</span>
    <div class="muted" style={{ margin: '4px 0 8px' }}>{pitchHint(s, p)}</div>
    <div class="row wrap" style={{ gap: 6 }}>
      {(Object.keys(PITCH) as PitchKey[]).map(k => <button class={`btn sm ${keys.includes(k) ? 'team' : ''}`} onClick={() => toggle(k)}><Icon e={PITCH[k].icon} /> {PITCH[k].label}</button>)}
      <div class="spacer" />
      <button class="btn sm primary" disabled={keys.length !== 2} onClick={() => { toast(doPitch(s, p, keys)); commit(); onDone(); }}>Gespräch führen</button>
    </div>
  </div>;
}

/** Vorschau: Spieler, deren Vertrag nach dieser Saison ausläuft (kommende Free-Agent-Klasse). */
function NextClass() {
  const s = useGame();
  const myLg = s.teams[s.userTeamId].leagueId;
  const [lg, setLg] = useState<string>(myLg);
  const [pos, setPos] = useState<'all' | Pos>('all');
  const cur = s.leagues[myLg].currency;
  const list = Object.values(s.players).filter(p => p.teamId && p.teamId !== s.userTeamId && !p.youth && !p.retired && p.contract && p.contract.expires <= s.season
    && (lg === 'all' || s.teams[p.teamId].leagueId === lg) && (pos === 'all' || p.pos === pos));
  const status = (p: Player) => { const c = p.contract!; const lid = s.teams[p.teamId!].leagueId;
    if (c.rookie && lid === 'NBA') return <span class="pill small" title="Rookie-Vertrag: sein Klub kann ihn per Qualifying Offer zum Restricted Free Agent machen und jedes Angebot matchen">RFA?</span>;
    if (c.option === 'player') return <span class="pill small" title="Spieleroption: Er kann noch ein Jahr bleiben">SO</span>;
    if (c.option === 'team') return <span class="pill small" title="Teamoption: Sein Klub kann ihn noch ein Jahr halten">TO</span>;
    return <span class="pill small good" title="Läuft ohne Option aus">frei</span>; };
  const cols: Col<Player>[] = [
    { key: 'name', label: 'Name', get: p => p.lastName, render: p => <a href={`#/player/${p.id}`} style={{ color: 'inherit', fontWeight: 650 }}><Flag nat={p.nat} /> {p.firstName} {p.lastName}</a> },
    { key: 'team', label: 'Team', get: p => p.teamId ?? '', render: p => <TeamLink t={s.teams[p.teamId!]} short /> },
    { key: 'pos', label: 'Pos', get: p => p.pos, render: p => <span class="pos">{p.pos}</span> },
    { key: 'age', label: 'Alter', get: p => s.season - p.born, align: 'r' },
    { key: 'ovr', label: 'OVR', get: p => ov(p), render: p => <RB v={ov(p)} size="sm" />, align: 'c' },
    { key: 'pot', label: 'POT', get: p => potShown(s, p)[1], render: p => { const r = potShown(s, p); return <span class="num muted">{r[0]}–{r[1]}</span>; }, align: 'c' },
    { key: 'st', label: 'Status', get: p => p.contract?.option ?? '', render: status },
    { key: 'sal', label: 'Gehalt jetzt', get: p => p.contract?.salary ?? 0, render: p => <span class="num small">{fmtMoney(p.contract!.salary, s.leagues[s.teams[p.teamId!].leagueId].currency)}</span>, align: 'r' },
    { key: 'ask', label: 'Forderung (ca.)', get: p => askingSalary(s, p, myLg) * willingness(s, p, s.userTeamId), render: p => <span class="num small" title="Grobe Schätzung, was er von deinem Klub verlangen würde (ohne Konkurrenzangebote)">{fmtMoney(Math.round(askingSalary(s, p, myLg) * willingness(s, p, s.userTeamId) / 10000) * 10000, cur)}</span>, align: 'r' },
    { key: 'act', label: '', get: () => 0, render: p => <button class="btn sm ghost" title="Beobachten: Du bekommst Bescheid, wenn er vereinslos wird" onClick={() => { toggleShortlist(s, p.id); commit(); }}>{(s.shortlist ?? []).includes(p.id) ? '★' : '☆'}</button> },
  ];
  return <>
    <Card>
      <div class="row wrap">
        <Seg value={pos} onChange={setPos} options={[['all', 'Alle'], ['PG', 'PG'], ['SG', 'SG'], ['SF', 'SF'], ['PF', 'PF'], ['C', 'C']]} />
        <select value={lg} onChange={e => setLg((e.target as HTMLSelectElement).value)}><option value="all">Alle Ligen</option>{Object.values(s.leagues).map(l => <option value={l.id}>{l.name}</option>)}</select>
      </div>
      <div class="small dim" style={{ marginTop: 8 }}>Diese Spieler haben einen Vertrag, der nach dieser Saison ausläuft. Viele verlängern bei ihrem Klub, die anderen werden in der Offseason Free Agents. Mit ☆ beobachtest du sie und bekommst Bescheid, sobald sie frei sind.</div>
    </Card>
    <div class="small muted">{list.length} Spieler</div>
    <div class="card pad0"><Table rows={list} cols={cols} initial={['ovr', -1]} limit={50} /></div>
  </>;
}

/** Vorschlag aus der Trade-Suche, den der Trade-Reiter beim Öffnen übernimmt. */
let pendingTrade: { team: string; prop: TradeProposal } | null = null;

/** Trade-Suche wie in 2K: eigene Spieler wählen, alle Teams machen ihr bestes Angebot. */
function TradeFinder() {
  const s = useGame();
  const me = s.teams[s.userTeamId];
  const cur = s.leagues[me.leagueId].currency;
  const [give, setGive] = useState<string[]>([]);
  const [need, setNeed] = useState<'all' | Pos>('all');
  const [res, setRes] = useState<{ team: string; prop: TradeProposal; v: number }[] | null>(null);
  const mine = teamPlayers(s, me.id).filter(p => !p.youth).sort((a, b) => ov(b) - ov(a));
  const closed = tradesClosed(s, me.leagueId);
  const run = () => {
    const out: { team: string; prop: TradeProposal; v: number }[] = [];
    for (const t of Object.values(s.teams)) {
      if (t.id === me.id || t.leagueId !== me.leagueId) continue;
      const r = suggestTrade(s, t.id, { give, get: [], givePicks: [], getPicks: [], fee: 0 });
      if (!r || !r.prop.get.length && !r.prop.getPicks.length) continue;
      const v = Math.max(0, ...r.prop.get.map(id => ov(s.players[id]))) * 3 + r.prop.get.reduce((a, id) => a + ov(s.players[id]), 0) + r.prop.getPicks.length * 3;
      // Nicht jedes Team hat Interesse: Bedarf auf der Position und ein fester Zufall je Team und Paket
      const need = give.some(id => rosterNeeds(s, t.id).some(n => n.pos === s.players[id].pos));
      let h = 7; for (const c of t.id + give.join() + s.season) h = (h * 31 + c.charCodeAt(0)) | 0;
      if (((h >>> 0) % 100) / 100 > (need ? 0.75 : 0.4)) continue;
      out.push({ team: t.id, prop: r.prop, v });
    }
    out.sort((a, b) => b.v - a.v);
    setRes(out.slice(0, 8));
  };
  const shown = (res ?? []).filter(r => need === 'all' || r.prop.get.some(id => s.players[id].pos === need));
  const pickName = (id: string) => { const k = s.picks.find(x => x.id === id)!; return `Pick ${formatPick(s, k)}`; };
  return <>
    <Card title="Wen willst du abgeben?" right={<span class="small muted">{give.length ? `${give.length} gewählt` : 'Spieler antippen'}</span>}>
      <div class="finder-pool">{mine.map(p => { const on = give.includes(p.id); return <button class={`finder-chip ${on ? 'on' : ''}`} onClick={() => { setGive(on ? give.filter(x => x !== p.id) : [...give, p.id].slice(-3)); setRes(null); }}>
        <RB v={ov(p)} size="sm" /><span class="pos">{p.pos}</span><span class="ell">{p.firstName[0]}. {p.lastName}</span><span class="small muted num">{p.contract ? fmtMoney(p.contract.salary, cur) : ''}</span></button>; })}</div>
      <div class="row wrap" style={{ marginTop: 10 }}>
        <span class="small muted">Gesucht:</span><Seg value={need} onChange={setNeed} options={[['all', 'Egal'], ['PG', 'PG'], ['SG', 'SG'], ['SF', 'SF'], ['PF', 'PF'], ['C', 'C']]} />
        <div class="spacer" />
        <button class="btn primary" disabled={!give.length || closed} onClick={run}>Angebote suchen</button>
      </div>
      {closed && <div class="small warn" style={{ marginTop: 6 }}>Die Trade-Deadline ist vorbei.</div>}
    </Card>
    {res && <Card title={`Angebote (${shown.length})`}>
      {shown.length === 0 && <div class="muted">Gerade hat kein Team Interesse. Versuch es mit anderen Spielern, ohne Positionswunsch oder später noch einmal.</div>}
      <div class="finder-grid">{shown.map(r => { const t = s.teams[r.team]; return <div class="finder-card">
        <div class="row" style={{ gap: 8 }}><TeamBadge t={t} size={28} /><b class="ell">{teamName(t)}</b></div>
        <div class="finder-get">{r.prop.get.map(id => { const p = s.players[id]; return <div class="finder-p"><Face p={p} colors={t.colors} size={36} /><div style={{ minWidth: 0 }}><div class="row" style={{ gap: 6 }}><RB v={ov(p)} size="sm" /><span class="pos">{p.pos}</span><a class="ell" href={`#/player/${p.id}`}>{p.firstName[0]}. {p.lastName}</a></div><div class="small muted">{s.season - p.born} J. · {p.contract ? fmtMoney(p.contract.salary, cur) : ''}</div></div></div>; })}
          {r.prop.getPicks.map(id => <span class="pill">{pickName(id)}</span>)}</div>
        <button class="btn sm primary" style={{ marginTop: 'auto' }} onClick={() => { pendingTrade = { team: r.team, prop: r.prop }; go('/market/trade'); }}>Übernehmen</button>
      </div>; })}</div>
    </Card>}
  </>;
}

/** Feste, abgerundete Plätze: Spieler (Bild, Rating, Position, Alter, Gehalt) oder Draft-Picks. */
function Slots({ kind, teamId, ids, onAdd, onRemove, pickName }: { kind: 'p' | 'k'; teamId: string; ids: string[]; onAdd: () => void; onRemove: (id: string) => void; pickName: (id: string) => string }) {
  const s = useGame();
  const t = s.teams[teamId];
  const cur = s.leagues[t.leagueId].currency;
  const n = Math.max(kind === 'p' ? 4 : 2, ids.length + 1);
  const sal = kind === 'p' ? ids.reduce((a, id) => a + (s.players[id]?.contract?.salary ?? 0), 0) : 0;
  return <div class="tslots">
    {Array.from({ length: n }, (_, i) => { const id = ids[i];
      if (!id) return <button class="tslot empty" onClick={onAdd} aria-label={kind === 'p' ? 'Spieler hinzufügen' : 'Pick hinzufügen'}><Icon n="plus" size={18} /></button>;
      if (kind === 'k') return <div class="tslot"><span class="tslot-pick">Pick</span><b class="ell">{pickName(id)}</b><div class="spacer" /><button class="tslot-x" aria-label="Entfernen" onClick={() => onRemove(id)}><Icon n="close" size={14} /></button></div>;
      const p = s.players[id];
      return <div class="tslot"><Face p={p} colors={t.colors} size={38} /><div style={{ minWidth: 0, flex: 1 }}>
        <div class="row" style={{ gap: 6 }}><RB v={ov(p)} size="sm" /><span class="pos">{p.pos}</span><a class="ell" href={`#/player/${p.id}`}>{p.firstName[0]}. {p.lastName}</a></div>
        <div class="small muted">{s.season - p.born} J. · {p.contract ? `${fmtMoney(p.contract.salary, cur)} bis ${p.contract.expires}` : 'ohne Vertrag'}</div></div>
        <button class="tslot-x" aria-label="Entfernen" onClick={() => onRemove(id)}><Icon n="close" size={14} /></button></div>; })}
    {sal > 0 && <div class="small muted" style={{ textAlign: 'right' }}>Gehalt gesamt: <b class="num">{fmtMoney(sal, cur)}</b></div>}
  </div>;
}

/** Cap-Übersicht je Team: Gehälter jetzt und nach dem Trade, Platz unter Cap, Tax-Grenze und Aprons. */
function CapBox({ teamId, out, inn }: { teamId: string; out: string[]; inn: string[] }) {
  const s = useGame();
  const t = s.teams[teamId], lg = s.leagues[t.leagueId], cur = lg.currency;
  const sal = (ids: string[]) => ids.reduce((a, id) => a + (s.players[id]?.contract?.salary ?? 0), 0);
  const now = payroll(s, teamId), after = now - sal(out) + sal(inn);
  const cap = t.leagueId === 'NBA' ? lg.salaryCap : t.finances.budget;
  const lines: [string, number][] = t.leagueId === 'NBA' ? [['Cap', cap], ['Luxussteuer', taxLine(s)], ['1. Apron', apron1(s)], ['2. Apron', apron2(s)]] : [['Budget', cap]];
  const max = Math.max(after, now, ...lines.map(l => l[1])) * 1.05;
  const status = (v: number) => t.leagueId !== 'NBA' ? (v <= cap ? 'im Budget' : 'über Budget') : v <= cap ? 'unter dem Cap' : v <= taxLine(s) ? 'über dem Cap' : v <= apron1(s) ? 'zahlt Luxussteuer' : v <= apron2(s) ? 'über dem 1. Apron' : 'über dem 2. Apron';
  const changed = out.length + inn.length > 0;
  return <div class="capbox">
    <div class="capbox-row"><span class="muted small">Gehälter</span><b class="num">{fmtMoney(now, cur)}</b>{changed && <><span class="muted small">nach dem Trade</span><b class={`num ${after > now ? 'warn' : 'good'}`}>{fmtMoney(after, cur)}</b></>}</div>
    <div class="capbar">
      <i style={{ width: `${Math.min(100, now / max * 100)}%` }} />
      {changed && <i class="after" style={{ width: `${Math.min(100, after / max * 100)}%` }} />}
      {lines.map(([l, v]) => <span class="capmark" style={{ left: `${v / max * 100}%` }} title={`${l}: ${fmtMoney(v, cur)}`} />)}
    </div>
    <div class="capbox-row small">
      <span>{(changed ? cap - after : cap - now) >= 0 ? <>Cap Space <b class="good num">{fmtMoney((changed ? cap - after : cap - now), cur)}</b></> : <>Kein Cap Space <span class="muted">({fmtMoney(-(changed ? cap - after : cap - now), cur)} drüber)</span></>}</span>
      <span class="muted">· {status(changed ? after : now)}</span>
    </div>
    {t.leagueId === 'NBA' && <div class="small dim">Gelbe Striche: Cap {fmtMoney(cap, cur)}, Luxussteuer, 1. und 2. Apron</div>}
  </div>;
}
