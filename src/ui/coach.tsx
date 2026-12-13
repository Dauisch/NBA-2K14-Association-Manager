// Trainer und Staff überall anklickbar: Name öffnet eine Karte mit allen Werten.
import { useState } from 'preact/hooks';
import type { Coach } from '../engine/types';
import { useGame } from './store';
import { Modal, RB, Stars, TeamLink } from './components';
import { stars } from '../data/generate';
import { fmtMoney } from '../world/state';

export const ROLE: Record<Coach['role'], string> = { head: 'Head Coach', assistant: 'Co-Trainer', dev: 'Development-Coach', scout: 'Chefscout', medical: 'Physio / Arzt' };
export const STYLE: Record<Coach['style'], string> = { veterans: 'vertraut Veteranen', youth: 'gibt Rookies Chancen', defense: 'defensiv geprägt', offense: 'offensiv geprägt', balanced: 'ausgewogen' };

export function CoachCard({ c }: { c: Coach }) {
  const s = useGame();
  const t = c.teamId ? s.teams[c.teamId] : null;
  const cur = t ? s.leagues[t.leagueId].currency : '$';
  return <div>
    <h2 style={{ margin: '0 0 4px' }}>{c.name}</h2>
    <div class="muted">{ROLE[c.role]} · {STYLE[c.style]} · {c.age} Jahre</div>
    <div class="row" style={{ gap: 10, margin: '12px 0' }}><Stars n={stars(c.rating)} /><span class="small muted">Gesamt <RB v={Math.round(c.rating)} size="sm" /></span></div>
    <dl class="kv">
      <dt>Team</dt><dd>{t ? <TeamLink t={t} /> : 'ohne Verein'}</dd>
      <dt>Taktik</dt><dd><RB v={c.tactical} size="sm" /></dd>
      <dt>Anpassung im Spiel</dt><dd><RB v={c.adjust} size="sm" /></dd>
      <dt>Menschenführung</dt><dd><RB v={c.manMgmt} size="sm" /></dd>
      <dt>Entwicklung</dt><dd><RB v={c.development} size="sm" /></dd>
      {t && <><dt>Gehalt</dt><dd class="num">{fmtMoney(c.salary, cur)} / Saison</dd></>}
      {c.ex && <><dt>Ex-Profi</dt><dd>{c.ex.gp} Spiele, {c.ex.pts} Punkte{c.ex.team && s.teams[c.ex.team] ? <>, zuletzt <TeamLink t={s.teams[c.ex.team]} /></> : null}</dd></>}
    </dl>
  </div>;
}

/** Klickbarer Trainername (öffnet CoachCard im Dialog) */
export function CoachLink({ c, bold }: { c: Coach | null | undefined; bold?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!c) return <>–</>;
  return <>
    <a href="#" role="button" style={{ color: 'inherit', fontWeight: bold ? 700 : undefined }} onClick={e => { e.preventDefault(); setOpen(true); }}>{c.name}</a>
    {open && <Modal onClose={() => setOpen(false)}><CoachCard c={c} /></Modal>}
  </>;
}
