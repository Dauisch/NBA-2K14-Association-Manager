import { ov } from './components';
import { teamName } from '../world/state';
// Globale Suche (wie in FM26): Spieler, Teams und Seiten. Öffnen mit Strg+K, „/“ oder dem Suchfeld in der Kopfleiste.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useGame, go } from './store';
import { TeamBadge, RB } from './components';
import { Icon, clean } from './icons';
import { SECTIONS } from './pages/help';

const SUBPAGES: [string, string][] = [['tactics/lineup', 'Aufstellung'], ['tactics/lineup', 'Closing Lineup'], ['tactics/system', 'Spielsystem'], ['tactics/system', 'Verteidigung'], ['tactics/system', 'Taktik-Vorlagen'], ['tactics/roles', 'Spieler-Anweisungen'], ['tactics/roles', 'Load Management'], ['tactics/report', 'Taktik-Auswertung']];
export type NavEntry = [string, string, string, string?];
const fold = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

interface Hit { kind: 'page' | 'team' | 'player' | 'help' | 'msg'; id: string; route: string; label: string; sub: string; score: number }

export function SearchBox({ nav, onClose }: { nav: NavEntry[]; onClose: () => void }) {
  const s = useGame();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => { inp.current?.focus(); }, []);
  const hits = useMemo<Hit[]>(() => {
    const t = fold(q.trim()); if (!t) return [];
    const sc = (name: string) => { const f = fold(name); if (f === t) return 100; if (f.startsWith(t)) return 80; if (f.split(/[\s-]/).some(w => w.startsWith(t))) return 60; return f.includes(t) ? 30 : 0; };
    const out: Hit[] = [];
    for (const [p, , l] of nav) { const v = sc(l); if (v) out.push({ kind: 'page', id: p, route: `/${p}`, label: l, sub: 'Seite', score: v + 5 }); }
    for (const [p, l] of SUBPAGES) { const v = sc(l); if (v) out.push({ kind: 'page', id: p, route: `/${p}`, label: l, sub: 'Taktik', score: v + 3 }); }
    for (const tm of Object.values(s.teams)) { if (!s.leagues[tm.leagueId]) continue; const v = Math.max(sc(`${teamName(tm)}`), sc(tm.name), sc(tm.abbr)); if (v) out.push({ kind: 'team', id: tm.id, route: `/team/${tm.id}`, label: `${teamName(tm)}`, sub: s.leagues[tm.leagueId].name, score: v + (tm.id === s.userTeamId ? 10 : 0) }); }
    if (t.length >= 2) for (const p of Object.values(s.players)) {
      if (p.retired) continue;
      const v = Math.max(sc(`${p.firstName} ${p.lastName}`), sc(p.lastName));
      if (v) { const tm = p.teamId ? s.teams[p.teamId] : null; out.push({ kind: 'player', id: p.id, route: `/player/${p.id}`, label: `${p.firstName} ${p.lastName}`, sub: `${p.pos} · ${s.season - p.born} J. · ${tm ? `${teamName(tm)}` : 'vereinslos'}`, score: v + p.ovr / 10 }); }
    }
    if (t.length >= 3) {
      for (const [, title, items] of SECTIONS) for (const [k, v] of items) { const v1 = sc(k); const v2 = fold(v).includes(t) ? 15 : 0; if (v1 || v2) out.push({ kind: 'help', id: k, route: `/help/${encodeURIComponent(k)}`, label: k, sub: `Hilfe · ${title}`, score: Math.max(v1 - 20, v2) }); }
      for (const m of s.inbox) { const v = sc(clean(m.subject)); if (v) out.push({ kind: 'msg', id: m.id, route: `/inbox/${m.id}`, label: clean(m.subject), sub: `${m.from} · ${m.date}`, score: v - 25 }); }
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 14);
  }, [q]);
  const open = (h?: Hit) => { if (!h) return; onClose(); go(h.route); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setI(x => Math.min(hits.length - 1, x + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setI(x => Math.max(0, x - 1)); }
    else if (e.key === 'Enter') open(hits[i]);
    else if (e.key === 'Escape') onClose();
  };
  return <div class="modal-bg search-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="search" role="dialog" aria-label="Suche">
      <div class="search-in"><Icon n="search" size={18} /><input ref={inp} type="text" placeholder="Spieler, Teams, Seiten, Nachrichten oder Hilfe suchen …" value={q} onInput={e => { setQ((e.target as HTMLInputElement).value); setI(0); }} onKeyDown={key} /><kbd>Esc</kbd></div>
      {q.trim() && <div class="search-res">
        {hits.length === 0 && <div class="empty small">Nichts gefunden.</div>}
        {hits.map((h, k) => <button class={`search-hit ${k === i ? 'on' : ''}`} onMouseEnter={() => setI(k)} onClick={() => open(h)}>
          <span class="search-ic">{h.kind === 'team' ? <TeamBadge t={s.teams[h.id]} size={26} /> : h.kind === 'player' ? <RB v={ov(s.players[h.id])} size="sm" /> : h.kind === 'help' ? <Icon n="help" size={18} /> : h.kind === 'msg' ? <Icon n="mail" size={18} /> : <Icon e={nav.find(n => n[0] === h.id)?.[1] ?? '📄'} size={18} />}</span>
          <span class="ell" style={{ flex: 1 }}><b>{h.label}</b><span class="small muted"> {h.sub}</span></span>
          <span class="small dim">{({ page: 'Seite', team: 'Team', player: 'Spieler', help: 'Hilfe', msg: 'Nachricht' })[h.kind]}</span>
        </button>)}
      </div>}
      {!q.trim() && <div class="small muted" style={{ padding: '10px 16px 14px' }}>Tipp: <kbd>Strg</kbd> + <kbd>K</kbd> oder <kbd>/</kbd> öffnet die Suche überall. Pfeiltasten und Enter zum Öffnen.</div>}
    </div>
  </div>;
}
