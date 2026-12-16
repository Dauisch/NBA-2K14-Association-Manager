import { staffUntil, staffExpiring, staffAsk, extendStaff, hireTerm } from '../../world/staffdeal';
import { useGame, commit } from '../store';
import { Card, Stars, RB, toast, Seg } from '../components';
import { useState } from 'preact/hooks';
import type { Coach } from '../../engine/types';
import { fmtMoney } from '../../world/state';
import { stars } from '../../data/generate';
import { addMessage } from '../../world/season';
import { CoachLink } from '../coach';
import { coachSalary } from '../../world/manage';
import { staffEffects } from '../../world/load';

const ROLE: Record<Coach['role'], string> = { head: 'Head Coach', assistant: 'Co-Trainer', dev: 'Development-Coach', scout: 'Chefscout', medical: 'Physio / Arzt' };
const ROLE_INFO: Record<Coach['role'], string> = {
  head: 'Coacht die Spiele: Wechsel, Auszeiten, Foul-Trouble, Crunchtime. Seine Menschenführung hebt oder senkt jede Woche die Moral.',
  assistant: 'Verbessert die Spielentscheidungen des Head Coaches (vor allem, wenn er besser ist als dieser) und übernimmt, falls keiner da ist.',
  dev: 'Beschleunigt die Entwicklung und schätzt Potenzial genauer ein.',
  scout: 'Macht genauere Scouting-Berichte (Potenzial, Attribute).',
  medical: 'Schnellere Heilung und Erholung der Fitness.',
};
const STYLE: Record<Coach['style'], string> = { veterans: 'vertraut Veteranen', youth: 'gibt Rookies Chancen', defense: 'defensiv geprägt', offense: 'offensiv geprägt', balanced: 'ausgewogen' };

export function StaffPage() {
  const [rf, setRf] = useState<'all' | Coach['role']>('all');
  const s = useGame();
  const team = s.teams[s.userTeamId];
  const cur = s.leagues[team.leagueId].currency;
  const mine = Object.values(s.coaches).filter(c => c.teamId === team.id);
  const free = Object.values(s.coaches).filter(c => !c.teamId).sort((a, b) => b.rating - a.rating);
  const salaryOf = (c: Coach) => coachSalary(c, team.leagueId);

  function hire(c: Coach) {
    const old = mine.find(x => x.role === c.role);
    if (old) { old.teamId = null; team.finances.cash -= Math.round(old.salary * 0.5); }
    c.teamId = team.id; c.salary = salaryOf(c); c.expires = hireTerm(s);
    addMessage(s, { from: 'Staff', subject: `${c.name} ist neuer ${ROLE[c.role]}`, body: `${c.name} unterschreibt als ${ROLE[c.role]} (${fmtMoney(c.salary, cur)} pro Saison).${old ? ` ${old.name} wurde entlassen (Abfindung ${fmtMoney(old.salary * 0.5, cur)}).` : ''}`, kind: 'staff' });
    commit(); toast(`${c.name} eingestellt`);
  }
  const row = (c: Coach, act: preact.ComponentChildren) => <div class="list-item staff-row">
    <div><b><CoachLink c={c} /></b>{c.ex ? <span class="pill small" style={{ marginLeft: 6 }} title={`Ehemaliger Spieler: ${c.ex.gp} Spiele, ${c.ex.pts} Punkte${c.ex.team ? `, zuletzt ${s.teams[c.ex.team]?.name ?? ''}` : ''}`}>{c.ex.team === s.userTeamId ? 'Klub-Legende' : 'Ex-Profi'}</span> : null} <span class="small dim">{c.age} J. · {c.nat}</span><div class="small muted">{ROLE[c.role]} · {STYLE[c.style]}</div></div>
    <Stars n={stars(c.rating)} />
    <span class="small muted row" style={{ gap: '4px 12px', flexWrap: 'wrap' }}>{([['Taktik', c.tactical], ['Anpassung', c.adjust], ['Führung', c.manMgmt], ['Entwicklung', c.development]] as const).map(([l, v]) => <span style={{ whiteSpace: 'nowrap' }}>{l} <RB v={v} size="sm" /></span>)}</span>
    <div class="row" style={{ gap: 8, justifyContent: 'flex-end' }}>{act}</div>
  </div>;
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Staff</h1></div>
    <Card title="Dein Staff">
      {(['head', 'assistant', 'dev', 'scout', 'medical'] as Coach['role'][]).map(r => { const c = mine.find(x => x.role === r); return c ? row(c, <><span class="small num muted" title="Gehalt pro Saison und Vertragsende">{fmtMoney(c.salary, cur)} · bis {staffUntil(s, c) - 1}/{String(staffUntil(s, c)).slice(2)}</span>{staffExpiring(s, c) && <><span class="pill small warn">läuft aus</span><button class="btn sm team" title="Verlängerung um 2 Jahre" onClick={() => { toast(extendStaff(s, c)); commit(); }}>Verlängern ({fmtMoney(staffAsk(s, c), cur)})</button></>}</>) : <div class="list-item"><b>{ROLE[r]}</b><span class="muted small">– unbesetzt –</span></div>; })}
      {(() => { const e = staffEffects(s); return <div class="row small" style={{ gap: '6px 18px', flexWrap: 'wrap', marginTop: 10 }}>
        <span class="muted">Wirkung heute (mit Einrichtungen):</span>
        <span>Entwicklung <b class={e.dev >= 0 ? 'good' : 'bad'}>{e.dev >= 0 ? '+' : ''}{e.dev} %</b></span>
        <span>Verletzungsrisiko im Training <b class={e.med <= 0 ? 'good' : 'bad'}>{e.med > 0 ? '+' : ''}{e.med} %</b></span>
        <span>Heilung und Erholung <b class={e.heal >= 0 ? 'good' : 'bad'}>{e.heal >= 0 ? '+' : ''}{e.heal} %</b></span>
      </div>; })()}
      <div class="small dim" style={{ marginTop: 8 }}>Neue Leute unterschreiben für 2 Spielzeiten. Auslaufende Verträge musst du bis zur Free Agency verlängern, sonst geht der Trainer.</div>
      <div class="small dim" style={{ marginTop: 8 }}>{Object.entries(ROLE_INFO).map(([k, v]) => <div><b>{ROLE[k as Coach['role']]}:</b> {v}</div>)}</div>
    </Card>
    <Card title="Verfügbare Trainer & Staff" right={<Seg value={rf} onChange={setRf} options={[['all', 'Alle'], ['head', 'Head Coach'], ['assistant', 'Co-Trainer'], ['dev', 'Development'], ['scout', 'Scout'], ['medical', 'Physio']]} />}>
      {free.filter(c => rf === 'all' || c.role === rf).length === 0 && <div class="muted">Gerade niemand frei in dieser Rolle.</div>}
      {free.filter(c => rf === 'all' || c.role === rf).map(c => row(c, <>{(() => { const o = mine.find(x => x.role === c.role); if (!o) return <span class="pill small good">Stelle frei</span>; const d = Math.round(c.rating - o.rating); return d > 0 ? <span class="pill small good" title={`Gesamtwert gegenüber ${o.name}`}>+{d} ggü. {o.name.split(' ').slice(-1)[0]}</span> : <span class="small dim" title={`Gesamtwert gegenüber ${o.name}`}>{d === 0 ? 'gleich' : d} ggü. {o.name.split(' ').slice(-1)[0]}</span>; })()}<span class="small num muted">{fmtMoney(salaryOf(c), cur)}</span><button class="btn sm" onClick={() => { if (confirm(`${c.name} als ${ROLE[c.role]} einstellen?${mine.some(x => x.role === c.role) ? ' Der bisherige wird entlassen (halbes Gehalt als Abfindung).' : ''}`)) hire(c); }}>Einstellen</button></>))}
    </Card>
  </div>;
}
