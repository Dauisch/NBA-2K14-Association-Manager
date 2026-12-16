import { useLogo } from './portraits';
import { teamName } from '../world/state';
import { dec } from '../world/format';
import { injuryLabel } from '../world/season';
import type { ComponentChildren } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import type { Player, Team, LeagueId, Pos } from '../engine/types';
import { posRating } from '../engine/ratings';
import { nationalDef } from '../data/national';
import { ratingColor, dayRating } from '../engine/ratings';
import { ovrIn2k } from '../world/write2k';
import { potRange } from '../world/scouting';
import { getState } from './store';
import { NAT_NAMES } from '../data/names';
import type { GameState } from '../world/state';
import { Icon, type IconName } from './icons';

export function RB({ v, size }: { v: number; size?: 'sm' | 'lg' }) {
  return <span class={`rb ${size ?? ''}`} style={{ background: ratingColor(v) }}>{Math.round(v)}</span>;
}

// ---------- Angezeigte Wertung ----------
// In der 2K14-Karriere zeigt die Oberfläche überall die Gesamtwertung wie in NBA 2K14 (Luis 13.12.).
// Die Simulation rechnet intern weiter mit p.ovr; Potenzial und Tagesform werden um denselben Abstand verschoben.
const OV = new Map<string, { k: string; v: number }>();
export function ov(p: Player): number {
  const s = getState();
  if (!s?.ext2k || !p.ext2k) return p.ovr;
  let h = p.ovr + (p.ext2k.fix ? p.ext2k.fix.v * 1000 + p.ext2k.fix.c * 7 : 0); for (const v of Object.values(p.ratings)) h = (h * 31 + v) | 0;
  const k = `${h}`; const c = OV.get(p.id);
  if (c && c.k === k) return c.v;
  const v = ovrIn2k(s, p) ?? p.ovr; OV.set(p.id, { k, v }); return v;
}
/** Abstand angezeigte Wertung − interne OVR */
export const ovOff = (p: Player) => ov(p) - p.ovr;
/** Rating auf einer Position, auf der 2K-Skala: auf der eigenen Position = 2K-OVR, sonst um den internen Positionsunterschied verschoben. */
export const ovAt = (p: Player, pos: Pos) => Math.max(25, Math.min(99, ov(p) + posRating(p.ratings, p.heightCm, pos) - posRating(p.ratings, p.heightCm, p.pos)));
// 2K14: „Heute“ = OVR, die 2K nach dem Export mit Tagesform zeigt (Ratings mit Form verschoben, dann die 2K-Formel)
const DAY = new Map<string, { k: string; v: number }>();
export function dayShown(p: Player): number {
  const s = getState();
  if (!s?.ext2k || !p.ext2k) return Math.max(25, Math.min(99, dayRating(p) + ovOff(p)));
  const k = `${ov(p)}|${dayRating(p)}|${p.ovr}`; const c = DAY.get(p.id);
  if (c && c.k === k) return c.v;
  const v = ovrIn2k(s, p, true) ?? ov(p); DAY.set(p.id, { k, v }); return v;
}
export function potShown(s: GameState, p: Player): [number, number] {
  const [lo, hi] = potRange(s, p); const d = ovOff(p);
  return [Math.min(99, lo + d), Math.min(99, hi + d)];
}

export function DayRB({ p }: { p: Player }) {
  const d = dayShown(p);
  const diff = d - ov(p);
  return <span class="row" style={{ gap: 4, display: 'inline-flex' }} title={`Tagesrating (Moral, Form, Fitness${p.cy ? ", Vertragsjahr +1" : ""})`}>
    <RB v={d} size="sm" />
    {diff !== 0 && <span class={`small ${diff > 0 ? 'good' : 'bad'}`}>{diff > 0 ? '▲' : '▼'}{Math.abs(diff)}</span>}
  </span>;
}

const SHIELD = 'M6 5H94V50C94 79 73 97 50 106C27 97 6 79 6 50Z';
const crestHash = (x: string) => { let h = 2166136261; for (const c of x) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
/** Vereinswappen: Schild in Vereinsfarben mit einem von fünf heraldischen Mustern (aus der Team-ID abgeleitet) und dem Kürzel */
export function TeamBadge({ t, size = 34 }: { t: Team; size?: number }) {
  const [c1, c2] = t.colors;
  const v = crestHash(t.id) % 5;
  const fg = contrast(c1);
  const small = size < 26;
  const logo = useLogo(t.abbr);
  if (logo) return <img class="tb logo" src={logo} width={size} height={size} alt={teamName(t)} />;
  return <svg class="tb" width={size * 0.92} height={size} viewBox="0 0 100 110" role="img" aria-label={`${teamName(t)}`}>
    <defs><clipPath id={`cr-${t.id}`}><path d={SHIELD} /></clipPath></defs>
    <path d={SHIELD} fill={c1} />
    <g clip-path={`url(#cr-${t.id})`} fill={c2}>
      {v === 0 && <rect x="0" y="0" width="100" height="22" />}
      {v === 1 && <path d="M0 80L50 62L100 80V110H0Z" />}
      {v === 2 && <><rect x="6" y="0" width="12" height="110" /><rect x="82" y="0" width="12" height="110" /></>}
      {v === 3 && <path d="M0 0H30L0 30Z M100 0H70L100 30Z" />}
      {v === 4 && <path d={SHIELD} fill="none" stroke={c2} stroke-width="16" />}
    </g>
    <path d={SHIELD} fill="none" stroke={c2} stroke-width="5" />
    <path d={SHIELD} fill="none" stroke="#0007" stroke-width="1.5" />
    {!small && <text x="50" y={v === 1 ? 52 : 60} text-anchor="middle" dominant-baseline="middle" fill={fg} font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" font-size={t.abbr.length > 3 ? 26 : 32} letter-spacing="1">{t.abbr}</text>}
  </svg>;
}

export function contrast(hex: string): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111' : '#fff';
}

export function TeamLink({ t, short }: { t: Team; short?: boolean }) {
  return <a href={`#/team/${t.id}`} class="row tlink" style={{ display: 'inline-flex', gap: 8, color: 'inherit', minWidth: 0, maxWidth: '100%' }}>
    <TeamBadge t={t} size={26} /><span class="ell">{short ? t.abbr : `${teamName(t)}`}</span>
  </a>;
}

export function Flag({ nat }: { nat: string }) { if (!nat || nat === 'XX') return null; return <span class="nat" title={NAT_NAMES[nat] ?? nat}>{nat}</span>; }

export function PlayerLink({ p }: { p: Player }) {
  return <a href={`#/player/${p.id}`} style={{ color: 'inherit' }}>{p.firstName} {p.lastName}</a>;
}

export function Stars({ n, max = 5 }: { n: number; max?: number }) {
  return <span class="stars">{Array.from({ length: max }, (_, i) => <span class={i < n ? '' : 'off'}>★</span>)}</span>;
}

export function Bar({ v, max = 100, color }: { v: number; max?: number; color?: string }) {
  return <div class="bar"><i style={{ width: `${Math.max(0, Math.min(100, (v / max) * 100))}%`, background: color ?? ratingColor(v) }} /></div>;
}

export function Card({ title, icon, children, right, class: cls }: { title?: string; icon?: string; children: ComponentChildren; right?: ComponentChildren; class?: string }) {
  return <section class={`card ${cls ?? ''}`}>
    {(title || right) && <div class="card-h">{title && <h3>{icon && <Icon e={icon} size={14} />}{title}</h3>}<div class="spacer" />{right}</div>}
    {children}
  </section>;
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div class="seg">{options.map(([v, l]) => <button class={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

const CORE: LeagueId[] = ['NBA', 'EL', 'BBL'];
const CORE_NAME: Record<string, string> = { NBA: 'NBA', EL: 'EuroLeague', BBL: 'BBL' };
/** Liga-Auswahl: NBA/EuroLeague/BBL (+ eigene nationale Liga) als Knöpfe, alle übrigen Ligen im Menü */
export function LeaguePicker({ s, value, onChange }: { s: GameState; value: string; onChange: (v: LeagueId) => void }) {
  const dom = s.teams[s.userTeamId]?.domestic;
  const quick = [...CORE, ...(dom && !CORE.includes(dom) ? [dom] : [])].filter(id => s.leagues[id]);
  const more = Object.values(s.leagues).filter(l => !quick.includes(l.id));
  const inMore = more.some(l => l.id === value);
  return <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
    <Seg value={inMore ? ('' as LeagueId) : (value as LeagueId)} onChange={onChange} options={quick.map(id => [id, CORE_NAME[id] ?? s.leagues[id].name] as [LeagueId, string])} />
    {more.length > 0 && <select value={inMore ? value : ''} onChange={e => { const v = (e.target as HTMLSelectElement).value; if (v) onChange(v as LeagueId); }} style={{ maxWidth: 220, fontWeight: inMore ? 700 : 400 }}>
      <option value="">{inMore ? '' : 'Weitere Ligen …'}</option>
      {more.map(l => <option value={l.id}>{l.name}</option>)}
    </select>}
  </div>;
}

export function Modal({ children, onClose, wide }: { children: ComponentChildren; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  return <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}><div class={wide ? 'modal wide' : 'modal'}><button class="modal-x" title="Schließen (Esc)" aria-label="Schließen" onClick={onClose}><Icon n="close" size={18} /></button>{children}</div></div>;
}

export interface Col<T> { key: string; label: string; get: (r: T) => number | string; render?: (r: T) => ComponentChildren; align?: 'r' | 'c'; title?: string; hide?: boolean }

/** Sortierbare Tabelle. */
export function Table<T>({ rows, cols, initial, rowClass, limit }: { rows: T[]; cols: Col<T>[]; initial?: [string, 1 | -1]; rowClass?: (r: T) => string; limit?: number }) {
  const [sort, setSort] = useState<[string, 1 | -1] | null>(initial ?? null);
  const [more, setMore] = useState(false);
  let data = rows;
  if (sort) {
    const c = cols.find(c => c.key === sort[0]);
    if (c) data = [...rows].sort((a, b) => { const x = c.get(a), y = c.get(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sort[1]; });
  }
  const total = data.length;
  if (limit && !more) data = data.slice(0, limit);
  const vis = cols.filter(c => !c.hide);
  return <div class="tbl-wrap"><table class="tbl">
    <thead><tr>{vis.map(c => <th class={`${c.align ?? ''} ${sort?.[0] === c.key ? 'sorted' : ''}`} title={c.title}
      onClick={() => setSort(sort?.[0] === c.key ? [c.key, (sort[1] * -1) as 1 | -1] : [c.key, typeof c.get(rows[0] as T) === 'number' ? -1 : 1])}>{c.label}{sort?.[0] === c.key ? (sort[1] > 0 ? ' ▲' : ' ▼') : ''}</th>)}</tr></thead>
    <tbody>{data.map(r => <tr class={rowClass?.(r) ?? ''}>{vis.map(c => <td class={c.align ?? ''}>{c.render ? c.render(r) : c.get(r)}</td>)}</tr>)}</tbody>
  </table>{limit && !more && total > limit && <div style={{ padding: 10, textAlign: 'center' }}><button class="btn sm" onClick={() => setMore(true)}>Alle {total} anzeigen</button></div>}</div>;
}

export function Empty({ children }: { children: ComponentChildren }) { return <div class="empty">{children}</div>; }

export function Fitness({ p }: { p: Player }) {
  if (p.injury && p.injury.daysOut > 0) return <span class="pill bad" title={`${injuryLabel(p.injury)}, noch ca. ${Math.ceil(p.injury.daysOut)} Tage`}><Icon e="✚" /> {Math.ceil(p.injury.daysOut)}T</span>;
  const c = p.fitness >= 90 ? 'var(--good)' : p.fitness >= 75 ? 'var(--warn)' : 'var(--bad)';
  return <span class="num" style={{ color: c }}>{Math.round(p.fitness)}%</span>;
}

export function Morale({ p }: { p: Player }) {
  const m = p.morale;
  const [e, t] = m >= 80 ? ['laugh', 'Super'] : m >= 62 ? ['smile', 'Gut'] : m >= 45 ? ['meh', 'Okay'] : m >= 28 ? ['frown', 'Schlecht'] : ['angry', 'Sehr schlecht'];
  return <Icon n={e as IconName} size={16} class={`mood mood-${e}`} title={`Moral: ${t} (${Math.round(m)})`} />;
}

export function FormArrow({ p }: { p: Player }) {
  const f = p.form;
  if (f >= 2) return <span class="good" title="Form: sehr gut">⇈</span>;
  if (f >= 1) return <span class="good" title="Form: gut">↑</span>;
  if (f <= -2) return <span class="bad" title="Form: sehr schlecht">⇊</span>;
  if (f <= -1) return <span class="bad" title="Form: schlecht">↓</span>;
  return <span class="dim" title="Form: normal">→</span>;
}

export function age(s: GameState, p: Player) { return s.season - p.born; }

export function heightStr(cm: number) { return `${dec((cm / 100), 2).replace('.', ',')} m`; }

let toastTimer: number | undefined;
export function toast(text: string) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = text; el.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el!.style.display = 'none'; }, 2600) as unknown as number;
}
