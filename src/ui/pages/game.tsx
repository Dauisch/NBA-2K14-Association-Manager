import { teamName, fromMini } from '../../world/state';
import { dec } from '../../world/format';
import { ScoreFlow } from '../flow';
import { SYSTEMS, COVERAGES, SCHEMES, ACT_NAMES } from '../../engine/playbook';
import { arenaCapacity } from '../../world/manage';
import { useState } from 'preact/hooks';
import { useGame } from '../store';
import { TeamBadge, TeamLink, Card, Seg, contrast, Bar } from '../components';
import type { Game } from '../../world/state';
import { fmtDate } from '../../world/state';
import type { BoxLine, ShotEvent, Zone } from '../../engine/sim';
import type { Team } from '../../engine/types';
import { gameScore, grade, isNeutral } from '../../world/season';
import { Court2D } from './court2d';
import { Icon, clean } from '../icons';

export const gradeColor = (n: number) => (n >= 8 ? 'var(--good)' : n >= 6 ? 'var(--text)' : n >= 4.5 ? 'var(--warn)' : 'var(--bad)');

export function ResultCard({ g }: { g: Game }) {
  const s = useGame();
  const h = s.teams[g.home], a = s.teams[g.away];
  const st = s.stored[g.id];
  const best = (side: 0 | 1) => st ? [...st.box[side]].sort((x, y) => gameScore(y) - gameScore(x)).slice(0, 2) : [];
  const userWon = (g.home === s.userTeamId) === (g.score![0] > g.score![1]);
  return <div>
    <div class="center" style={{ textAlign: 'center', marginBottom: 10, fontWeight: 900, fontSize: 22, letterSpacing: 1, color: userWon ? 'var(--good)' : 'var(--bad)' }}>{userWon ? 'SIEG!' : 'NIEDERLAGE'}</div>
    <Scorebug g={g} />
    {st && <div class="grid g2" style={{ marginTop: 12 }}>
      {([1, 0] as const).map(side => <div>{best(side).map(b => <div class="list-item small"><span class="pos">{b.pos}</span><a href={`#/player/${b.id}`}>{b.name}</a><div class="spacer" /><span class="num">{b.pts} P · {b.orb + b.drb} R · {b.ast} A</span></div>)}</div>)}
    </div>}
    {st && (() => { const side = g.home === s.userTeamId ? 0 : 1; const rows = st.box[side].map(b => ({ b, n: grade(b) })).filter(x => x.n !== null).sort((x, y) => y.n! - x.n!); return <div class="grades">{rows.map(({ b, n }) => <a href={`#/player/${b.id}`} class="grade" title={`${b.pts} Pkt · ${b.orb + b.drb} Reb · ${b.ast} Ast`}><span class="ell">{b.name.split(' ').slice(-1)[0]}</span><b style={{ color: gradeColor(n!) }}>{dec(n!, 1)}</b></a>)}</div>; })()}
    {g.playoff && (() => { const sr = s.leagues[g.league].playoffs?.series.find(x => x.id === g.playoff!.seriesId); const me = sr && (sr.a === s.userTeamId ? 0 : 1); return <div class="small" style={{ marginTop: 8, textAlign: 'center' }}><span class="muted">{g.playoff.label}</span>{sr && sr.bestOf > 1 ? <b> · Serie {me === 0 ? sr.winsA : sr.winsB}–{me === 0 ? sr.winsB : sr.winsA}{sr.winner ? (sr.winner === s.userTeamId ? ' · weiter!' : ' · ausgeschieden') : ''}</b> : null}</div>; })()}
    {(() => { const ev = s.inbox.filter(m => m.day >= g.day && m.kind !== 'game' && !m.read && (m.kind === 'injury' || m.subject.includes('Rekord') || m.kind === 'board' || (m.event && !m.event.done))).slice(0, 3); return ev.length ? <div style={{ marginTop: 10 }}>{ev.map(m => <a href={`#/inbox/${m.id}`} class="list-item small" style={{ color: 'inherit' }}><Icon n={m.kind === 'injury' ? 'injury' : m.kind === 'board' ? 'board' : 'trend'} class="dim" /> {clean(m.subject)}</a>)}</div> : null; })()}
    <GameMeta g={g} />
    {void a}
  </div>;
}

export function GameMeta({ g }: { g: Game }) {
  const s = useGame();
  const h = s.teams[g.home];
  return <div class="small muted" style={{ textAlign: 'center' }}>{g.playoff ? `${g.playoff.label} · ` : g.cup ? `${g.cup} · ` : ''}{isNeutral(g) ? 'Neutraler Ort' : h.arena} · {fmtDate(s, g.day)}{g.att ? ` · ${g.att.toLocaleString('de-DE')} Zuschauer${g.att >= arenaCapacity(h) ? ' (ausverkauft)' : ''}` : ''}{g.plan && s.players[g.plan] ? ` · Matchplan: ${s.players[g.plan].lastName} gedoppelt` : ''}{g.oppPlan && s.players[g.oppPlan] ? ` · Gegner doppelte ${s.players[g.oppPlan].lastName}` : ''}</div>;
}

export function Scorebug({ g }: { g: Game }) {
  const s = useGame();
  const h = s.teams[g.home], a = s.teams[g.away];
  // Wie in der NBA/2K: Gast links, Heim rechts
  return <div class="scorebug" style={{ ['--c1' as any]: a.colors[0] + '88', ['--c2' as any]: h.colors[0] + '88' }}>
    <div class="t"><TeamBadge t={a} size={50} /><div><div class="tn">{a.full ? a.name : a.city}</div><div class="small" style={{ opacity: .8 }}>Gast · {a.full ?? a.name}</div></div></div>
    <div class="score">{g.score ? `${g.score[1]} : ${g.score[0]}` : '@'}{g.ot ? <div class="small" style={{ fontSize: 13 }}>n.V.{g.ot > 1 ? ` (${g.ot})` : ''}</div> : null}</div>
    <div class="t r"><div><div class="tn">{h.full ? h.name : h.city}</div><div class="small" style={{ opacity: .8 }}>Heim · {h.full ?? h.name}</div></div><TeamBadge t={h} size={50} /></div>
  </div>;
}

/** Teamvergleich wie in Sport-Apps: gespiegelte Balken je Kennzahl, der bessere Wert hervorgehoben */
function TeamCompare({ box, h, a }: { box: [BoxLine[], BoxLine[]]; h: Team; a: Team }) {
  const sum = (sd: 0 | 1, k: keyof BoxLine) => box[sd].reduce((x, b) => x + (b[k] as number), 0);
  const pct = (m: number, n: number) => n ? m / n : 0;
  const bench = (sd: 0 | 1) => box[sd].filter(b => !b.starter).reduce((x, b) => x + b.pts, 0);
  const rows: { l: string; v: [number, number]; f: (v: number, sd: 0 | 1) => string; low?: boolean }[] = [
    { l: 'Wurfquote', v: [pct(sum(0, 'fgm'), sum(0, 'fga')), pct(sum(1, 'fgm'), sum(1, 'fga'))], f: (v, sd) => `${Math.round(v * 100)}% (${sum(sd, 'fgm')}/${sum(sd, 'fga')})` },
    { l: 'Dreier', v: [pct(sum(0, 'tpm'), sum(0, 'tpa')), pct(sum(1, 'tpm'), sum(1, 'tpa'))], f: (v, sd) => `${Math.round(v * 100)}% (${sum(sd, 'tpm')}/${sum(sd, 'tpa')})` },
    { l: 'Freiwürfe', v: [pct(sum(0, 'ftm'), sum(0, 'fta')), pct(sum(1, 'ftm'), sum(1, 'fta'))], f: (v, sd) => `${Math.round(v * 100)}% (${sum(sd, 'ftm')}/${sum(sd, 'fta')})` },
    { l: 'Rebounds', v: [sum(0, 'orb') + sum(0, 'drb'), sum(1, 'orb') + sum(1, 'drb')], f: (v, sd) => `${v} (${sum(sd, 'orb')} off.)` },
    { l: 'Assists', v: [sum(0, 'ast'), sum(1, 'ast')], f: v => `${v}` },
    { l: 'Ballverluste', v: [sum(0, 'tov'), sum(1, 'tov')], f: v => `${v}`, low: true },
    { l: 'Steals', v: [sum(0, 'stl'), sum(1, 'stl')], f: v => `${v}` },
    { l: 'Blocks', v: [sum(0, 'blk'), sum(1, 'blk')], f: v => `${v}` },
    { l: 'Bankpunkte', v: [bench(0), bench(1)], f: v => `${v}` },
  ];
  const same = h.colors[0].toLowerCase() === a.colors[0].toLowerCase();
  const col: [string, string] = [h.colors[0], same ? (a.colors[1] ?? '#8a93a6') : a.colors[0]];
  return <Card title="Teamvergleich" right={<span class="small muted">{h.abbr} · {a.abbr}</span>}>
    <div class="tcmp">{rows.map(r => { const tot = r.v[0] + r.v[1] || 1; const win = r.v[0] === r.v[1] ? -1 : (r.v[0] > r.v[1]) !== !!r.low ? 0 : 1; return <div class="tcmp-r">
      <div class="tcmp-v"><span class={`num${win === 0 ? ' win' : ''}`}>{r.f(r.v[0], 0)}</span><span class="tcmp-l">{r.l}</span><span class={`num${win === 1 ? ' win' : ''}`}>{r.f(r.v[1], 1)}</span></div>
      <div class="tcmp-b"><i style={{ width: `${(r.v[0] / tot) * 100}%`, background: col[0], opacity: win === 1 ? 0.45 : 1 }} /><i style={{ width: `${(r.v[1] / tot) * 100}%`, background: col[1], opacity: win === 0 ? 0.45 : 1 }} /></div>
    </div>; })}</div>
  </Card>;
}

function BoxTable({ box }: { box: BoxLine[] }) {
  const tot = box.reduce((t, b) => { for (const k of ['pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'ast', 'stl', 'blk', 'tov', 'pf'] as const) (t as any)[k] = ((t as any)[k] ?? 0) + b[k]; return t; }, {} as Record<string, number>);
  return <div class="tbl-wrap"><table class="tbl">
    <thead><tr><th>Spieler</th><th class="r">Min</th><th class="r">Pkt</th><th class="r">FG</th><th class="r">3P</th><th class="r">FW</th><th class="r">OR</th><th class="r">Reb</th><th class="r">Ast</th><th class="r">Stl</th><th class="r">Blk</th><th class="r">TO</th><th class="r">PF</th><th class="r">+/-</th><th class="r" title="Spielnote 1–10">Note</th></tr></thead>
    <tbody>
      {box.map((b, i) => <tr class={i === 4 ? 'cut' : ''}><td><span class="pos" style={{ marginRight: 6 }}>{b.pos}</span><a href={`#/player/${b.id}`} style={{ color: 'inherit', fontWeight: b.starter ? 700 : 400 }}>{b.name}</a></td>
        {b.sec > 0 ? <>
          <td class="r num">{Math.floor(Math.round(b.sec) / 60)}:{String(Math.round(b.sec) % 60).padStart(2, '0')}</td><td class="r num" style={{ fontWeight: 700 }}>{b.pts}</td>
          <td class="r num">{b.fgm}-{b.fga}</td><td class="r num">{b.tpm}-{b.tpa}</td><td class="r num">{b.ftm}-{b.fta}</td><td class="r num">{b.orb}</td><td class="r num">{b.orb + b.drb}</td>
          <td class="r num">{b.ast}</td><td class="r num">{b.stl}</td><td class="r num">{b.blk}</td><td class="r num">{b.tov}</td><td class="r num">{b.pf}</td><td class={`r num ${b.pm > 0 ? 'good' : b.pm < 0 ? 'bad' : ''}`}>{b.pm > 0 ? '+' : ''}{b.pm}</td><td class="r num" style={{ fontWeight: 700, color: grade(b) !== null ? gradeColor(grade(b)!) : undefined }}>{dec(grade(b), 1)}</td>
        </> : <td colSpan={14} class="dim small">nicht eingesetzt</td>}
      </tr>)}
      <tr><td><b>Team</b></td><td /><td class="r num"><b>{tot.pts}</b></td><td class="r num">{tot.fgm}-{tot.fga}</td><td class="r num">{tot.tpm}-{tot.tpa}</td><td class="r num">{tot.ftm}-{tot.fta}</td><td class="r num">{tot.orb}</td><td class="r num">{tot.orb + tot.drb}</td><td class="r num">{tot.ast}</td><td class="r num">{tot.stl}</td><td class="r num">{tot.blk}</td><td class="r num">{tot.tov}</td><td class="r num">{tot.pf}</td><td /><td /></tr>
      <tr><td class="dim small">Quoten</td><td /><td /><td class="r num small">{pct(tot.fgm, tot.fga)}</td><td class="r num small">{pct(tot.tpm, tot.tpa)}</td><td class="r num small">{pct(tot.ftm, tot.fta)}</td><td colSpan={9} /></tr>
    </tbody>
  </table></div>;
}
const pct = (a: number, b: number) => b ? `${dec((a / b * 100), 1)}%` : '–';

export function ShotChart({ shots, color }: { shots: ShotEvent[]; color: string }) {
  // Halbfeld 15 m x 14 m; Korb bei (0, 1.6)
  const W = 300, H = 280, sx = (x: number) => W / 2 + x * 20, sy = (y: number) => y * 20;
  return <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 360, background: '#c98b4a', borderRadius: 10 }}>
    <rect x="0" y="0" width={W} height={H} fill="url(#wood)" />
    <g stroke="#fff" stroke-width="2" fill="none" opacity=".85">
      <rect x={sx(-2.45)} y={0} width={4.9 * 20} height={5.8 * 20} />
      <circle cx={sx(0)} cy={sy(5.8)} r={1.8 * 20} />
      <path d={`M ${sx(-6.6)} 0 L ${sx(-6.6)} ${sy(2.99)} A ${6.75 * 20} ${6.75 * 20} 0 0 0 ${sx(6.6)} ${sy(2.99)} L ${sx(6.6)} 0`} />
      <circle cx={sx(0)} cy={sy(1.6)} r="7" stroke="#ff7a1a" />
      <line x1={sx(-0.9)} y1={sy(1.2)} x2={sx(0.9)} y2={sy(1.2)} />
    </g>
    {shots.map(sh => sh.made
      ? <circle cx={sx(sh.x)} cy={sy(sh.y)} r="4.5" fill={color} stroke="#fff" stroke-width="1.2" />
      : <g stroke="#3b1d07" stroke-width="2" opacity=".75"><line x1={sx(sh.x) - 3.5} y1={sy(sh.y) - 3.5} x2={sx(sh.x) + 3.5} y2={sy(sh.y) + 3.5} /><line x1={sx(sh.x) + 3.5} y1={sy(sh.y) - 3.5} x2={sx(sh.x) - 3.5} y2={sy(sh.y) + 3.5} /></g>)}
  </svg>;
}

const ZONES: [Zone, string][] = [['rim', 'Am Korb'], ['paint', 'Zone'], ['mid', 'Mitteldistanz'], ['c3', 'Corner-Dreier'], ['ab3', 'Dreier oben']];
/** Ganzes Feld quer: Gast wirft auf den linken Korb, Heim auf den rechten (wie überall: Gast links, Heim rechts). */
export function FullCourtChart({ shots, colors, show }: { shots: ShotEvent[]; colors: [string, string]; show: [boolean, boolean] }) {
  const L = 28, B = 15, k = 20, W = L * k, H = B * k;
  const px = (sh: ShotEvent) => (sh.side === 1 ? sh.y : L - sh.y) * k, py = (sh: ShotEvent) => (B / 2 + (sh.side === 1 ? -sh.x : sh.x)) * k;
  const half = (left: boolean) => { const X = (d: number) => (left ? d : L - d) * k, Y = (d: number) => (B / 2 + d) * k, sw = left ? 1 : 0;
    return <g>
      <rect x={Math.min(X(0), X(5.8))} y={Y(-2.45)} width={5.8 * k} height={4.9 * k} />
      <path d={`M ${X(5.8)} ${Y(-1.8)} A ${1.8 * k} ${1.8 * k} 0 0 ${sw} ${X(5.8)} ${Y(1.8)}`} />
      <path d={`M ${X(0)} ${Y(-6.6)} L ${X(2.99)} ${Y(-6.6)} A ${6.75 * k} ${6.75 * k} 0 0 ${sw} ${X(2.99)} ${Y(6.6)} L ${X(0)} ${Y(6.6)}`} />
      <circle cx={X(1.6)} cy={Y(0)} r="7" stroke="#ff7a1a" />
      <line x1={X(1.2)} y1={Y(-0.9)} x2={X(1.2)} y2={Y(0.9)} />
    </g>; };
  return <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', background: '#c98b4a', borderRadius: 10, display: 'block' }}>
    <g stroke="#fff" stroke-width="2" fill="none" opacity=".85">
      <rect x="1" y="1" width={W - 2} height={H - 2} />
      <line x1={W / 2} y1="0" x2={W / 2} y2={H} /><circle cx={W / 2} cy={H / 2} r={1.8 * k} />
      {half(true)}{half(false)}
    </g>
    {shots.filter(sh => show[sh.side]).map(sh => sh.made
      ? <circle cx={px(sh)} cy={py(sh)} r="5" fill={colors[sh.side]} stroke="#fff" stroke-width="1.3" />
      : <g stroke="#3b1d07" stroke-width="2" opacity=".7"><line x1={px(sh) - 4} y1={py(sh) - 4} x2={px(sh) + 4} y2={py(sh) + 4} /><line x1={px(sh) + 4} y1={py(sh) - 4} x2={px(sh) - 4} y2={py(sh) + 4} /></g>)}
  </svg>;
}

function ShotsTab({ shots, h, a }: { shots: ShotEvent[]; h: Team; a: Team }) {
  const [q, setQ] = useState(0);
  const [pid, setPid] = useState<[string, string]>(['', '']);
  const [side, setSide] = useState<'both' | '0' | '1'>('both');
  const s = useGame();
  const qs = [...new Set(shots.map(x => x.q))].sort((x, y) => x - y);
  const inQ = shots.filter(x => !q || x.q === q);
  const xs = inQ.filter(x => !pid[x.side] || x.pid === pid[x.side]);
  const colA = a.colors[0] === h.colors[0] ? a.colors[1] : a.colors[0];
  return <>
    <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <Seg value={q} onChange={setQ} options={[[0, 'Ganzes Spiel'], ...qs.map(n => [n, n <= 4 ? `Q${n}` : `OT${n - 4}`] as [number, string])]} />
      <div class="spacer" />
      <Seg value={side} onChange={setSide} options={[['both', 'Beide'], ['1', `${a.abbr} (G)`], ['0', `${h.abbr} (H)`]]} />
    </div>
    <Card><FullCourtChart shots={xs} colors={[h.colors[0], colA]} show={[side !== '1', side !== '0']} /></Card>
    <div class="grid g2">{([1, 0] as const).map(sd => { const t = sd ? a : h;
      const mine = inQ.filter(x => x.side === sd);
      const ids = [...new Set(mine.map(x => x.pid))];
      const ys = xs.filter(x => x.side === sd);
      const m = ys.filter(x => x.made).length;
      return <Card title={`${t.name} (${sd ? 'rechter Korb' : 'linker Korb'})`} right={<select value={pid[sd]} onChange={e => { const v = (e.target as HTMLSelectElement).value; setPid(sd ? [pid[0], v] : [v, pid[1]]); }}><option value="">Alle Spieler</option>{ids.map(i => { const p = s.players[i]; return <option value={i}>{p ? `${p.firstName[0]}. ${p.lastName}` : i}</option>; })}</select>}>
        <div class="small muted num" style={{ marginBottom: 6 }}>{m}/{ys.length} Feldwürfe · {ys.length ? Math.round(m / ys.length * 100) : 0} %</div>
        <table class="tbl small"><tbody>{ZONES.map(([z, l]) => { const zs = ys.filter(x => x.zone === z); const zm = zs.filter(x => x.made).length; return zs.length ? <tr><td>{l}</td><td class="r num">{zm}/{zs.length}</td><td class="r num">{Math.round(zm / zs.length * 100)} %</td></tr> : null; })}</tbody></table>
      </Card>; })}</div>
  </>;
}

export function GamePage({ id }: { id: string }) {
  const s = useGame();
  const g = s.games.find(x => x.id === id);
  const st = s.stored[id];
  const [tab, setTab] = useState('box');
  const [filter, setFilter] = useState('all');
  if (!g) return <div class="empty">Spiel nicht (mehr) gespeichert.</div>;
  { const m = s.inbox.find(x => x.action?.route === `#/game/${id}` && !x.read); if (m) m.read = true; }
  const h = s.teams[g.home], a = s.teams[g.away];
  // Fremde Spiele: kompakter Box Score (g.mini), eigene: voller Spielbericht (st)
  const nm = (id: string) => { const p = s.players[id]; return p ? `${p.firstName} ${p.lastName}` : '–'; };
  const box: [BoxLine[], BoxLine[]] | null = st ? st.box : g.mini ? [g.mini[0].map(m => fromMini(m, nm(m[0]))), g.mini[1].map(m => fromMini(m, nm(m[0])))] : null;
  const qs = st?.quarters ?? g.qs;
  return <div class="grid" style={{ gap: 14 }}>
    <Scorebug g={g} />
    <GameMeta g={g} />
    {qs && <div class="card pad0"><table class="tbl qtbl">
      <thead><tr><th style={{ textAlign: 'left' }}>Team</th>{qs[0].map((_, i) => <th>{i < 4 ? `Q${i + 1}` : `OT${i - 3}`}</th>)}<th>Gesamt</th></tr></thead>
      <tbody>{([1, 0] as const).map(side => <tr><td style={{ textAlign: 'left' }}><TeamLink t={side === 0 ? h : a} short /></td>{qs[side].map(q => <td class="num">{q}</td>)}<td class="num"><b>{g.score![side]}</b></td></tr>)}</tbody>
    </table></div>}
    {st && st.pbp.length > 1 && <Card title="Führungsverlauf"><ScoreFlow pbp={st.pbp} home={h} away={a} qSec={s.leagues[g.league]?.ruleset === 'NBA' ? 720 : 600} /></Card>}
    {box && <div class="grid g-key" style={{ gap: 12 }}>
      {<div class="grid" style={{ gap: 12, alignContent: 'start' }}><Card title="Beste Spieler">{([1, 0] as const).map(side => { const T = side === 0 ? h : a; const rows = [...box[side]].filter(b => b.sec > 0).sort((x, y) => ((grade(y) ?? 0) - (grade(x) ?? 0)) || gameScore(y) - gameScore(x)).slice(0, 3); return <div style={{ marginBottom: 10 }}>
        <div class="small muted" style={{ fontWeight: 700, letterSpacing: '.4px', textTransform: 'uppercase', margin: '2px 0 6px' }}>{teamName(T)}</div>
        {rows.map(b => { const n = grade(b); return <a href={`#/player/${b.id}`} class="list-item" style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit', textDecoration: 'none' }}>
          <span class="pos">{b.pos}</span><b class="ell" style={{ flex: 1, minWidth: 0 }}>{b.name}</b>
          <span class="small num muted" style={{ whiteSpace: 'nowrap' }}>{b.pts} P · {b.orb + b.drb} R · {b.ast} A</span>
          <b class="num" style={{ width: 34, textAlign: 'right', color: n !== null ? gradeColor(n) : undefined }}>{dec(n, 1)}</b></a>; })}
      </div>; })}</Card><TeamCompare box={[box[1], box[0]]} h={a} a={h} /></div>}
    </div>}
    {!st && box && <><Card title={`${teamName(a)} (Gast)`}><BoxTable box={box[1]} /></Card><Card title={`${teamName(h)} (Heim)`}><BoxTable box={box[0]} /></Card></>}
    {!st && !box && <div class="card muted">Für dieses Spiel gibt es nur das Ergebnis. {g.top && <div class="small">Beste Spieler: {g.top[0]} · {g.top[1]}</div>}</div>}
    {st && <>
      <div class="row wrap"><Seg value={tab} onChange={setTab} options={[['box', 'Box Score'], ...(g.tac ? [['tac', 'Taktik']] as [string, string][] : []), ['coach', 'Coach-Entscheidungen'], ['pbp', 'Play-by-Play'], ['shots', 'Wurfkarte'], ['2d', '2D-Ansicht']]} /></div>
      {tab === 'box' && <>
        <Card title={`${teamName(a)} (Gast)`}><BoxTable box={st.box[1]} /></Card>
        <Card title={`${teamName(h)} (Heim)`}><BoxTable box={st.box[0]} /></Card>
      </>}
      {tab === 'tac' && g.tac && <div class="grid g2">{([1, 0] as const).map(side => { const T = side === 0 ? h : a; const acts = g.tac!.acts?.[side] ?? {}; const n = Object.values(acts).reduce((x, y) => x + y.n, 0);
        const st0 = g.tac!.start?.[side], en = g.tac!.end?.[side]; const covN = (c?: string) => COVERAGES.find(x => x.id === c)?.name ?? c ?? '–'; const schN = (c?: string) => SCHEMES.find(x => x.id === c)?.name ?? c ?? '–';
        return <Card title={`${T.name}: ${SYSTEMS.find(x => x.id === g.tac!.sys[side])?.name ?? g.tac!.sys[side]}`}>
          <div class="small muted" style={{ marginBottom: 6 }}>Verteidigung: {schN(st0?.defense)}{st0?.defense === 'man' ? `, Pick & Roll: ${covN(st0?.pnrD)}` : ''}{en && st0 && (en.defense !== st0.defense || en.pnrD !== st0.pnrD) ? ` → umgestellt auf ${schN(en.defense)}${en.defense === 'man' ? ` / ${covN(en.pnrD)}` : ''}` : ''}</div>
          {Object.entries(acts).sort((x, y) => y[1].n - x[1].n).map(([k, v]) => <div class="act-row small"><span>{ACT_NAMES[k as keyof typeof ACT_NAMES] ?? k}</span><span class="num r">{v.n}×</span><span class={`num r ${v.pts / v.n >= 1.1 ? 'good' : v.pts / v.n < 0.9 ? 'bad' : ''}`}>{dec((v.pts / v.n), 2)}</span><Bar v={v.n / Math.max(1, n) * 100} max={35} color="var(--accent)" /></div>)}
        </Card>; })}</div>}
      {tab === 'coach' && <Card title="Entscheidungen der Head Coaches">
        {st.coach.length === 0 && <div class="muted">Keine besonderen Entscheidungen.</div>}
        {st.coach.map(c => <div class="list-item"><span style={{ width: 22 }}><Icon n={c.good ? 'ok' : 'close'} class={c.good ? 'good' : 'bad'} /></span><span class="pos" style={{ background: (c.side ? a : h).colors[0], color: contrast((c.side ? a : h).colors[0]) }}>{(c.side ? a : h).abbr}</span><span class="small dim">{c.q <= 4 ? `Q${c.q}` : `OT${c.q - 4}`} {fmtClock(c.t)}</span><span>{c.text}</span></div>)}
      </Card>}
      {tab === 'pbp' && <Card title="Play-by-Play" right={<Seg value={filter} onChange={setFilter} options={[['all', 'Alle'], ['score', 'Körbe'], ['key', 'Highlights']]} />}>
        <div style={{ maxHeight: '65vh', overflow: 'auto' }}>
          {st.pbp.length === 0 && <div class="muted">Für ältere Spiele wird nur der Boxscore gespeichert (Play-by-Play und Wurfkarte für die letzten 12 Spiele).</div>}
          {st.pbp.filter(e => filter === 'all' || (filter === 'score' ? ['make', 'three', 'ft'].includes(e.kind ?? '') : ['three', 'block', 'steal', 'timeout', 'period', 'foulout'].includes(e.kind ?? ''))).map(e => <div class="list-item small">
            <span class="dim num" style={{ width: 70 }}>{e.q <= 4 ? `Q${e.q}` : `OT${e.q - 4}`} {fmtClock(e.t)}</span>
            <span class="num" style={{ width: 60 }}>{e.h}:{e.a}</span>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: (e.side ? a : h).colors[0], flex: 'none' }} />
            <span style={{ fontWeight: e.kind === 'three' || e.kind === 'period' ? 700 : 400 }}>{e.text}</span>
          </div>)}
        </div>
      </Card>}
      {tab === 'shots' && <ShotsTab shots={st.shots} h={h} a={a} />}
      {tab === '2d' && (st.shots.length ? <Court2D g={g} /> : <Card><div class="muted">Die 2D-Ansicht gibt es nur für die letzten 12 Spiele.</div></Card>)}
    </>}
  </div>;
}

export const fmtClock = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
