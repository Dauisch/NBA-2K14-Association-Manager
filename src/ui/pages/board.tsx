import { teamName } from '../../world/state';
import { gmReputation, repLabel, careerLog } from '../../world/gmrep';
// Vorstand: Saisonziele mit Fortschritt und Budgetgespräche.
import { useGame, commit } from '../store';
import { Card, TeamBadge } from '../components';
import { goalStatus, talkChance, budgetTalk, strictness } from '../../world/board';
import { JobOffersCard } from './offseason';
import { fmtMoney } from '../../world/state';
import { payroll } from '../../world/manage';
import { Icon, leadingIcon, clean, type IconName } from '../icons';

const ICON: Record<string, IconName> = { sport: 'trophy', money: 'money', youth: 'sprout', fans: 'megaphone' };

export function BoardPage() {
  const s = useGame();
  const t = s.teams[s.userTeamId]; const cur = s.leagues[t.leagueId].currency;
  const goals = s.board.goals ?? [{ id: 'sport' as const, text: s.board.expectation, target: 0 }];
  const talk = s.board.talk?.season === s.season ? s.board.talk : null;
  const conf = s.board.confidence;
  const word = (c: number) => c >= 0.6 ? 'gut' : c >= 0.35 ? 'offen' : c >= 0.15 ? 'schwierig' : 'gering';
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Vorstand</h1><div class="spacer" /><span class="pill" title={strictness(s).desc}>Strenge: {strictness(s).label}</span></div>
    {s.fired && s.phase !== 'offseason' && <JobOffersCard s={s} />}
    <div class="grid g3">
      <div class="tile"><span class="muted small">Vertrauen</span><span class={`big ${conf >= 65 ? 'good' : conf < 35 ? 'bad' : ''}`}>{conf}%</span><span class="small dim">{s.fired ? 'Entlassen' : conf < strictness(s).fireEnd ? 'Entlassung droht am Saisonende' : conf < 35 ? 'Der Vorstand ist unruhig' : conf >= 80 ? 'Der Vorstand ist begeistert' : 'Solide'}</span></div>
      <div class="tile"><span class="muted small">Gehaltsbudget</span><span class="big">{fmtMoney(t.finances.budget, cur)}</span><span class="small dim">Gehälter aktuell {fmtMoney(payroll(s, t.id), cur)}</span></div>
      <div class="tile"><span class="muted small">Kontostand</span><span class={`big ${t.finances.cash < 0 ? 'bad' : ''}`}>{fmtMoney(t.finances.cash, cur)}</span></div>
    </div>
    {(() => { const u = s.board.ultimatum; if (!u || u.season !== s.season || s.fired) return null; return <Card title="Ultimatum">
      <div class="row" style={{ gap: 12, alignItems: 'center' }}>
        <div style={{ flex: 1 }}><b>{u.need} Siege aus {u.games} Spielen</b><div class="small muted">{u.done === 'ok' ? 'Erfüllt: der Vorstand steht wieder hinter dir.' : u.done === 'fail' ? (strictness(s).fireMid === 'warned' ? 'Verfehlt: letzte Warnung. Fällt das Vertrauen unter 6 %, folgt die sofortige Entlassung.' : 'Verfehlt: letzte Warnung, am Saisonende droht die Entlassung.') : `Bisher ${u.won} Siege aus ${u.played} Spielen · noch ${u.games - u.played} Spiele`}</div></div>
        <div class="row" style={{ gap: 4 }}>{Array.from({ length: u.games }, (_, i) => <span class="pill small" style={{ minWidth: 22, textAlign: 'center', background: i < u.won ? 'var(--good)' : i < u.played ? 'var(--bad)' : undefined }}>{i < u.played ? (i < u.won ? 'S' : 'N') : '·'}</span>)}</div>
      </div>
    </Card>; })()}
    <Card title={`Saisonziele ${s.season - 1}/${String(s.season).slice(2)}`}>
      {goals.map(g => { const st = goalStatus(s, g); return <div class="row" style={{ gap: 12, padding: '10px 0', borderBottom: '1px solid var(--line)', alignItems: 'center' }}>
        <Icon n={ICON[g.id]} size={22} class="ic-box" />
        <div style={{ flex: 1 }}><b>{g.text}</b><div class="small muted">{g.id === 'sport' ? 'Hauptziel · bewertet nach Playoff-Runde' : st.progress}</div></div>
        {g.id !== 'sport' && <span class={`pill ${st.ok ? 'good' : ''}`}>{st.ok ? 'auf Kurs ✓' : 'noch offen'}</span>}
      </div>; })}
      <div class="small dim" style={{ marginTop: 8 }}>Am Saisonende zählt vor allem das Hauptziel. Jedes erfüllte Nebenziel bringt +3 % Vertrauen, jedes verfehlte kostet 4 %. Unter {strictness(s).fireEnd} % Vertrauen wirst du entlassen.</div>
    </Card>
    {(() => { const rep = gmReputation(s); const log = careerLog(s); return <Card title="Deine GM-Karriere">
      <div class="row" style={{ gap: 12, alignItems: 'center', marginBottom: 8 }}><div class="rep-score"><span class="num">{rep}</span><small>Ruf</small></div><div><b>{repLabel(rep)}</b><div class="small muted">Ruf aus den letzten 5 Saisons, Erfahrung und Vorstandsvertrauen. Nach der Saison kannst du dich auf offene Stellen bewerben, auch in anderen Ligen.</div></div></div>
      {log.map(c => { const t = s.teams[c.teamId]; return t && <div class="list-item small"><TeamBadge t={t} /><b>{teamName(t)}</b><span class="muted">{s.leagues[t.leagueId].name}</span><div class="spacer" /><span class="dim">{c.from - 1}/{String(c.from).slice(2)} – {c.to ? `${c.to - 1}/${String(c.to).slice(2)}` : 'heute'}</span></div>; })}
    </Card>; })()}
    <Card title="Budgetgespräch">
      {talk ? <div><b><Icon n={talk.ok ? 'check' : 'x'} class={talk.ok ? 'good' : 'bad'} /> {talk.text}</b><div class="small dim" style={{ marginTop: 6 }}>Das nächste Gespräch ist in der nächsten Saison möglich.</div></div> : <>
        <div class="small muted" style={{ marginBottom: 8 }}>Einmal pro Saison kannst du um mehr Gehaltsbudget bitten. Die Chance hängt von Vertrauen, Kontostand, erfüllten Zielen und Fan-Stimmung ab. Ab +10 % hebt der Vorstand dafür das sportliche Ziel an. Eine Absage kostet etwas Vertrauen. Das Zusatzbudget bringt keine Mehreinnahmen, es ist echte Mehrausgabe.</div>
        <div class="grid" style={{ gap: 6 }}>{[5, 10, 20].map(p => { const c = talkChance(s, p); return <button class="choice" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} onClick={() => { budgetTalk(s, p); commit(); }}>
          <b style={{ width: 70 }}>+{p} %</b><span style={{ flex: 1 }}>+{fmtMoney(Math.round(t.finances.budget * p / 100 / 10000) * 10000, cur)}{p >= 10 ? ' · höheres Saisonziel' : ''}</span><span class={`small ${c >= 0.5 ? 'good' : c < 0.2 ? 'bad' : 'warn'}`}>Chance {word(c)}</span>
        </button>; })}</div>
      </>}
    </Card>
    {s.history.length > 0 && <Card title="Bisherige Saisons">
      {[...s.history].reverse().map(h => <div class="row small" style={{ justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--line)' }}><span>{h.season - 1}/{String(h.season).slice(2)} · {s.leagues[h.league].name}</span><span>{h.wins}–{h.losses} · {h.result}</span></div>)}
    </Card>}
  </div>;
}
