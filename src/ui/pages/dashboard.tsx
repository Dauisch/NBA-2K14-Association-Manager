import { teamName } from '../../world/state';
import { dec } from '../../world/format';
import { scenarioStatus } from '../../world/scenario';
import { euroStatus } from '../../world/euro';
import { staffExpiring } from '../../world/staffdeal';
import { hardship } from '../../world/tenday';
import { foreignStatus } from '../../world/foreign';
import { myRfas } from '../../world/rfa';
import { buyoutPlayers } from '../../world/buyout';
import { draftOffers } from '../../world/drafttrade';
import { summerOpen } from '../../world/summer';
import { twoWayPlayers, TWO_WAY_GAMES } from '../../world/twoway';
import { canStash } from '../../world/loan';
import { injuryLabel } from '../../world/season';
import { nationalDef } from '../../data/national';
import { HighlightCard } from '../highlight';
import { KeyPlayCard, lastKeyGame } from '../keyplay';
import { latestHighlight } from '../../world/highlight';
import { cupStatus } from '../../world/cup';
import { natCupStatus } from '../../world/natcup';
import { rosterNeeds } from '../../world/needs';
import { useGame, commit, go } from '../store';
import { staffAdvice, acceptAdvice, dismissAdvice } from '../../world/meeting';
import { useState } from 'preact/hooks';
import { Seg, toast } from '../components';
import { Card, TeamBadge, RB, PlayerLink, Fitness, TeamLink, DayRB } from '../components';
import { fmtDate, fmtMoney, teamPlayers } from '../../world/state';
import { nextUserGame, pendingPlayoffGame, standings, isDerby, isRevenge } from '../../world/season';
import { payroll, rosterLimits } from '../../world/manage';
import { deadlineDay } from '../../world/transfers';
import { injuryRisk } from '../../world/medical';
import { canScheduleFriendly, friendlies } from '../../world/friendly';
import type { GameState } from '../../world/state';
import { teamStrength } from '../../world/create';
import { Icon, clean } from '../icons';

/** „Was steht an?“ – kurze, anklickbare Aufgabenliste (nur wenn es etwas zu tun gibt). */
function todos(s: GameState): { icon: string; text: string; href: string; level: 'bad' | 'warn' | 'info' }[] {
  const team = s.teams[s.userTeamId];
  const out: ReturnType<typeof todos> = [];
  const ps = teamPlayers(s, team.id).filter(p => !p.youth);
  const lim = rosterLimits(team.leagueId);
  if (s.jobOffers?.length) out.push({ icon: s.fired ? '⚠️' : '💼', text: s.fired ? 'Du wurdest entlassen – wähle einen neuen Klub' : `${s.jobOffers.length} Jobangebot${s.jobOffers.length > 1 ? 'e' : ''} von anderen Klubs`, href: s.phase === 'offseason' ? '#/offseason' : '#/board', level: s.fired ? 'bad' : 'info' });
  if (s.phase === 'offseason') { const n = rosterNeeds(s)[0]; if (n && n.weight > 4) out.push({ icon: n.icon, text: `Kaderbedarf: ${n.text}`, href: '#/market/search', level: 'info' }); }
  if (s.phase === 'offseason') out.push({ icon: '🗓️', text: 'Offseason: Draft, Verlängerungen und Free Agency erledigen', href: '#/offseason', level: 'warn' });
  if (team.domestic && team.tactics.restDomestic === undefined && s.phase !== 'offseason') {
    // Co-Trainer: dichter Spielplan durch Doppelbelastung
    const soon = s.games.filter(g => !g.played && g.day >= s.day && g.day < s.day + 10 && (g.home === team.id || g.away === team.id)).length;
    if (soon >= 4) out.push({ icon: '🔋', text: `Co-Trainer: ${soon} Spiele in den nächsten 10 Tagen – Stars in der ${s.leagues[team.domestic].name} schonen?`, href: '#/tactics', level: 'info' });
  }
  if (ps.length < lim.min) out.push({ icon: '👥', text: `Kader zu klein (${ps.length}/${lim.min}) – Spieler verpflichten`, href: '#/market/fa', level: 'bad' });
  if (ps.length > lim.max) out.push({ icon: '👥', text: `Kader zu groß (${ps.length}/${lim.max}) – Spieler abgeben`, href: '#/contracts', level: 'bad' });
  const offers = s.offers.filter(o => o.status === 'open' && o.toTeam === team.id).length;
  if (offers) out.push({ icon: '📨', text: `${offers} Trade-Angebot${offers > 1 ? 'e' : ''} für deine Spieler`, href: '#/market/offers', level: 'warn' });
  const starters = team.tactics.starters ?? [];
  const injStart = starters.map(id => s.players[id]).filter(p => p && p.injury && p.injury.daysOut > 0);
  if (injStart.length) out.push({ icon: '✚', text: `Verletzt in der Startfünf: ${injStart.map(p => p.lastName).join(', ')}`, href: '#/tactics', level: 'bad' });
  const unhappy = ps.filter(p => p.morale < 35).sort((a, b) => a.morale - b.morale);
  if (unhappy.length) out.push({ icon: '😠', text: `${unhappy[0].firstName} ${unhappy[0].lastName} ist unzufrieden${unhappy.length > 1 ? ` (+${unhappy.length - 1} weitere)` : ''} – Gespräch führen`, href: `#/chat/${unhappy[0].id}`, level: 'warn' });
  const expiring = ps.filter(p => p.contract && p.contract.expires === s.season).sort((a, b) => b.ovr - a.ovr);
  const key = expiring.filter(p => p.ovr >= (ps.map(x => x.ovr).sort((a, b) => b - a)[7] ?? 0));
  if (key.length) out.push({ icon: '✍️', text: `Verträge laufen aus: ${key.slice(0, 3).map(p => p.lastName).join(', ')}${key.length > 3 ? ' …' : ''}`, href: '#/contracts', level: 'info' });
  if (team.finances.cash < 0) out.push({ icon: '💸', text: 'Kontostand im Minus – Gehälter senken', href: '#/finances', level: 'bad' });
  if (s.board.confidence < 30) out.push({ icon: '⚠️', text: `Vorstand verliert die Geduld (${s.board.confidence}%)`, href: '#/finances', level: 'bad' });
  for (const m of s.inbox.filter(m => m.event && !m.event.done).slice(0, 3)) out.push({ icon: '❓', text: `Entscheidung: ${clean(m.subject)}`, href: `#/inbox/${m.id}`, level: 'warn' });
  const dl = deadlineDay(s, team.leagueId);
  if (s.phase !== 'offseason' && dl - s.day >= 0 && dl - s.day <= 7) out.push({ icon: '⏰', text: dl === s.day ? 'Heute ist Trade-Deadline-Tag' : `Trade-Deadline in ${dl - s.day} Tag${dl - s.day === 1 ? '' : 'en'}`, href: '#/deadline', level: 'warn' });
  { const ng = (nextUserGame(s) ?? pendingPlayoffGame(s)); if (ng && ng.day - s.day <= 1) { const top = new Set(ps.filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr).slice(0, 6).map(p => p.id)); const hot = injuryRisk(s).filter(r => r.level === 'hoch' && top.has(r.p.id) && !(s.restNext ?? []).includes(r.p.id)); if (hot.length) out.push({ icon: '🩺', text: `Hohes Verletzungsrisiko: ${hot.slice(0, 2).map(r => r.p.lastName).join(', ')}`, href: '#/medical', level: 'warn' }); } }
  if (!canScheduleFriendly(s) && friendlies(s).length === 0) out.push({ icon: '🤝', text: 'Testspiele vor dem Saisonstart vereinbaren', href: '#/schedule', level: 'info' });
  // neue GM-Werkzeuge: nur zeigen, wenn gerade etwas zu tun ist
  { const fs = foreignStatus(s, s.userTeamId); if (fs && fs.short && s.phase !== 'offseason') out.push({ icon: '🏳', text: `6+6-Regel: Dir fehlen ${fs.short} fitte deutsche Spieler, im Spieltagskader bleiben Plätze leer`, href: '#/market/fa', level: 'warn' }); }
  if (hardship(s) && !teamPlayers(s, s.userTeamId).some(p => p.tenDay)) out.push({ icon: '🩹', text: 'Härtefall-Ausnahme: 4 Langzeitverletzte, du darfst einen 16. Spieler per Zehn-Tages-Vertrag holen', href: '#/market/fa', level: 'info' });
  { const ex = Object.values(s.coaches).filter(c => c.teamId === s.userTeamId && staffExpiring(s, c)); if (ex.length && (s.phase === 'offseason' || s.leagues[team.leagueId].phase !== 'pre')) out.push({ icon: '🧑‍💼', text: `Staff-Vertrag läuft aus: ${ex.map(c => c.name).join(', ')}`, href: '#/staff', level: s.phase === 'offseason' ? 'warn' : 'info' }); }
  { const td = Object.values(s.players).filter(p => p.tenDay && p.teamId === s.userTeamId && p.tenDay.until - s.day <= 2); if (td.length) out.push({ icon: '⏱️', text: `Zehn-Tages-Vertrag läuft aus: ${td.map(p => p.lastName).join(', ')}. Fest übernehmen?`, href: '#/roster', level: 'warn' }); }
  { const sh = myRfas(s).filter(p => p.rfa!.sheet); if (sh.length) out.push({ icon: '🔒', text: `Offer Sheet für ${sh.map(p => p.lastName).join(', ')}: matchen oder ziehen lassen`, href: '#/offseason', level: 'warn' }); }
  { const bo = buyoutPlayers(s).filter(p => p.buyout!.league === team.leagueId); if (bo.length && s.phase === 'season') out.push({ icon: '🛒', text: `Buyout-Markt: ${bo.length} Routinier${bo.length > 1 ? 's' : ''} frei (${bo.slice(0, 2).map(p => p.lastName).join(', ')})`, href: '#/market/fa', level: 'info' }); }
  if (s.phase === 'offseason' && draftOffers(s).length) out.push({ icon: '📞', text: `Draft-Tag: ${draftOffers(s).length} Tauschangebote für deine Picks`, href: '#/offseason', level: 'info' });
  if (!summerOpen(s)) out.push({ icon: '🌴', text: 'Summer League spielen: Rookies testen', href: '#/offseason', level: 'info' });
  { const tw = twoWayPlayers(s, team.id).filter(p => p.twoWay!.gp >= TWO_WAY_GAMES - 5 && p.twoWay!.gp < TWO_WAY_GAMES); if (tw.length) out.push({ icon: '🏟️', text: `Two-Way-Limit fast erreicht: ${tw.map(p => `${p.lastName} ${p.twoWay!.gp}/${TWO_WAY_GAMES}`).join(', ')}`, href: '#/roster', level: 'warn' }); }
  if (team.leagueId === 'NBA' && s.phase !== 'offseason') { const st = teamPlayers(s, team.id).filter(p => !canStash(s, p)); if (st.length) out.push({ icon: '🌍', text: `Draft-and-Stash möglich: ${st.slice(0, 2).map(p => p.lastName).join(', ')}`, href: `#/player/${st[0].id}`, level: 'info' }); }
  if (s.phase !== 'offseason' && !s.scouting.mission && s.day % 60 < 3) out.push({ icon: '🗺️', text: 'Chefscout ist frei: Scouting-Reise starten', href: '#/scouting/talents', level: 'info' });
  const unread = s.inbox.filter(m => !m.read).length;
  if (unread) out.push({ icon: '✉️', text: `${unread} ungelesene Nachricht${unread > 1 ? 'en' : ''}`, href: '#/inbox', level: 'info' });
  return out;
}

/** Staff-Meeting: Vorschläge des Stabs, annehmen oder ablehnen */
function StaffMeeting({ s }: { s: GameState }) {
  const adv = staffAdvice(s);
  if (!adv.length) return null;
  return <Card title="Staff-Meeting">
    <div class="grid" style={{ gap: 8 }}>{adv.map(a => <div class="choice" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Icon e={a.icon} size={22} class="ic-box" />
      <div style={{ flex: 1, minWidth: 0 }}><b>{a.text}</b> <span class="small muted">· {a.from}</span><div class="small muted">{a.why}</div></div>
      <button class="btn sm ghost" onClick={() => { dismissAdvice(s, a); commit(); }}>Ablehnen</button>
      <button class="btn sm team" onClick={() => { if (a.route) { dismissAdvice(s, a); commit(); go(a.route.slice(1)); return; } const msg = acceptAdvice(s, a); commit(); if (msg) toast(msg); }}>{a.accept}</button>
    </div>)}</div>
  </Card>;
}

export function Dashboard() {
  const s = useGame();
  const team = s.teams[s.userTeamId];
  const lg = s.leagues[team.leagueId];
  const ng = (nextUserGame(s) ?? pendingPlayoffGame(s));
  const st = standings(s, team.leagueId, team.conf);
  const myIdx = st.findIndex(r => r.team.id === team.id);
  const me = st[myIdx];
  const played = s.games.filter(g => g.played && (g.home === team.id || g.away === team.id)).slice(-5);
  const upcoming = s.games.filter(g => !g.played && (g.home === team.id || g.away === team.id)).slice(0, 5);
  const roster = teamPlayers(s, team.id).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr);
  const injured = roster.filter(p => p.injury && p.injury.daysOut > 0);
  const tired = roster.filter(p => !p.injury && p.fitness < 80);
  const leaders = (k: 'pts' | 'reb' | 'ast') => {
    let best: { p: typeof roster[0]; v: number } | null = null;
    for (const p of roster) {
      const x = p.stats.find(z => z.season === s.season && !z.playoffs && z.teamId === team.id);
      if (!x || x.s.gp < 1) continue;
      const v = (k === 'reb' ? x.s.orb + x.s.drb : x.s[k]) / x.s.gp;
      if (!best || v > best.v) best = { p, v };
    }
    return best;
  };
  const pay = payroll(s, team.id);
  const cur = lg.currency;
  const msgs = s.inbox.slice(0, 5);
  const from = Math.max(0, Math.min(myIdx - 3, st.length - 8));
  const opp = ng ? s.teams[ng.home === team.id ? ng.away : ng.home] : null;
  const oppRow = opp && ng ? standings(s, ng.league).find(r => r.team.id === opp.id) : null;

  const todo = todos(s);
  const sc = scenarioStatus(s);
  return <div class="grid" style={{ gap: 16 }}>
    {sc && (sc.status === 'open' || sc.def && s.scenario!.done === s.season) && <div class="card row" style={{ gap: 12, alignItems: 'center', borderLeft: `4px solid ${sc.status === 'won' ? 'var(--good)' : sc.status === 'lost' ? 'var(--bad)' : 'var(--accent)'}` }}>
      <Icon e={sc.def.ico} size={22} class="ic-box" />
      <div style={{ flex: 1 }}><div class="small muted">Szenario · {sc.def.title}</div><b>{sc.def.goal}</b>{sc.note && <span class="small muted"> · {sc.note}</span>}</div>
      <span class={`pill ${sc.status === 'won' ? 'good' : sc.status === 'lost' ? 'bad' : ''}`}>{sc.status === 'won' ? '✓ Geschafft' : sc.status === 'lost' ? '✗ Verfehlt' : sc.left === 1 ? 'Letzte Saison' : `Noch ${sc.left} Saisons`}</span>
    </div>}
    {s.forecast && s.forecast.season === s.season && s.forecast.league === team.leagueId && s.phase !== 'offseason' && s.games.filter(g => g.played && !g.playoff && (g.home === team.id || g.away === team.id)).length < 10 && (() => { const f = s.forecast!; const me = f.order.indexOf(team.id) + 1; const mvp = f.mvp ? s.players[f.mvp] : undefined;
      return <div class="card row wrap" style={{ gap: 14, alignItems: 'center' }}>
        <span style={{ fontSize: 26 }}><Icon e="🔮" /></span>
        <div style={{ flex: '1 1 260px' }}><div class="small muted">Experten-Tipp vor der Saison</div><b>{team.name}: Platz {me} von {f.order.length} in der {lg.name}</b><div class="small muted">Favoriten: {f.order.slice(0, 3).map((id, i) => <>{i ? ', ' : ''}<a href={`#/team/${id}`}>{s.teams[id]?.name}</a></>)}</div></div>
        {mvp && <div class="small"><span class="muted">MVP-Tipp:</span> <a href={`#/player/${mvp.id}`}><b>{mvp.firstName} {mvp.lastName}</b></a> <span class="muted">({s.teams[mvp.teamId ?? '']?.abbr ?? ''})</span></div>}
      </div>; })()}
    {played.length === 0 && s.history.length === 0 && s.settings.tutorial !== false && <div class="card welcome">
      <b style={{ fontSize: 17 }}>Willkommen, {s.gmName || 'GM'}! <Icon e="👋" /></b>
      <div class="small muted" style={{ margin: '4px 0 10px' }}>Du bist General Manager von {teamName(team)}. Ziel des Vorstands: <b style={{ color: 'var(--text)' }}>{s.board.expectation}</b>. So legst du los:</div>
      <div class="row wrap" style={{ gap: 8 }}>
        <a class="btn" href="#/roster">1 · Kader ansehen</a><a class="btn" href="#/tactics">2 · Taktik prüfen</a><a class="btn" href="#/training">3 · Training einstellen</a><span class="btn primary" style={{ pointerEvents: 'none' }}>4 · „Weiter“ oben rechts (oder Leertaste)</span>
      </div>
    </div>}
    {todo.length > 0 && <div class="todo">{todo.map(t => <a href={t.href} class={`todo-i ${t.level}`}><Icon e={t.icon} size={17} /><span>{t.text}</span><Icon n="next" class="dim chev" /></a>)}</div>}
    <StaffMeeting s={s} />
    <div class="grid g3">
      <Card title="Nächstes Spiel">
        {ng && opp ? <div>
          <div class="row" style={{ gap: 14, marginBottom: 10 }}>
            <TeamBadge t={opp} size={54} />
            <div>
              <div class="muted small">{ng.home === team.id ? 'Heimspiel gegen' : 'Auswärts bei'}</div>
              <div style={{ fontWeight: 800, fontSize: 18 }}><a href={`#/team/${opp.id}`} style={{ color: 'inherit' }}>{teamName(opp)}</a></div>
              <div class="small muted">{oppRow ? `${oppRow.w}–${oppRow.l}` : ''} · Stärke {teamStrength(s, opp.id)} (ihr: {teamStrength(s, team.id)})</div>
            </div>
          </div>
          <div class="row" style={{ flexWrap: 'wrap', gap: 6 }}><span class="pill" style={{ whiteSpace: 'nowrap' }}><Icon e="📅" /> {fmtDate(s, ng.day, { weekday: 'short', day: 'numeric', month: 'short' })}</span><div class="spacer" /><a class="btn sm" href="#/preview">Vorschau</a><a class="btn sm primary" href={`#/live/${ng.id}`}><Icon e="▶" /> Live</a><a class="btn sm" href="#/tactics">Taktik</a></div>
          {(() => { const og = s.games.filter(g => g.played && !g.friendly && (g.home === opp.id || g.away === opp.id)).slice(-5); const star = teamPlayers(s, opp.id).filter(p => !p.injury || p.injury.daysOut <= 0).sort((x, y) => y.ovr - x.ovr)[0];
            const h2h = s.games.filter(g => g.played && ((g.home === opp.id && g.away === team.id) || (g.away === opp.id && g.home === team.id))).slice(-1)[0];
            return <div class="kv" style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
              <dt>Form Gegner</dt><dd>{og.length ? <span class="form-dots">{og.map(g => { const hh = g.home === opp.id; const w = hh ? g.score![0] > g.score![1] : g.score![1] > g.score![0]; return <i style={{ background: w ? 'var(--good)' : 'var(--bad)' }}>{w ? 'S' : 'N'}</i>; })}</span> : <span class="muted">noch keine Spiele</span>}</dd>
              {star && <><dt>Gefährlichster Spieler</dt><dd><a href={`#/player/${star.id}`}>{star.firstName[0]}. {star.lastName}</a> <span class="muted small">{star.pos} · {star.ovr}</span></dd></>}
              {h2h && <><dt>Letztes Duell</dt><dd><a href={`#/game/${h2h.id}`} class="num">{h2h.home === team.id ? `${h2h.score![0]}:${h2h.score![1]}` : `${h2h.score![1]}:${h2h.score![0]}`}</a> <span class="muted small">{h2h.home === team.id ? 'daheim' : 'auswärts'}</span></dd></>}
            </div>; })()}
          {s.gamePlan?.gameId === ng.id && s.gamePlan.stop && s.players[s.gamePlan.stop] && <div class="small" style={{ marginTop: 6 }}><Icon e="🎯" /> Matchplan: <a href={`#/player/${s.gamePlan.stop}`}>{s.players[s.gamePlan.stop].lastName}</a> doppeln</div>}
        </div> : <div class="muted">{s.phase === 'offseason' ? 'Offseason – siehe Offseason-Seite.' : lg.phase === 'playoffs' ? 'Playoffs laufen – Spiele werden täglich angesetzt.' : 'Kein Spiel angesetzt.'}</div>}
      </Card>
      <Card title="Saison" right={<a class="more" href="#/standings">Tabelle →</a>}>
        <div class="row" style={{ gap: 18 }}>
          <div><div class="num" style={{ fontSize: 40, fontWeight: 800, lineHeight: 1 }}>{me ? `${me.w}–${me.l}` : '0–0'}</div><div class="small muted">{team.domestic && <span class="nat" title={lg.name}>{team.leagueId}</span>}{team.domestic && ' '}{me && me.w + me.l > 0 ? <>Platz {myIdx + 1}{team.conf ? ` im ${team.conf === 'East' ? 'Osten' : 'Westen'}` : ''}</> : 'noch kein Spiel'}</div>{team.domestic && s.leagues[team.domestic] && (() => { const dl = team.domestic!; const st = standings(s, dl); const i = st.findIndex(r => r.team.id === team.id); const r = st[i]; return <a href={`#/standings/${dl}`} class="small" style={{ display: 'block', marginTop: 2 }}><span class="nat" title={s.leagues[dl].name}>{dl}</span> Liga: Platz {i + 1} <span style={{ whiteSpace: 'nowrap' }}>({r?.w ?? 0}–{r?.l ?? 0})</span></a>; })()}{natCupStatus(s, team.id) && <a href={`#/standings/${team.domestic ?? team.leagueId}`} class="small" style={{ display: 'block', marginTop: 2 }}><Icon e="🏆" /> {natCupStatus(s, team.id)}</a>}{euroStatus(s, team.id) && <a href={`#/standings/${team.leagueId}`} class="small" style={{ display: 'block', marginTop: 2 }} onClick={() => sessionStorage.setItem('standingsView', 'euro')}><Icon e="🇪🇺" /> Europapokal: {euroStatus(s, team.id)}</a>}{cupStatus(s, team.id) && <a href="#/standings/BBL" class="small" style={{ display: 'block', marginTop: 2 }} onClick={() => sessionStorage.setItem('standingsView', 'cup')}><Icon e="🏆" /> Pokal: {cupStatus(s, team.id)}</a>}</div>
          <div>
            <div class="small muted" style={{ marginBottom: 6 }}>Letzte Spiele</div>
            {played.length === 0 && <div class="small muted">–</div>}
            <div class="form-dots">{played.map(g => { const h = g.home === team.id; const w = h ? g.score![0] > g.score![1] : g.score![1] > g.score![0]; return <a href={`#/game/${g.id}`}><i style={{ background: w ? 'var(--good)' : 'var(--bad)' }}>{w ? 'S' : 'N'}</i></a>; })}</div>
          </div>
        </div>
        {[team.leagueId, ...(team.domestic ? [team.domestic] : [])].map(lid => { const mine = s.games.filter(g => g.league === lid && !g.playoff && !g.cup && (g.home === team.id || g.away === team.id)); const n = mine.filter(g => g.played).length; return mine.length > 0 && <div class="row small" style={{ marginTop: 10 }}><span class="muted">{team.domestic ? s.leagues[lid].name : 'Hauptrunde'}</span><div class="bar" style={{ flex: 1 }}><i style={{ width: `${(n / mine.length) * 100}%`, background: 'var(--accent)' }} /></div><span class="num muted">{n}/{mine.length}</span></div>; })}
        <div class="small" style={{ marginTop: 8 }}><Icon e="🎯" /> Vorstand erwartet: <b>{s.board.expectation}</b></div>
        <div class="row small" style={{ marginTop: 6 }}><span class="muted">Vertrauen</span><div class="bar" style={{ flex: 1 }}><i style={{ width: `${s.board.confidence}%`, background: s.board.confidence >= 60 ? 'var(--good)' : s.board.confidence >= 30 ? 'var(--warn)' : 'var(--bad)' }} /></div><span class="num">{s.board.confidence}%</span></div>
      </Card>
      <Card title="Finanzen" right={<a class="more" href="#/finances">Details →</a>}>
        <div class="kv">
          <dt>Gehälter</dt><dd class="num">{fmtMoney(pay, cur)}</dd>
          <dt>Budget</dt><dd class="num">{fmtMoney(team.finances.budget, cur)}</dd>
          {team.leagueId === 'NBA' && <><dt>Salary Cap</dt><dd class="num">{fmtMoney(lg.salaryCap, cur)}</dd></>}
          <dt>Kontostand</dt><dd class={`num ${team.finances.cash < 0 ? 'bad' : ''}`}>{fmtMoney(team.finances.cash, cur)}</dd>
        </div>
        {team.finances.budget > 0 && (() => { const u = pay / team.finances.budget; return <div class="row small" style={{ marginTop: 12 }}><span class="muted">Gehaltsbudget</span><div class="bar" style={{ flex: 1 }}><i style={{ width: `${Math.min(100, u * 100)}%`, background: u > 1 ? 'var(--bad)' : u > 0.95 ? 'var(--warn)' : 'var(--good)' }} /></div><span class="num">{Math.round(u * 100)}%</span></div>; })()}
        <div class="kv" style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
          <dt>Einnahmen Saison</dt><dd class="num good">{fmtMoney(team.finances.revenue, cur)}</dd>
          <dt>Ausgaben Saison</dt><dd class="num bad">{fmtMoney(team.finances.expenses, cur)}</dd>
          <dt>Saldo</dt><dd class={`num ${team.finances.revenue - team.finances.expenses >= 0 ? 'good' : 'bad'}`}><b>{fmtMoney(team.finances.revenue - team.finances.expenses, cur)}</b></dd>
        </div>
      </Card>
    </div>

    <div class="grid g3">
      <Card title="Tabelle" right={<a class="more" href="#/standings">Alle →</a>}>
        <table class="tbl dash-tbl"><tbody>
          {st.slice(from, from + 8).map((r, i) => <tr class={r.team.id === team.id ? 'me' : ''}>
            <td class="num dim">{from + i + 1}</td><td><TeamLink t={r.team} /></td><td class="r num">{r.w}–{r.l}</td>
          </tr>)}
        </tbody></table>
      </Card>
      <Card title="Topspieler" right={<a class="more" href="#/roster">Kader →</a>}>
        {roster.slice(0, 6).map(p => <div class="list-item">
          <RB v={p.ovr} size="sm" /><span class="pos">{p.pos}</span><PlayerLink p={p} /><div class="spacer" /><DayRB p={p} />
        </div>)}
        <div class="row small muted" style={{ marginTop: 8, gap: 14 }}>
          {(['pts', 'reb', 'ast'] as const).map(k => { const l = leaders(k); return l ? <span>{k === 'pts' ? 'Pkt' : k === 'reb' ? 'Reb' : 'Ast'}: <b style={{ color: 'var(--text)' }}><a href={`#/player/${l.p.id}`} style={{ color: 'inherit' }}>{l.p.lastName}</a> {dec(l.v, 1)}</b></span> : null; })}
        </div>
      </Card>
      <Card title="Posteingang" right={<a class="more" href="#/inbox">Alle →</a>}>
        {msgs.length ? msgs.map(m => <a href="#/inbox" class={`list-item msg ${m.read ? '' : 'unread'}`} style={{ color: 'inherit' }}>
          <div style={{ minWidth: 0 }}><div class="subj" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{clean(m.subject)}</div><div class="small dim">{m.from} · {m.date}</div></div>
        </a>) : <div class="muted">Keine Nachrichten.</div>}
      </Card>
    </div>

    {(() => {
      const hl = latestHighlight(s, team.leagueId), kg = lastKeyGame(s.games, s.userTeamId);
      const injCard = <>
      <Card title="Verletzungen & Fitness">
        {injured.length === 0 && tired.length === 0 && <div class="muted">Alle Spieler sind fit. <Icon e="💪" /></div>}
        {[...injured, ...tired].slice(0, 8).map(p => <div class="list-item">
          <span class="pos">{p.pos}</span><PlayerLink p={p} /><span class="small muted">{p.injury ? injuryLabel(p.injury) : 'müde'}</span><div class="spacer" /><Fitness p={p} />
        </div>)}
      </Card>
      </>;
      const nextCard = <>
      <Card title="Nächste Spiele" right={<a class="more" href="#/schedule">Spielplan →</a>}>
        {upcoming.length ? (() => { const tabs: Record<string, ReturnType<typeof standings>> = {}; return upcoming.map(g => { const h = g.home === team.id; const o = s.teams[h ? g.away : g.home]; const r = (tabs[g.league] ??= standings(s, g.league)).find(x => x.team.id === o.id); return <div class="list-item">
          <span class="small muted" style={{ width: 92, flexShrink: 0 }}>{fmtDate(s, g.day, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          <span class="dim" style={{ width: 18, flexShrink: 0 }}>{h ? 'vs' : '@'}</span><TeamLink t={o} />
          {r && <span class="small muted num" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{r.w}–{r.l}</span>}
          <div class="spacer" />
          {isDerby(s, g) && <span class="pill small bad"><Icon e="⚔️" /> Derby</span>}{isRevenge(s, g) && <span class="pill small bad"><Icon e="🔥" /> Revanche</span>}{g.cup && <span class="pill small warn"><Icon e="🏆" /> Pokal</span>}{g.playoff && <span class="pill small">{g.playoff.label}</span>}{team.domestic && !g.cup && <span class="nat" title={s.leagues[g.league].name} style={{ flexShrink: 0 }}>{g.league}</span>}
        </div>; }); })() : <div class="muted">Keine weiteren Spiele angesetzt.</div>}
      </Card>
      </>;
      // Zwei Spalten ohne Lücken: links Termine, Fitness und News, rechts die Szene des letzten Spiels
      return hl || kg
        ? <div class="grid g2" style={{ alignItems: 'start' }}><div class="grid" style={{ gap: 14 }}>{nextCard}{injCard}<News s={s} /></div><div class="grid" style={{ gap: 14 }}>{kg && <KeyPlayCard g={kg} />}{hl && <HighlightCard h={hl} />}</div></div>
        : <div class="grid g2" style={{ alignItems: 'start' }}><div class="grid" style={{ gap: 14 }}>{nextCard}{injCard}</div><News s={s} /></div>;
    })()}
  </div>;
}

function News({ s }: { s: GameState }) {
  const own = s.teams[s.userTeamId].leagueId;
  const [f, setF] = useState<'own' | 'all'>('own');
  const items = (s.news ?? []).filter(n => f === 'all' || n.league === own).slice(0, 6);
  return <Card title="Liga-News" right={<Seg value={f} onChange={v => setF(v as 'own' | 'all')} options={[['own', s.leagues[own].name], ['all', 'Alle Ligen']]} />}>
    {items.length ? items.map(n => <div class="list-item news">
      <Icon e={n.icon} size={16} class="news-ic" />
      <div style={{ minWidth: 0, flex: 1 }}>{n.playerId && s.players[n.playerId] ? <a href={`#/player/${n.playerId}`} style={{ color: 'inherit' }}>{clean(n.text)}</a> : clean(n.text)}
        <div class="small dim">{fmtDate(s, n.day, { day: 'numeric', month: 'short' })}{f === 'all' ? ` · ${s.leagues[n.league].name}` : ''}</div></div>
    </div>) : <div class="muted">Noch keine Schlagzeilen. Trades, Rekorde, Glanzleistungen und Verletzungen von Stars landen hier.</div>}
  </Card>;
}
