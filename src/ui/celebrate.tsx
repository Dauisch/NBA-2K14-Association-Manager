// Feier nach gewonnenen Playoff-Serien, Conference-Titel und Meisterschaft (eigener Pokal als SVG, kein Liga-Logo).
import { useGame, commit } from './store';
import { Modal, TeamBadge } from './components';
import { Face } from './portraits';
import { teamName } from '../world/state';

export function Trophy({ size = 160, kind = 'title' }: { size?: number; kind?: 'series' | 'conf' | 'title' }) {
  const gold = kind === 'series' ? ['#d9dde5', '#8a93a3'] : ['#ffe08a', '#b8860b'];
  return <svg width={size} height={size * 1.25} viewBox="0 0 100 125" aria-hidden="true">
    <defs>
      <linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color={gold[1]} /><stop offset=".45" stop-color={gold[0]} /><stop offset="1" stop-color={gold[1]} /></linearGradient>
    </defs>
    {/* Henkel */}
    <path d="M22 22 C4 22 4 52 30 56" fill="none" stroke="url(#tg)" stroke-width="5" />
    <path d="M78 22 C96 22 96 52 70 56" fill="none" stroke="url(#tg)" stroke-width="5" />
    {/* Schale */}
    <path d="M20 14 H80 C80 52 66 66 50 68 C34 66 20 52 20 14 Z" fill="url(#tg)" />
    <ellipse cx="50" cy="14" rx="30" ry="4" fill={gold[0]} opacity=".9" />
    {/* Ball als Emblem */}
    <circle cx="50" cy="36" r="10" fill="#e8772e" stroke="#7a3410" stroke-width="1.2" />
    <path d="M40 36 H60 M50 26 V46 M43 29 C47 33 47 39 43 43 M57 29 C53 33 53 39 57 43" fill="none" stroke="#7a3410" stroke-width="1.1" />
    {/* Fuß */}
    <rect x="45" y="68" width="10" height="20" fill="url(#tg)" />
    <path d="M32 88 H68 L72 100 H28 Z" fill="url(#tg)" />
    <rect x="24" y="100" width="52" height="14" rx="2" fill="#2a2633" stroke={gold[1]} stroke-width="1.5" />
    {kind !== 'series' && <rect x="36" y="104" width="28" height="6" rx="1" fill={gold[1]} opacity=".8" />}
  </svg>;
}

export function Celebrate() {
  const s = useGame();
  const c = s.celebrate;
  if (!c || c.season !== s.season) return null;
  const team = s.teams[c.team], opp = s.teams[c.opp];
  const mvp = c.mvp ? s.players[c.mvp.id] : undefined;
  const close = () => { s.celebrate = null; commit(); };
  const big = c.kind !== 'series';
  return <Modal onClose={close}>
    <div class={`celebrate ${c.kind}`}>
      {big && <div class="confetti" aria-hidden="true">{Array.from({ length: 36 }, (_, i) => <i style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 0.25}s`, background: i % 3 === 0 ? team.colors[0] : i % 3 === 1 ? team.colors[1] : '#ffe08a' }} />)}</div>}
      <Trophy kind={c.kind} size={big ? 150 : 96} />
      <div class="small muted" style={{ letterSpacing: '.08em', textTransform: 'uppercase' }}>{c.kind === 'title' ? 'Meister' : c.kind === 'conf' ? 'Conference-Titel' : 'Playoffs'}</div>
      <h2 style={{ margin: '2px 0 6px' }}>{c.label}</h2>
      <div class="row" style={{ gap: 10, justifyContent: 'center', alignItems: 'center' }}>
        <TeamBadge t={team} size={34} /><b class="num" style={{ fontSize: 22 }}>{c.score}</b><span class="muted">gegen</span><a href={`#/team/${opp.id}`} onClick={close} class="row" style={{ gap: 6, color: 'inherit' }}><TeamBadge t={opp} size={28} />{teamName(opp)}</a>
      </div>
      {mvp && <a class="row celebrate-mvp" href={`#/player/${mvp.id}`} onClick={close}>
        <Face p={mvp} colors={team.colors} size={64} />
        <div style={{ textAlign: 'left' }}><div class="small muted">{c.kind === 'title' ? 'Finals-MVP' : 'Bester Spieler der Serie'}</div><b>{mvp.firstName} {mvp.lastName}</b>{c.mvp!.line && <div class="small muted">{c.mvp!.line}</div>}</div>
      </a>}
      <div class="row" style={{ gap: 8, justifyContent: 'center', marginTop: 14 }}>
        {c.kind === 'title' && <a class="btn" href={`#/team/${team.id}`} onClick={close}>Vereinsgeschichte</a>}
        <button class="btn primary" onClick={close}>{c.kind === 'title' ? 'Feiern' : 'Weiter'}</button>
      </div>
    </div>
  </Modal>;
}
