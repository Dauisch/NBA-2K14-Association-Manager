import { ov } from '../components';
import { askFactor } from '../../world/difficulty';
import { maxSalary } from '../../world/maxdeal';
import { waiverClaimer } from '../../world/waivers';
import { twoWayPlayers } from '../../world/twoway';
import { loanedOut } from '../../world/loan';
import { useState } from 'preact/hooks';
import { AgentBar, StarterPromise, OptionPick, BonusPick, NtcPick } from '../agentbar';
import { preferredYears } from '../../world/agent';
import { useGame, commit } from '../store';
import { Card, RB, Modal, Seg, toast, Morale } from '../components';
import type { Player } from '../../engine/types';
import { fmtMoney, teamPlayers } from '../../world/state';
import { askingSalary, payroll, staffCost } from '../../world/manage';
import { extendContract, releasePlayer, capSpace, releaseTerms, exceptionsLeft } from '../../world/transfers';
import { deadMoney } from '../../world/manage';
import { Icon } from '../icons';

export function ExtendModal({ p, onClose }: { p: Player; onClose: () => void }) {
  const s = useGame();
  const team = s.teams[s.userTeamId];
  const lg = s.leagues[team.leagueId];
  const ask = Math.round(askingSalary(s, p, team.leagueId) * askFactor(s) * (1.05 - p.hidden.loyalty / 400) / 10000) * 10000;
  const [sal, setSal] = useState(ask);
  const [yrs, setYrs] = useState(preferredYears(s, p));
  const [promise, setPromise] = useState(false);
  const [opt, setOpt] = useState<'player' | 'team' | undefined>(undefined);
  const [counter, setCounter] = useState<{ salary: number; years: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [bpct, setBpct] = useState(0);
  const [ntc, setNtc] = useState(false);
  return <Modal onClose={onClose}>
    <h2>Vertrag verlängern: {p.firstName} {p.lastName}</h2>
    <AgentBar s={s} p={p} />
    <div class="small muted">Aktuell {p.contract ? `${fmtMoney(p.contract.salary, lg.currency)} bis ${p.contract.expires}` : '–'} · Vorstellung ca. {fmtMoney(ask, lg.currency)}</div>
    <div class="small muted" style={{ marginTop: 12 }}>Neues Gehalt: <b style={{ color: 'var(--text)' }}>{fmtMoney(sal, lg.currency)}</b></div>
    <input type="range" min={lg.minSalary} max={team.leagueId === 'NBA' ? Math.min(Math.max(ask * 2, lg.minSalary * 3), maxSalary(s, p, true).amount) : Math.max(ask * 2, lg.minSalary * 3)} step={team.leagueId === 'NBA' ? 250000 : 10000} value={sal} onInput={e => setSal(+(e.target as HTMLInputElement).value)} />
    {team.leagueId === 'NBA' && <div class="small dim">{maxSalary(s, p, true).label}: {fmtMoney(maxSalary(s, p, true).amount, '$')}</div>}
    <div class="small muted" style={{ marginTop: 10 }}>Zusätzliche Jahre</div>
    <Seg value={yrs} onChange={setYrs} options={[[1, '+1'], [2, '+2'], [3, '+3'], [4, '+4'], [5, '+5']]} />
    <StarterPromise p={p} value={promise} onChange={setPromise} />
    <OptionPick value={opt} onChange={setOpt} years={yrs} />
    <BonusPick s={s} p={p} pct={bpct} onChange={setBpct} base={sal} cur={lg.currency} />
    <NtcPick s={s} p={p} value={ntc} onChange={setNtc} />
    {msg && <div class="card" style={{ marginTop: 12 }}>{msg}{counter && <div style={{ marginTop: 8 }}><button class="btn sm team" onClick={() => { setSal(counter.salary); setYrs(counter.years); const r = extendContract(s, p, counter.salary, counter.years, promise, opt, Math.round(sal * bpct / 10000) * 10000, ntc); setMsg(r.reason); setCounter(r.counter ?? null); commit(); if (r.ok) { toast(r.reason); onClose(); } }}>Gegenangebot annehmen</button></div>}</div>}
    <div class="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
      <button class="btn" onClick={onClose}>Abbrechen</button>
      <button class="btn primary" onClick={() => { const r = extendContract(s, p, sal, yrs, promise, opt, Math.round(sal * bpct / 10000) * 10000, ntc); setMsg(r.reason); setCounter(r.counter ?? null); commit(); if (r.ok) { commit(); toast(r.reason); onClose(); } }}>Angebot machen</button>
    </div>
  </Modal>;
}

export function ContractsPage() {
  const s = useGame();
  const team = s.teams[s.userTeamId];
  const lg = s.leagues[team.leagueId];
  const [ext, setExt] = useState<Player | null>(null);
  const [rel, setRel] = useState<Player | null>(null);
  const ps = teamPlayers(s, team.id).sort((a, b) => (b.contract?.salary ?? 0) - (a.contract?.salary ?? 0));
  const years = [s.season, s.season + 1, s.season + 2, s.season + 3, s.season + 4];
  const pay = payroll(s, team.id);
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Verträge</h1></div>
    <div class="grid g4">
      <div class="tile"><span class="muted small">Gehälter</span><span class="big">{fmtMoney(pay, lg.currency)}</span></div>
      <div class="tile"><span class="muted small">{team.leagueId === 'NBA' ? 'Salary Cap' : 'Gehaltsbudget'}</span><span class="big">{fmtMoney(team.leagueId === 'NBA' ? lg.salaryCap : team.finances.budget, lg.currency)}</span></div>
      <div class="tile"><span class="muted small">Spielraum</span><span class={`big ${capSpace(s, team.id) < 0 ? 'bad' : 'good'}`}>{fmtMoney(capSpace(s, team.id), lg.currency)}</span>
        {team.leagueId === 'NBA' && (() => { const ex = exceptionsLeft(s); return <span class="small muted" title="Über dem Cap kannst du Free Agents mit der Mid-Level-Exception holen. Der Betrag lässt sich auf mehrere Spieler aufteilen; pro Saison gibt es nur eine der beiden Varianten.">{ex.mle > 0 ? `MLE frei: ${fmtMoney(ex.mle, '$')}` : ''}{ex.mle > 0 && ex.tp > 0 ? ' · ' : ''}{ex.tp > 0 ? `Taxpayer-MLE: ${fmtMoney(ex.tp, '$')}` : ''}{!ex.mle && !ex.tp ? 'MLE aufgebraucht' : ''}</span>; })()}</div>
      <div class="tile"><span class="muted small">Staff-Gehälter</span><span class="big">{fmtMoney(staffCost(s, team.id), lg.currency)}</span></div>
    </div>
    <Card title="Gehaltsübersicht">
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Spieler</th><th class="c">OVR</th><th class="c">Moral</th>{years.map((y, i) => <th class={`r${i === 4 ? ' hide-m' : ''}`}>{y - 1}/{String(y).slice(2)}</th>)}<th /></tr></thead>
        <tbody>{ps.map(p => <tr>
          <td><a href={`#/player/${p.id}`} style={{ color: 'inherit', fontWeight: 650 }}>{p.firstName} {p.lastName}</a> <span class="pos">{p.pos}</span> <span class="small dim">{s.season - p.born} J.</span>{p.contract?.rookie && <span class="pill small" style={{ marginLeft: 6 }}>Rookie</span>}</td>
          <td class="c"><RB v={ov(p)} size="sm" /></td><td class="c"><Morale p={p} /></td>
          {years.map((y, i) => <td class={`r num ${p.contract && y === p.contract.expires ? 'warn' : ''}${i === 4 ? ' hide-m' : ''}`}>{p.contract && y <= p.contract.expires ? <>{fmtMoney(p.contract.salary, lg.currency)}{p.contract.option && y === p.contract.expires && <span class="pill small" style={{ marginLeft: 4 }} title={p.contract.option === 'player' ? 'Spieleroption' : 'Teamoption'}>{p.contract.option === 'player' ? 'SO' : 'TO'}</span>}{p.contract.noTrade && i === 0 && <span class="pill small" style={{ marginLeft: 4 }} title="No-Trade-Klausel">NTC</span>}</> : ''}</td>)}
          <td class="r"><div class="row" style={{ justifyContent: 'flex-end' }}>
            <button class="btn sm" onClick={() => setExt(p)}>Verlängern</button>
            <button class="btn sm ghost del" onClick={() => setRel(p)} title="Entlassen" aria-label="Entlassen"><Icon n="x" /></button>
          </div></td>
        </tr>)}
        {(team.dead ?? []).filter(d => d.until >= years[0]).map(d => <tr class="dim">
          <td><Icon e="☠️" /> {d.name} <span class="small">(entlassen{d.stretch ? ', Stretch' : ''})</span></td><td /><td />
          {years.map((y, i) => <td class={`r num${i === 4 ? ' hide-m' : ''}`}>{y >= d.from && y <= d.until ? fmtMoney(d.amount, lg.currency) : ''}</td>)}<td />
        </tr>)}</tbody>
        <tfoot><tr><td><b>Summe fest vergeben</b></td><td /><td />{years.map((y, i) => { const sum = ps.reduce((a, p) => a + (p.contract && y <= p.contract.expires ? p.contract.salary : 0), 0) + deadMoney(s, team.id, y); const lim = team.leagueId === 'NBA' ? lg.salaryCap : team.finances.budget; return <td class={`r num ${sum > lim ? 'bad' : 'good'}${i === 4 ? ' hide-m' : ''}`}><b>{fmtMoney(sum, lg.currency)}</b><div class="small dim">{sum > lim ? 'über' : 'frei'} {fmtMoney(Math.abs(lim - sum), lg.currency)}</div></td>; })}<td /></tr></tfoot>
      </table></div>
      <div class="small dim" style={{ marginTop: 8 }}>Gelb = Vertrag endet nach dieser Saison. SO/TO = Spieler- bzw. Teamoption auf das letzte Jahr. NTC = No-Trade-Klausel. Nicht verlängerte Spieler werden in der Offseason Free Agents.</div>
      {(() => { const tw = twoWayPlayers(s, team.id), st = loanedOut(s); if (!tw.length && !st.length) return null;
        return <div class="small" style={{ marginTop: 10, display: 'grid', gap: 4 }}>
          {tw.length > 0 && <div><Icon e="🏟️" /> <b>Two-Way</b> (zählt nicht zum Cap): {tw.map((p, i) => <>{i ? ', ' : ''}<a href={`#/player/${p.id}`}>{p.lastName}</a> {fmtMoney(p.contract?.salary ?? 0, lg.currency)} bis {p.contract?.expires}</>)}</div>}
          {st.length > 0 && <div>{team.leagueId === 'NBA' ? 'In Europa geparkt' : 'Verliehen'} (Gehalt zahlt der Gastklub): {st.map((p, i) => <>{i ? ', ' : ''}<a href={`#/player/${p.id}`}>{p.lastName}</a>{p.loan?.stash ? ` · Rookie-Vertrag ${fmtMoney(p.loan.stash.salary, lg.currency)} ruht` : ''}</>)}</div>}
        </div>; })()}
    </Card>
    {ext && <ExtendModal p={ext} onClose={() => setExt(null)} />}
    {rel && <ReleaseModal p={rel} onClose={() => setRel(null)} />}
  </div>;
}

function ReleaseModal({ p, onClose }: { p: Player; onClose: () => void }) {
  const s = useGame();
  const team = s.teams[s.userTeamId], lg = s.leagues[team.leagueId];
  const season = (y: number) => `${y - 1}/${String(y).slice(2)}`;
  const go = (stretch: boolean) => { releasePlayer(s, p, stretch); commit(); toast(`${p.lastName} entlassen`); onClose(); };
  if (!p.contract) return null;
  if (team.leagueId !== 'NBA') {
    const yrs = Math.max(1, p.contract.expires - s.season + 1);
    return <Modal onClose={onClose}><h2>{p.firstName} {p.lastName} entlassen?</h2>
      <div class="muted" style={{ margin: '6px 0 14px' }}>Abfindung sofort: {fmtMoney(Math.round(p.contract.salary * yrs * 0.5), lg.currency)} (die Hälfte des Restvertrags).</div>
      <div class="row"><button class="btn danger" onClick={() => go(false)}>Entlassen</button><button class="btn" onClick={onClose}>Abbrechen</button></div></Modal>;
  }
  const a = releaseTerms(s, p, false), b = releaseTerms(s, p, true);
  return <Modal onClose={onClose}><h2>{p.firstName} {p.lastName} entlassen?</h2>
    <div class="small muted" style={{ margin: '6px 0 12px' }}>In der NBA bleibt das Restgehalt ({fmtMoney(a.total, '$')}) als totes Geld auf dem Cap und wird weiter bezahlt. Vorher steht er 2 Tage auf der Waiver-Liste: Holt ihn ein anderer Klub, übernimmt der den Vertrag und das tote Geld entfällt. {p.contract && waiverClaimer(s, p, p.contract) ? <b class="good">Ein Klub hätte Interesse.</b> : <span>Im Moment würde ihn wohl niemand holen.</span>}</div>
    <div class="grid g2" style={{ gap: 10 }}>
      <div class="card"><b>Normal</b><div class="small" style={{ margin: '6px 0 10px' }}>{fmtMoney(a.amount, '$')} pro Saison, {a.years === 1 ? season(a.from) : `${season(a.from)} bis ${season(a.until)}`}</div><button class="btn danger sm" onClick={() => go(false)}>Entlassen</button></div>
      <div class="card"><b>Stretch-Klausel</b><div class="small" style={{ margin: '6px 0 10px' }}>{fmtMoney(b.amount, '$')} pro Saison, {season(b.from)} bis {season(b.until)}. Weniger pro Jahr, dafür länger.</div><button class="btn danger sm" onClick={() => go(true)}>Mit Stretch entlassen</button></div>
    </div>
    <div class="row" style={{ marginTop: 12 }}><button class="btn" onClick={onClose}>Abbrechen</button></div>
  </Modal>;
}
