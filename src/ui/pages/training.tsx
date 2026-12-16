import { ov, potShown } from '../components';
import { dec } from '../../world/format';
import { useGame, commit } from '../store';
import { Card, Seg, RB } from '../components';
import { teamPlayers } from '../../world/state';
import { FOCUS, annualGrowth } from '../../world/manage';
import { staffRating, potRange } from '../../world/scouting';
import { DEV_TYPE_NAMES } from '../../engine/types';
import { useState } from 'preact/hooks';
import { toast } from '../components';
import { mentorQuality, qualityWord, canMentor, canBeMentee, assignMentor, endMentor, MAX_PAIRS } from '../../world/mentor';
import { Icon } from '../icons';
import { INTENSITY, trainInjuryChance, staffEffects } from '../../world/load';

export function TrainingPage() {
  const s = useGame();
  const ps = teamPlayers(s, s.userTeamId).sort((a, b) => Number(!!a.youth) - Number(!!b.youth) || b.ovr - a.ovr);
  const tt = s.teamTraining;
  const dev = staffRating(s, 'dev');
  const set = (f: () => void) => { f(); commit(); };
  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Training</h1><span class="muted small">Development-Coach: {dev}/99</span></div>
    <Card title="Team-Training">
      <div class="grid g2">
        <div><div class="small muted">Schwerpunkt</div><Seg value={tt.focus} onChange={v => set(() => { tt.focus = v; })} options={[['balanced', 'Ausgewogen'], ['offense', 'Offense'], ['defense', 'Defense'], ['shooting', 'Wurf'], ['physical', 'Athletik'], ['tactics', 'Taktik/IQ']]} /></div>
        <div><div class="small muted">Intensität</div><Seg value={tt.intensity} onChange={v => set(() => { tt.intensity = v; })} options={[1, 2, 3, 4].map(i => [i, INTENSITY[i].name] as [number, string])} />
          <div class="small dim" style={{ marginTop: 4 }}>{(() => { const i = INTENSITY[tt.intensity]; return tt.intensity === 2 ? 'Normale Belastung: volle Erholung, übliches Verletzungsrisiko im Training. Wer müde ist, verletzt sich auch im Spiel leichter.' : `Gegenüber Normal: Entwicklung ${i.growth >= 1 ? '+' : ''}${Math.round((i.growth - 1) * 100)} %, ${i.cap < 100 ? `Frische höchstens ${i.cap} %, langsamere Erholung` : 'schnellere Erholung'}, Verletzungsrisiko im Training ${i.risk ? `×${dec(i.risk / 0.5, 1)}` : 'fast null'}. Wer müde ist, verletzt sich auch im Spiel leichter.`; })()}</div></div>
      </div>
      {(() => { const e = staffEffects(s); const avg = ps.length ? ps.reduce((n, p) => n + p.fitness, 0) / ps.length : 100; return <div class="row small" style={{ gap: '6px 18px', flexWrap: 'wrap', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
        <span><span class="muted">Staff und Einrichtungen:</span> Entwicklung <b class={e.dev >= 0 ? 'good' : 'bad'}>{e.dev >= 0 ? '+' : ''}{e.dev} %</b></span>
        <span>Verletzungsrisiko im Training <b class={e.med <= 0 ? 'good' : 'bad'}>{e.med > 0 ? '+' : ''}{e.med} %</b></span>
        <span>Heilung und Erholung <b class={e.heal >= 0 ? 'good' : 'bad'}>{e.heal >= 0 ? '+' : ''}{e.heal} %</b></span>
        <span>Frische im Schnitt <b class={avg >= 85 ? 'good' : avg < 72 ? 'bad' : ''}>{Math.round(avg)} %</b></span>
        <a href="#/staff">Staff</a><a href="#/campus">Campus</a>
      </div>; })()}
    </Card>
    <MentorCard />
    <Card title="Individuelles Training">
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Spieler</th><th class="c">OVR</th><th class="c">POT</th><th class="r" title="OVR-Veränderung seit Saisonstart">Saison</th><th>Prognose/Jahr</th><th class="r" title="Frische (Fitness) heute">Frische</th><th class="r" title="Chance auf eine Trainingsverletzung pro Woche">Risiko/Wo.</th><th>Schwerpunkt</th><th>Intensität</th></tr></thead>
        <tbody>{ps.map(p => {
          const tr = s.training[p.id];
          const st = p.stats.find(x => x.season === s.season && !x.playoffs);
          const share = st && st.s.gp ? Math.min(1, st.s.min / st.s.gp / 34) : 0.3;
          const g = annualGrowth(p, s.season, dev, share, tr?.intensity ?? tt.intensity);
          const pr = potShown(s, p);
          const st0 = p.history.find(x => x.season === s.season);
          const d = st0 ? p.ovr - st0.ovr : 0;
          return <tr>
            <td><a href={`#/player/${p.id}`} style={{ color: 'inherit', fontWeight: 650 }}>{p.firstName[0]}. {p.lastName}</a> <span class="pos">{p.pos}</span> <span class="small dim">{s.season - p.born} J.{p.youth && <Icon n="sprout" size={13} class="good" title="Jugendspieler" />}</span></td>
            <td class="c"><RB v={ov(p)} size="sm" /></td><td class="c num muted">{pr[0]}–{pr[1]}</td>
            <td class="r num"><b class={d > 0 ? 'good' : d < 0 ? 'bad' : 'dim'}>{d > 0 ? '+' : ''}{d}</b></td>
            <td><span class={g > 0.5 ? 'good' : g < -0.5 ? 'bad' : 'muted'}>{g > 0.5 ? '▲' : g < -0.5 ? '▼' : '●'} {g > 0 ? '+' : ''}{dec(g, 1)}</span>{dev >= 70 && <span class="small dim"> · {DEV_TYPE_NAMES[p.hidden.devType]}</span>}</td>
            <td class="r num"><span class={p.fitness < 72 ? 'bad' : p.fitness < 85 ? 'warn' : ''}>{Math.round(p.fitness)} %</span></td>
            <td class="r num">{(() => { const r = trainInjuryChance(s, p) * 100; return <span class={r >= 1 ? 'bad' : r >= 0.5 ? 'warn' : 'dim'}>{r < 0.05 ? '–' : `${dec(r, 1)} %`}</span>; })()}</td>
            <td><select value={tr?.focus ?? ''} onChange={e => set(() => { const v = (e.target as HTMLSelectElement).value; s.training[p.id] = { focus: v || tt.focus, intensity: tr?.intensity ?? tt.intensity }; if (!v) delete s.training[p.id]; })}>
              <option value="">wie Team</option>{Object.entries(FOCUS).map(([k, f]) => <option value={k}>{f.name}</option>)}
            </select></td>
            <td><select value={tr?.intensity ?? ''} onChange={e => set(() => { const v = (e.target as HTMLSelectElement).value; s.training[p.id] = { focus: tr?.focus ?? tt.focus, intensity: v ? +v : tt.intensity }; })}>
              <option value="">wie Team</option>{[[1, 'Locker'], [2, 'Normal'], [3, 'Hart'], [4, 'Sehr hart']].map(([v, l]) => <option value={v}>{l}</option>)}
            </select></td>
          </tr>;
        })}</tbody>
      </table></div>
      <div class="small dim" style={{ marginTop: 8 }}>Prognose = erwartete OVR-Veränderung pro Jahr (Alter, Potenzial, Arbeitsmoral, Spielzeit, Coach). Spätzünder können später noch zulegen.</div>
    </Card>
  </div>;
}

function MentorCard() {
  const s = useGame();
  const ps = teamPlayers(s, s.userTeamId);
  const pairs = s.mentors ?? [];
  const mentors = ps.filter(p => !canMentor(s, p)).sort((a, b) => mentorQuality(b) - mentorQuality(a));
  const mentees = ps.filter(p => !canBeMentee(s, p)).sort((a, b) => a.born - b.born);
  const [m, setM] = useState(''); const [y, setY] = useState('');
  const stars = (q: number) => '★'.repeat(Math.max(0, Math.round((q + 0.5) / 1.7 * 5))).padEnd(5, '☆');
  const fmt = (v: number) => `${v >= 0 ? '+' : ''}${dec(v, 1)}`;
  return <Card title={`Mentoren (${pairs.length}/${MAX_PAIRS})`}>
    <div class="grid" style={{ gap: 10 }}>
      {pairs.map(x => { const a = s.players[x.mentor], b = s.players[x.mentee]; const q = mentorQuality(a); return <div class="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span><a href={`#/player/${a.id}`}>{a.firstName[0]}. {a.lastName}</a> <span class="dim small">→</span> <a href={`#/player/${b.id}`}>{b.firstName[0]}. {b.lastName}</a> <span class="small dim">{s.season - b.born} J.</span></span>
        <span class={`pill small ${q >= 0.5 ? 'good' : q < 0 ? 'bad' : ''}`}>{qualityWord(q)}</span>
        <span class="small muted">{x.weeks} Wochen · Work Ethic {fmt(x.we)} · Spielverständnis {fmt(x.iq)} · Einstellung {x.pro >= 0.5 ? 'besser' : x.pro <= -0.5 ? 'schlechter' : 'unverändert'}</span>
        <div class="spacer" /><button class="btn sm" onClick={() => { endMentor(s, x.mentee); commit(); }}>Beenden</button>
      </div>; })}
      {pairs.length < MAX_PAIRS && <div class="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={m} onChange={e => setM((e.target as HTMLSelectElement).value)}><option value="">Mentor wählen (27+)</option>{mentors.map(p => <option value={p.id}>{p.lastName} · {s.season - p.born} J. · {stars(mentorQuality(p))}</option>)}</select>
        <select value={y} onChange={e => setY((e.target as HTMLSelectElement).value)}><option value="">Schützling wählen (bis 23)</option>{mentees.map(p => <option value={p.id}>{p.lastName} · {s.season - p.born} J. · OVR {ov(p)}</option>)}</select>
        <button class="btn primary" disabled={!m || !y} onClick={() => { const r = assignMentor(s, m, y); toast(r.text); if (r.ok) { setM(''); setY(''); commit(); } }}>Zuteilen</button>
      </div>}
      <div class="small dim">Mentoren geben Work Ethic, Einstellung und Spielverständnis weiter, höchstens bis zu ihrem eigenen Niveau. Die Sterne zeigen, wie gut sich jemand eignet (Leadership, Work Ethic, Professionalität). Ein schlechtes Vorbild färbt auch ab. Fleißigere Spieler entwickeln sich schneller.</div>
    </div>
  </Card>;
}
