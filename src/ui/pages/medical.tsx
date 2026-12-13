import { dec } from '../../world/format';
// Medizinische Abteilung: Ausfälle, Verletzungsrisiko fürs nächste Spiel, gezielt schonen.
import { useGame, commit } from '../store';
import { Card, Fitness, Empty } from '../components';
import { injuryRisk, toggleRestNext, daysLost } from '../../world/medical';
import { injuryLabel, nextUserGame, pendingPlayoffGame } from '../../world/season';
import { staffRating } from '../../world/scouting';
import { teamPlayers, fmtDate } from '../../world/state';

const LV: Record<string, string> = { hoch: 'bad', mittel: 'warn', niedrig: 'good' };

export function MedicalPage() {
  const s = useGame();
  const med = staffRating(s, 'medical');
  const risks = injuryRisk(s);
  const injured = teamPlayers(s, s.userTeamId).filter(p => p.injury && p.injury.daysOut > 0).sort((a, b) => b.injury!.daysOut - a.injury!.daysOut);
  const lost = daysLost(s);
  const g = (nextUserGame(s) ?? pendingPlayoffGame(s));
  const rest = new Set(s.restNext ?? []);
  const opp = g ? s.teams[g.home === s.userTeamId ? g.away : g.home] : null;
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Medizin</h1><span class="muted small">Medizinische Abteilung: {med}/99</span></div>
    <div class="grid g3">
      <div class="tile"><span class="muted small">Ausfälle</span><span class={`big ${injured.length >= 3 ? 'bad' : ''}`}>{injured.length}</span></div>
      <div class="tile"><span class="muted small">Verletzungen diese Saison</span><span class="big">{lost.count}</span><span class="small dim">{lost.total} Ausfalltage</span></div>
      <div class="tile"><span class="muted small">Hohes Risiko</span><span class={`big ${risks.some(r => r.level === 'hoch') ? 'bad' : 'good'}`}>{risks.filter(r => r.level === 'hoch').length}</span><span class="small dim">im nächsten Spiel</span></div>
    </div>
    <Card title="Verletzte Spieler">
      {injured.length ? <div class="grid" style={{ gap: 6 }}>{injured.map(p => <div class="list-item">
        <span class="pos">{p.pos}</span><a href={`#/player/${p.id}`}>{p.firstName[0]}. {p.lastName}</a><span class="muted small">{injuryLabel(p.injury!)}</span>
        <div class="spacer" /><span class="small">noch ca. {p.injury!.daysOut} Tage · zurück etwa {fmtDate(s, s.day + p.injury!.daysOut)}</span>
      </div>)}</div> : <Empty>Alle fit.</Empty>}
    </Card>
    <Card title={`Risiko im nächsten Spiel${opp ? ` (${g!.home === s.userTeamId ? 'vs' : '@'} ${opp.abbr}, ${fmtDate(s, g!.day)})` : ''}`}>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Spieler</th><th>Fitness</th><th class="r">Min</th><th>Risiko</th><th>Gründe</th><th class="c">Schonen</th></tr></thead>
        <tbody>{risks.map(r => <tr>
          <td><a href={`#/player/${r.p.id}`} style={{ color: 'inherit', fontWeight: 650 }}>{r.p.firstName[0]}. {r.p.lastName}</a> <span class="pos">{r.p.pos}</span></td>
          <td><Fitness p={r.p} /></td>
          <td class="r num">{Math.round(r.min)}</td>
          <td><span class={`pill small ${LV[r.level]}`}>{r.level}</span> <span class="small dim">{dec((r.perGame * 100), 1)} %</span></td>
          <td class="small muted">{r.why.join(', ') || '–'}</td>
          <td class="c"><input type="checkbox" checked={rest.has(r.p.id)} disabled={!g} onChange={() => { toggleRestNext(s, r.p.id); commit(); }} /></td>
        </tr>)}</tbody>
      </table></div>
      <div class="small dim" style={{ marginTop: 8 }}>Risiko = Wahrscheinlichkeit, sich im nächsten Spiel zu verletzen. Es steigt mit Minuten, Müdigkeit, Alter und Anfälligkeit{med < 55 ? ' (die Anfälligkeit erkennt erst eine bessere medizinische Abteilung)' : ''}. Geschonte Spieler setzen nur das nächste Spiel aus und erholen sich in der Zeit.</div>
    </Card>
  </div>;
}
