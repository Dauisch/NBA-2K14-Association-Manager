import { Export2kDialog } from './export2k';
import { Celebrate } from './celebrate';
import { SyncDialog } from './syncdialog';
import { Play2kPage } from './pages/play2k';
import { restorePortraits, usePortraitStatus, logoColors } from './portraits';
import { teamName } from '../world/state';
import { useEffect, useState } from 'preact/hooks';
import { OvrListDialog } from './ovrfix';
import { Sync2kBanner } from './sync2k-banner';
import { useGame, useRoute, getState, lastSaveId, loadGame, commit, go, canGoBack, goBack, saveGame, setState } from './store';
import { livePending } from './pages/live';
import { nextUserGame } from '../world/season';
import { runSim, continueLabel, isRunning, lastStop, type RunMode } from './runner';
import { Modal, TeamBadge, toast, contrast } from './components';
import { fmtDate } from '../world/state';
import type { Game } from '../world/state';
import { standings } from '../world/season';
import { StartPage } from './pages/start';
import { Dashboard } from './pages/dashboard';
import { RosterPage } from './pages/roster';
import { PlayerPage } from './pages/player';
import { GamePage, ResultCard } from './pages/game';
import { SchedulePage } from './pages/schedule';
import { StandingsPage } from './pages/standings';
import { TeamPage } from './pages/team';
import { TacticsPage } from './pages/tactics';
import { TrainingPage } from './pages/training';
import { MarketPage } from './pages/market';
import { ContractsPage } from './pages/contracts';
import { ScoutingPage } from './pages/scouting';
import { StaffPage } from './pages/staff';
import { FinancesPage } from './pages/finances';
import { CampusPage } from './pages/campus';
import { InboxPage } from './pages/inbox';
import { StatsPage } from './pages/stats';
import { ChatPage } from './pages/chat';
import { SettingsPage } from './pages/settings';
import { OffseasonPage } from './pages/offseason';
import { EditorPage } from './pages/editor';
import { ComparePage } from './pages/compare';
import { PreviewPage } from './pages/preview';
import { LivePage } from './pages/live';
import { PressPage } from './pages/press';
import { DeadlinePage } from './pages/deadline';
import { MedicalPage } from './pages/medical';
import { FantasyPage } from './pages/fantasy';
import { fantasyActive } from '../world/fantasy';
import { BoardPage } from './pages/board';
import { HistoryPage } from './pages/history';
import { HelpPage } from './pages/help';
import { Icon } from './icons';

import { SearchBox } from './search';
const NAV: [string, string, string, string?][] = [
  ['', '🏠', 'Übersicht'], ['inbox', '✉️', 'Posteingang'], ['roster', '👥', 'Kader'], ['tactics', '📋', 'Taktik'], ['training', '🏋️', 'Training'],
  ['schedule', '📅', 'Spielplan'], ['standings', '🏆', 'Tabelle'], ['stats', '📊', 'Statistiken'], ['press', '🎤', 'Presse & Fans'], ['history', '📜', 'Historie'],
  ['market', '🔄', 'Trades', 'Markt'], ['contracts', '✍️', 'Verträge'], ['chat', '💬', 'Gespräche'], ['scouting', '🔭', 'Scouting & Jugend'], ['staff', '🧑‍💼', 'Staff'], ['medical', '🩺', 'Medizin'], ['finances', '💰', 'Finanzen'], ['campus', '🏟️', 'Campus'], ['board', '🏛️', 'Vorstand'],
  ['editor', '🛠️', 'Editor'], ['help', '❓', 'Hilfe'], ['settings', '⚙️', 'Einstellungen'],
];

export function App() {
  const [booted, setBooted] = useState(false);
  useEffect(() => {
    (async () => {
      restorePortraits();
      const id = await lastSaveId();
      if (id && location.hash !== '#/new') await loadGame(id);
      setBooted(true);
    })();
  }, []);
  const s = useGame();
  const route = useRoute();
  if (!booted) return <div class="empty">Lade…</div>;
  if (!s || route[0] === 'new' || route[0] === 'load') return <StartPage />;
  return <Shell route={route} />;
}

function Shell({ route }: { route: string[] }) {
  const s = useGame();
  const team = s.teams[s.userTeamId];
  const [result, setResult] = useState<Game | null>(null);
  const [busy, setBusy] = useState('');
  const [menu, setMenu] = useState(false);
  const [ask, setAsk] = useState<Game | null>(null);
  const [remember, setRemember] = useState(false);
  const [search, setSearch] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [ovrOpen, setOvrOpen] = useState(false);
  const [packOpen, setPackOpen] = useState(false);
  const [moreNav, setMoreNav] = useState(false);
  // ⋯-Menü schließt beim Tippen irgendwo anders und beim Seitenwechsel
  useEffect(() => { if (!menu) return; const f = () => setMenu(false); document.addEventListener('click', f); return () => document.removeEventListener('click', f); }, [menu]);
  useEffect(() => setMenu(false), [route.join('/')]);
  // Echte Teamfarben aus den Logos des Mod-Ordners übernehmen (nur 2K14-Welt)
  const pst = usePortraitStatus().status;
  useEffect(() => {
    if (!s.ext2k) return;
    const ts = Object.values(s.teams);
    logoColors(ts.map(t => t.abbr)).then(cs => {
      let changed = false;
      for (const t of ts) { const c = cs[t.abbr]; if (c && (t.colors[0] !== c[0] || t.colors[1] !== c[1])) { t.colors = [c[0], c[1]]; changed = true; } }
      if (changed) commit();
    });
  }, [pst, s.saveId]);
  // Einstellungen öffnen als Pop-up über der aktuellen Seite
  useEffect(() => { if (route[0] === 'settings') { setSettingsOpen(true); if (canGoBack()) goBack(); else go('/'); } }, [route[0]]);
  useEffect(() => {
    const tc = team.colors[0] === '#111111' || team.colors[0] === '#000000' ? team.colors[1] : team.colors[0];
    document.documentElement.style.setProperty('--team', tc);
    document.documentElement.style.setProperty('--team-fg', contrast(tc));
    document.documentElement.style.setProperty('--team2', team.colors[1]);
  }, [team.id]);
  // Tastaturkürzel: Leertaste = Weiter
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); setSearch(true); return; }
      if (e.code === 'Space' && !location.hash.startsWith('#/live/') && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) { e.preventDefault(); doRun('next'); }
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const st = standings(s, team.leagueId);
  const me = st.find(r => r.team.id === team.id);
  const dom = team.domestic ? standings(s, team.domestic).find(r => r.team.id === team.id) : undefined;
  const pins = s.settings.pins ?? [];
  const here = location.hash || '#/';
  const pinned = pins.some(p => p.hash === here);
  function togglePin() {
    if (pinned) s.settings.pins = pins.filter(p => p.hash !== here);
    else {
      if (pins.length >= 8) { toast('Höchstens 8 Schnellzugriffe. Entferne erst einen.'); return; }
      const h1 = document.querySelector('main h1')?.textContent?.trim() || NAV.find(([p]) => p === page)?.[2] || 'Seite';
      s.settings.pins = [...pins, { hash: here, label: h1.slice(0, 28) }];
    }
    commit();
  }
  const unread = s.inbox.filter(m => !m.read).length;
  const cl = continueLabel();

  async function doRun(mode: RunMode, quick = false) {
    if (isRunning()) return;
    if (route[0] === 'live') { toast('Erst das Live-Spiel beenden (oder „Zu Ende simulieren“).'); return; }
    setMenu(false);
    const lp = livePending(s);
    if (lp) { toast('Dein Spiel läuft noch: zurück ins Spiel.'); go(`/live/${lp}`); return; }
    if (mode === 'next' && !quick && s.phase !== 'offseason' && !s.fired) {
      const ng = nextUserGame(s); const sm = s.settings.simMode ?? 'ask';
      if (ng && sm !== 'quick') {
        // Erst die Tage bis zum Spieltag durchgehen (hält bei neuen Nachrichten an), dann fragen
        if (ng.day > s.day) { setBusy('…'); await runSim('next', t => setBusy(t), true); setBusy(''); if (lastStop) { toast(`Angehalten: ${lastStop}`); return; } }
        const today = nextUserGame(s); if (!today || today.day > s.day) return;
        if (sm === 'ask') { setAsk(today); return; } go(`/live/${today.id}${sm === 'quarter' ? '/q' : ''}`); return;
      }
    }
    setBusy('…');
    const g = await runSim(mode, t => setBusy(t));
    setBusy('');
    if (g && (mode === 'next' || mode === 'day')) { setResult(g); const m = s.inbox.find(x => x.action?.route === `#/game/${g.id}`); if (m) m.read = true; }
    if (lastStop) toast(`Angehalten: ${lastStop}`);
  }

  const page = fantasyActive(s) && !['player', 'help', 'settings', 'compare', 'fantasy'].includes(route[0] ?? '') ? 'fantasy' : route[0] ?? '';
  let content;
  switch (page) {
    case 'fantasy': content = <FantasyPage />; break;
    case '': content = <Dashboard />; break;
    case 'roster': content = <RosterPage />; break;
    case 'player': content = <PlayerPage id={route[1]} tab={route[2]} />; break;
    case 'game': content = <GamePage id={route[1]} />; break;
    case 'play2k': content = <Play2kPage key={route[1]} id={route[1]} />; break;
    case 'live': content = <LivePage key={route[1]} id={route[1]} quarter={route[2] === 'q'} />; break;
    case 'schedule': content = <SchedulePage />; break;
    case 'standings': content = <StandingsPage league={route[1]} />; break;
    case 'team': content = <TeamPage id={route[1]} />; break;
    case 'tactics': content = <TacticsPage key={route[1] ?? ''} tab={route[1]} />; break;
    case 'training': content = <TrainingPage />; break;
    case 'market': content = <MarketPage tab={route[1]} arg={route[2]} />; break;
    case 'contracts': content = <ContractsPage />; break;
    case 'scouting': content = <ScoutingPage tab={route[1]} />; break;
    case 'staff': content = <StaffPage />; break;
    case 'finances': content = <FinancesPage />; break;
    case 'campus': content = <CampusPage />; break;
    case 'press': content = <PressPage />; break;
    case 'deadline': content = <DeadlinePage />; break;
    case 'medical': content = <MedicalPage />; break;
    case 'board': content = <BoardPage />; break;
    case 'inbox': content = <InboxPage key={route[1]} id={route[1]} />; break;
    case 'stats': content = <StatsPage league={route[1]} />; break;
    case 'chat': content = <ChatPage id={route[1]} />; break;
    case 'settings': content = <SettingsPage />; break;
    case 'help': content = <HelpPage key={route[1]} topic={route[1]} />; break;
    case 'offseason': content = <OffseasonPage />; break;
    case 'editor': content = <EditorPage id={route[1]} />; break;
    case 'history': content = <HistoryPage key={route[1]} tab={route[1]} />; break;
    case 'preview': content = <PreviewPage />; break;
    case 'compare': content = <ComparePage a={route[1]} b={route[2]} />; break;
    case 'menu': content = <div class="grid g3">{NAV.map(([p, i, l]) => <a class="tile" href={`#/${p}`}><Icon e={i} size={24} /><b>{l}</b></a>)}</div>; break;
    default: content = <Dashboard />;
  }

  return <div class="shell">
    <header class="topbar">
      {canGoBack() && <button class="btn ghost back-btn" title="Zurück, wo du vorher warst" onClick={goBack} aria-label="Zurück"><Icon n="back" size={20} /></button>}
      <a href="#/" class="row" style={{ color: 'inherit', gap: 10 }}>
        <TeamBadge t={team} size={40} />
        <div>
          <div class="team-name">{teamName(team)}</div>
          <div class="rec small">{me ? `${me.w}–${me.l}` : ''} <span class="hide-s muted">· {s.leagues[team.leagueId].name}</span>{dom && <> <span class="show-s muted">{team.leagueId}</span> · {dom.w}–{dom.l} <span class="hide-s muted">{s.leagues[team.domestic!].name}</span><span class="show-s muted">{team.domestic}</span></>} <span class="hide-s muted">· Saison {s.season - 1}/{String(s.season).slice(2)}</span></div>
        </div>
      </a>
      <button class="search-btn search-wide" onClick={() => setSearch(true)} title="Suchen (Strg+K)"><Icon n="search" size={16} /><span class="hide-s">Spieler, Teams, Seiten suchen …</span><kbd class="hide-s">Strg K</kbd></button>
      <button class={`btn ghost pin-btn hide-s${pinned ? ' on' : ''}`} onClick={togglePin} title={pinned ? 'Aus Schnellzugriff entfernen' : 'Diese Seite als Schnellzugriff merken'} aria-label="Schnellzugriff"><Icon n="star" size={18} /></button>
      <a class="date-chip hide-s" href="#/schedule" title="Zum Spielplan"><Icon e="📅" /> {fmtDate(s, s.day)}</a>
      <div style={{ position: 'relative' }} class="row">
        <button class="continue" disabled={!!busy} onClick={() => doRun('next')} title="Weiter (Leertaste)">
          <div><div>{busy ? 'Simuliere…' : cl.title}</div><small>{busy || cl.sub}</small></div><span class="arrow"><Icon e="▶" /></span>
        </button>
        <button class="btn more-btn" onClick={e => { e.stopPropagation(); setMenu(!menu); }} title="Mehr Optionen" aria-label="Mehr Optionen"><Icon n="more" size={18} /></button>
        {menu && <div class="card" onClick={e => e.stopPropagation()} style={{ position: 'absolute', right: 0, top: 56, zIndex: 50, width: 230, padding: 8 }}>
          {([['day', 'Einen Tag'], ['week', 'Eine Woche'], ['month', 'Einen Monat'], ['season', 'Bis Saisonende']] as [RunMode, string][]).map(([m, l]) =>
            <button class="btn ghost" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => doRun(m)}><Icon e="⏩" /> {l}</button>)}
          <div style={{ borderTop: '1px solid var(--line)', margin: '6px 0' }} />
          {s.ext2k && (() => { const ng = nextUserGame(s); return ng && <button class="btn ghost" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => { setMenu(false); go(`/play2k/${ng.id}`); }}><Icon n="ball" /> Nächstes Spiel in 2K14</button>; })()}
          {s.ext2k && <button class="btn ghost" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => { setMenu(false); setExportOpen(true); }}><Icon n="download" /> Nach 2K14 übertragen</button>}
          <button class="btn ghost" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => { setMenu(false); setPackOpen(true); }}><Icon n="upload" /> Auf anderes Gerät (iPad)</button>
          <button class="btn ghost" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => { setMenu(false); setSettingsOpen(true); }}><Icon n="settings" /> Einstellungen</button>
          <a class="btn ghost" style={{ width: '100%', justifyContent: 'flex-start' }} href="#/help" onClick={() => setMenu(false)}><Icon n="help" /> Hilfe</a>
          <a class="btn ghost" style={{ width: '100%', justifyContent: 'flex-start' }} href="#/editor" onClick={() => setMenu(false)}><Icon n="tools" /> Editor</a>
          <button class="btn ghost" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={async () => { setMenu(false); await saveGame(); setState(null); go('/new'); }}><Icon n="home" /> Speichern und Hauptmenü</button>
        </div>}
      </div>
    </header>
    <nav class="side">
      {pins.length > 0 && <><div class="sect">Schnellzugriff</div>{pins.map(p => <a href={p.hash} class={`pin${here === p.hash ? ' on' : ''}`}><Icon n="star" size={15} class="ico" /><span class="ell">{p.label}</span></a>)}</>}
      {(() => {
        const core = ['','inbox','roster','tactics','schedule','standings','market'];
        const extra = ['training','stats','press','history','contracts','chat','scouting','staff','medical','finances','campus','board'];
        const showMore = moreNav || extra.includes(page);
        const renderItem = ([path, ico, label]: [string, string, string, string?]) => (
          <a href={`#/${path}`} class={page === path && !(path === 'history' && s.natCoach && route[1] === 'national') ? 'on' : ''}>
            <Icon e={ico} size={16} class="ico" />{label}
            {path === 'inbox' && unread > 0 && <span class="badge-count">{unread}</span>}
            {path === 'press' && s.press?.open && !s.press.open.done && <span class="badge-count">1</span>}
          </a>
        );
        return <>
          {NAV.filter(([p]) => core.includes(p)).map(renderItem)}
          {s.natCoach && <a href="#/history/national" class={page === 'history' && route[1] === 'national' ? 'on' : ''}><Icon e="🌍" size={16} class="ico" />Nationalteam</a>}
          <button class="sect-btn" onClick={() => setMoreNav(v => !v)}>
            <span>Club &amp; Liga</span><span class="spacer" /><span>{showMore ? '▾' : '▸'}</span>
          </button>
          {showMore && NAV.filter(([p]) => extra.includes(p)).map(renderItem)}
        </>;
      })()}
    </nav>
    <main>{s.ext2k && page !== 'play2k' && <Sync2kBanner />}{content}</main>
    <nav class="bottomnav">
      {([['', '🏠', 'Home'], ['inbox', '✉️', 'Post'], ['roster', '👥', 'Kader'], ['standings', '🏆', 'Tabelle'], ['market', '🔄', 'Trades'], ['more', '☰', 'Mehr']] as const).map(([p, i, l]) =>
        <a href={p === 'more' ? '#/menu' : `#/${p}`} class={page === (p === 'more' ? 'menu' : p) ? 'on' : ''}><Icon e={i} size={20} class="ico" />{l}</a>)}
    </nav>
    {!result && <Celebrate />}
    {settingsOpen && <Modal wide onClose={() => setSettingsOpen(false)}><SettingsPage /></Modal>}
    {packOpen && <Modal wide onClose={() => setPackOpen(false)}><SyncDialog s={s} /></Modal>}
    {ovrOpen && <OvrListDialog s={s} onClose={() => setOvrOpen(false)} />}
    {exportOpen && <Modal wide onClose={() => setExportOpen(false)}><Export2kDialog s={s} game={(() => { const ng = nextUserGame(s); return ng ? { home: ng.home, away: ng.away, day: ng.day } : undefined; })()} /></Modal>}
    {search && <SearchBox nav={NAV} onClose={() => setSearch(false)} />}
    {ask && <Modal onClose={() => setAsk(null)}>
      {(() => { const home = ask.home === s.userTeamId; const opp = s.teams[home ? ask.away : ask.home];
        const pick = (m: 'quick' | 'live' | 'quarter') => { if (remember) { s.settings.simMode = m; commit(); } setAsk(null); if (m === 'quick') doRun('next', true); else go(`/live/${ask.id}${m === 'quarter' ? '/q' : ''}`); };
        return <div class="grid" style={{ gap: 10 }}>
          <div class="row" style={{ gap: 10 }}><TeamBadge t={opp} size={40} /><div><b>{home ? 'vs' : '@'} {teamName(opp)}</b><div class="small muted">{fmtDate(s, ask.day)}{ask.playoff ? ` · ${ask.playoff.label}` : ''}</div></div></div>
          {s.ext2k && <button class="choice" onClick={() => { setAsk(null); go(`/play2k/${ask.id}`); }}><b><Icon n="ball" /> In 2K14 spielen</b><span class="small muted">Selbst in NBA 2K14 spielen &amp; synchronisieren</span></button>}
          <button class="choice" onClick={() => pick('quick')}><b><Icon e="⚡" /> Schnellsimulation</b><span class="small muted">Sofortiges Ergebnis</span></button>
          <button class="choice" onClick={() => pick('live')}><b><Icon e="🎮" /> Taktik-2D</b><span class="small muted">Live steuern (Taktik, Wechsel, Auszeiten)</span></button>
          <button class="choice" onClick={() => pick('quarter')}><b><Icon e="⏱" /> Viertelweise</b><span class="small muted">Nach jedem Viertel eingreifen</span></button>
          <label class="small row" style={{ gap: 6 }}><input type="checkbox" checked={remember} onChange={e => setRemember((e.target as HTMLInputElement).checked)} /> Auswahl merken</label>
        </div>; })()}
    </Modal>}
    {result && <Modal onClose={() => setResult(null)}>
      <ResultCard g={result} />
      <div class="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
        <a class="btn" href={`#/game/${result.id}`} onClick={() => setResult(null)}>Spielbericht</a>
        <button class="btn primary" onClick={() => { setResult(null); go('/'); }}>Weiter <Icon e="▶" /></button>
      </div>
    </Modal>}
  </div>;
}

export { getState, commit };
