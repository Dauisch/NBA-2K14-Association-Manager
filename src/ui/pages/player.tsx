import { glLine } from '../../world/farm';
import { ChatBox } from './chat';
import { teamName } from '../../world/state';
import { Ratings2kCard } from '../ratings2k';
import { ov, ovAt, potShown, dayShown } from '../components';
import { ExtendModal } from './contracts';
import { OvrFixModal } from '../ovrfix';
import { Face } from '../portraits';
import { FaceDialog } from '../face-dialog';
import { dec } from '../../world/format';
import { combineRank } from '../../world/combine';
import { canLoan, loanOffers, loanOut, loanText } from '../../world/loan';
import { workoutOf } from '../../world/workout';
import { zoneProfile, ZONE_LABEL } from '../../world/analytics';
import { injuryLabel } from '../../world/season';
import { avgGrade, grade } from '../../world/season';
import { captainOf } from '../../world/chemistry';
import { gradeColor, ShotChart } from './game';
import { onShortlist, toggleShortlist } from '../../world/shortlist';
import { useGame, commit } from '../store';
import { RB, Card, Bar, Flag, TeamLink, Fitness, Morale, FormArrow, heightStr, contrast, Seg, toast, Modal } from '../components';
import type { Player, RatingKey, LeagueId, Pos } from '../../engine/types';
import { RATING_GROUPS, RATING_NAMES, POSITIONS, DEV_TYPE_NAMES } from '../../engine/types';
import { allPosRatings, archetype, dayRating } from '../../engine/ratings';
import { fmtMoney, fmtDate, type GameState } from '../../world/state';
import { potRange, knowledge, estAttr, scoutPlayer } from '../../world/scouting';
import { askingSalary, playerValue } from '../../world/manage';
import { NAT_NAMES } from '../../data/names';
import { useState } from 'preact/hooks';
import { advanced, teamTotals } from '../../world/advanced';
import { Icon } from '../icons';

function personality(s: GameState, p: Player): string[] {
  const k = knowledge(s, p);
  if (k < 40) return ['Noch zu wenig bekannt – Spieler scouten'];
  const h = p.hidden, r = p.ratings;
  const out: string[] = [];
  if (r.workEthic >= 75) out.push('Trainingsweltmeister'); else if (r.workEthic <= 35) out.push('Trainingsfaul');
  if (h.professionalism >= 75) out.push('Sehr professionell');
  if (h.ambition >= 75) out.push('Ehrgeizig');
  if (h.loyalty >= 75) out.push('Loyal'); else if (h.loyalty <= 25) out.push('Söldner');
  if (h.ego >= 75) out.push('Großes Ego'); else if (h.ego <= 30) out.push('Teamplayer');
  if (h.temperament >= 75) out.push('Hitzkopf'); else if (h.temperament <= 25) out.push('Ruhig');
  if (r.leadership >= 75) out.push('Leader');
  if (r.clutch >= 78) out.push('Clutch-Spieler');
  if (h.injuryProne >= 75 && k >= 60) out.push('Verletzungsanfällig');
  if (h.adaptability >= 75) out.push('Anpassungsfähig');
  if (!out.length) out.push('Unauffällig');
  return out;
}

function Radar({ p, s }: { p: Player; s: GameState }) {
  const groups = RATING_GROUPS.slice(0, 6);
  const vals = groups.map(g => g.keys.reduce((a, k) => a + estAttr(s, p, p.ratings[k], k), 0) / g.keys.length);
  const R = 80, cx = 110, cy = 100;
  const pt = (i: number, v: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / groups.length; return [cx + Math.cos(a) * R * v / 99, cy + Math.sin(a) * R * v / 99]; };
  return <svg viewBox="-40 -14 300 228" style={{ width: '100%', maxWidth: 320 }}>
    {[25, 50, 75, 99].map(l => <polygon points={groups.map((_, i) => pt(i, l).join(',')).join(' ')} fill="none" stroke="#ffffff18" />)}
    <polygon points={vals.map((v, i) => pt(i, v).join(',')).join(' ')} fill="color-mix(in srgb, var(--team) 40%, transparent)" stroke="var(--accent)" stroke-width="2" />
    {groups.map((g, i) => { const [x, y] = pt(i, 122); return <text x={x} y={y} fill="#98a0b3" font-size="10" text-anchor="middle" dominant-baseline="middle">{g.name} {Math.round(vals[i])}</text>; })}
  </svg>;
}

function History({ p }: { p: Player }) {
  const h = p.history.slice(-12);
  if (h.length < 2) return <div class="muted small">Verlauf erscheint ab der zweiten Saison.</div>;
  const W = 300, H = 110, min = Math.min(...h.map(x => x.ovr)) - 3, max = Math.max(...h.map(x => x.pot), ...h.map(x => x.ovr)) + 3;
  const X = (i: number) => 20 + (i * (W - 30)) / (h.length - 1), Y = (v: number) => H - 15 - ((v - min) / (max - min)) * (H - 25);
  return <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }}>
    <polyline points={h.map((x, i) => `${X(i)},${Y(x.ovr)}`).join(' ')} fill="none" stroke="var(--accent)" stroke-width="2.5" />
    {h.map((x, i) => <><circle cx={X(i)} cy={Y(x.ovr)} r="3" fill="var(--accent)" /><text x={X(i)} y={H - 2} font-size="9" fill="#6b7388" text-anchor="middle">{String(x.season).slice(2)}</text><text x={X(i)} y={Y(x.ovr) - 6} font-size="9" fill="#eee" text-anchor="middle">{x.ovr}</text></>)}
  </svg>;
}

/** Perzentile dieser Saison gegenüber allen Spielern der Liga mit genug Spielen. */
function LeagueCompare({ s, p }: { s: GameState; p: Player }) {
  const main = p.teamId ? s.teams[p.teamId].leagueId : undefined;
  const cur = p.stats.filter(x => x.season === s.season && !x.playoffs && x.teamId === p.teamId);
  const mine = cur.find(x => x.league === main) ?? cur[0];
  if (!mine || mine.s.gp < 5) return null;
  const pool = Object.values(s.players).map(x => x.stats.find(y => y.season === s.season && !y.playoffs && y.league === mine.league && y.teamId === x.teamId)).filter((x): x is NonNullable<typeof x> => !!x && x.s.gp >= Math.max(5, mine.s.gp * 0.4) && x.s.min / x.s.gp >= 10);
  if (pool.length < 20) return null;
  const per = (t: typeof mine.s, k: string): number | null => { const g = Math.max(1, t.gp); switch (k) {
    case 'pts': return t.pts / g; case 'reb': return (t.orb + t.drb) / g; case 'ast': return t.ast / g; case 'stl': return t.stl / g; case 'blk': return t.blk / g;
    case 'ts': { const a = t.fga + 0.44 * t.fta; return a >= 3 * g ? t.pts / (2 * a) * 100 : null; }
    case 'tp': return t.tpa >= 1.5 * g ? t.tpm / t.tpa * 100 : null;
    case 'tov': return t.tov / g;
    default: return null; } };
  const rows: [string, string, boolean][] = [['pts', 'Punkte', false], ['reb', 'Rebounds', false], ['ast', 'Assists', false], ['stl', 'Steals', false], ['blk', 'Blocks', false], ['ts', 'True Shooting', false], ['tp', 'Dreier-Quote', false], ['tov', 'Ballverluste (wenige = gut)', true]];
  return <Card title={`Im Ligavergleich (${s.leagues[mine.league as keyof typeof s.leagues].name})`}>
    <div class="cols2">{rows.map(([k, label, inv]) => {
      const v = per(mine.s, k); if (v === null) return null;
      const vals = pool.map(x => per(x.s, k)).filter((x): x is number => x !== null);
      const below = vals.filter(x => (inv ? x > v : x < v)).length;
      const pct = Math.round(below / Math.max(1, vals.length) * 100);
      return <div class="attr"><span>{label} <span class="small muted num">{dec(v, 1)}</span></span><span class="num small" style={{ fontWeight: 700, color: pct >= 80 ? 'var(--good)' : pct >= 40 ? 'var(--text)' : 'var(--bad)' }}>{pct}.</span><div class="bar"><i style={{ width: `${Math.max(3, pct)}%`, background: pct >= 80 ? 'var(--good)' : pct >= 40 ? 'var(--accent)' : 'var(--bad)' }} /></div></div>;
    })}</div>
    <div class="small dim" style={{ marginTop: 6 }}>Perzentil: Anteil der Liga-Spieler (mind. 10 Minuten pro Spiel), die schlechter sind. 90 = besser als 90 %.</div>
  </Card>;
}

export function PlayerPage({ id, tab }: { id: string; tab?: string }) {
  const s = useGame();
  const p = s.players[id];
  const [t, setT] = useState(tab ?? 'overview');
  const [loanOpen, setLoanOpen] = useState(false);
  const [extOpen, setExtOpen] = useState(false);
  const [fixOpen, setFixOpen] = useState(false);
  const [faceOpen, setFaceOpen] = useState(false);
  const stash = s.teams[s.userTeamId]?.leagueId === 'NBA';
  if (!p) return <div class="empty">Spieler nicht gefunden.</div>;
  const team = p.teamId ? s.teams[p.teamId] : null;
  const own = p.teamId === s.userTeamId;
  const pr = Object.fromEntries(POSITIONS.map(x => [x, ovAt(p, x)])) as Record<Pos, number>;
  const pot = potShown(s, p);
  const k = knowledge(s, p);
  const lgId = team?.leagueId ?? s.teams[s.userTeamId].leagueId;
  const cur = s.leagues[lgId].currency;
  const age = s.season - p.born;
  const colors = team ? team.colors : ['#444', '#888'];
  const [chatOpen, setChatOpen] = useState(false);
  const seasons = [...p.stats].sort((a, b) => a.season - b.season || Number(a.playoffs) - Number(b.playoffs));
  const liveRegYears = new Set(seasons.filter(x => !x.playoffs).map(x => x.season));
  const histRows = (p.careerHist ?? []).filter(r => !liveRegYears.has(r[0]));
  const saveAwards = (s.awards ?? []).filter(a => a.playerId === p.id);
  const draftLabel = p.draftInfo === 'UD'
    ? 'Undrafted'
    : p.draftInfo
      ? `Draft ${p.draftInfo[0]} · Rd. ${p.draftInfo[1]} · #${p.draftInfo[2]}`
      : null;

  return <div class="grid" style={{ gap: 14 }}>
    {chatOpen && <Modal wide onClose={() => setChatOpen(false)}><ChatBox p={p} bare /></Modal>}
    <div class="ph" style={{ ['--pc' as any]: colors[0] }}>
      <button class="face-edit" style={{ background: 'none', border: 0, padding: 0 }} title="Spielerbild: hochladen oder mit ComfyUI erzeugen" onClick={() => setFaceOpen(true)}><Face p={p} colors={colors} size={150} /><span class="face-edit-btn"><Icon n="image" size={16} /></span></button>
      {faceOpen && <FaceDialog s={s} p={p} onClose={() => setFaceOpen(false)} />}
      <div style={{ minWidth: 0 }}>
        <div class="row wrap" style={{ gap: 8 }}><h1 style={{ margin: 0, fontSize: 26 }}>{p.firstName} {p.lastName}</h1><span class="pos">{p.pos}</span>{p.youth && <span class="pill good">Jugend</span>}{p.injury && p.injury.daysOut > 0 && <span class="pill bad"><Icon e="✚" /> {injuryLabel(p.injury)}</span>}{p.transferListed && <span class="pill warn">Trade-Block</span>}{p.loan && <span class="pill" title={loanText(s, p)}>{p.loan.stash ? 'Rechte bei' : 'Leihe von'} {s.teams[p.loan.from]?.abbr}</span>}{p.teamId && captainOf(s, p.teamId)?.id === p.id && <span class="pill">Kapitän</span>}{avgGrade(p, s.season) !== null && <span class="pill" title="Durchschnittliche Spielnote dieser Saison">Ø Note {dec(avgGrade(p, s.season)!, 1)}</span>}</div>
        <div class="muted" style={{ marginTop: 4 }}><Flag nat={p.nat} />{NAT_NAMES[p.nat] ? ` ${NAT_NAMES[p.nat]} ·` : ''} {age} Jahre · {heightStr(p.heightCm)} · Spannweite {heightStr(p.wingspanCm)} · {p.weightKg} kg · {p.hand === 'L' ? 'Linkshänder' : 'Rechtshänder'}{draftLabel ? ` · ${draftLabel}` : ''}</div>
        <div class="row wrap" style={{ marginTop: 8, gap: 12 }}>
          {team ? <TeamLink t={team} /> : <span class="pill warn">Free Agent</span>}
          <span class="small muted">{archetype(p)}</span>
          {own && <span class="small">Fitness <Fitness p={p} /> · Moral <Morale p={p} /> · Form <FormArrow p={p} /></span>}
        </div>
      </div>
      <div class="row" style={{ gap: 14, textAlign: 'center' }}>
        <div title={s.ext2k && p.ext2k ? 'Gesamtwertung genau wie in NBA 2K14' : undefined}><RB v={ov(p)} size="lg" /><div class="small muted">OVR</div></div>
        <div><div class="rb lg" style={{ background: 'var(--panel3)', color: 'var(--text)', fontSize: 22 }}>{pot[0] === pot[1] ? pot[0] : `${pot[0]}-${pot[1]}`}</div><div class="small muted">POT</div></div>
        {own && <div><RB v={dayShown(p)} size="lg" /><div class="small muted">Heute</div></div>}
      </div>
    </div>

    {fixOpen && <OvrFixModal s={s} p={p} onClose={() => setFixOpen(false)} />}
    {extOpen && <ExtendModal p={p} onClose={() => setExtOpen(false)} />}
    {loanOpen && <Modal onClose={() => setLoanOpen(false)}>
      <h2>{p.firstName} {p.lastName} {stash ? 'in Europa parken' : 'verleihen'}</h2>
      <div class="small muted" style={{ marginBottom: 10 }}>{stash ? 'Draft-and-Stash: Er spielt eine Saison in Europa, die Rechte bleiben bei dir. Sein Rookie-Vertrag ruht, zählt nicht zum Cap und verlängert sich um das Jahr. Danach kommt er zurück.' : 'Er spielt bis Saisonende beim Leihklub, der das Gehalt zahlt, und sammelt Spielzeit. Danach kommt er automatisch zurück.'}</div>
      {loanOffers(s, p).length ? <div class="grid" style={{ gap: 8 }}>{loanOffers(s, p).map(o => { const t2 = s.teams[o.teamId]; return <div class="row" style={{ gap: 10, alignItems: 'center' }}>
        <TeamLink t={t2} /><span class="small muted">{s.leagues[t2.leagueId].name} · wäre Nr. {o.rank} im Kader{o.need ? ' · sucht einen ' + p.pos : ''}</span><div class="spacer" />
        <button class="btn sm team" onClick={() => { const r = loanOut(s, p, o.teamId); toast(r.text); setLoanOpen(false); commit(); }}>{stash ? 'Parken' : 'Verleihen'}</button>
      </div>; })}</div> : <div class="muted">Gerade findet sich kein Klub, bei dem er sicher spielen würde.</div>}
    </Modal>}
    <div class="row wrap">
      <Seg value={t} onChange={setT} options={[['overview', 'Attribute'], ['stats', 'Statistik'], ['persona', 'Persönlichkeit'], ['contract', 'Vertrag'], ['history', 'Verlauf']]} />
      <div class="spacer" />
      <button class="btn" onClick={() => setChatOpen(true)}><Icon e="💬" /> Gespräch</button>
      {own && <button class="btn" title="Vertrag verhandeln" onClick={() => setExtOpen(true)}><Icon n="contract" /> Vertrag</button>}
      {own && !canLoan(s, p) && <button class="btn" onClick={() => setLoanOpen(true)}>{stash ? 'In Europa parken' : 'Verleihen'}</button>}
      {!own && p.teamId && <a class="btn team" href={`#/market/trade/${p.id}`}><Icon e="🔄" /> Trade anfragen</a>}
      {!p.teamId && <a class="btn team" href={`#/market/fa/${p.id}`}><Icon e="✍️" /> Verpflichten</a>}
      {!own && <button class="btn" onClick={() => { toast(scoutPlayer(s, p)); commit(); }}><Icon e="🔭" /> Scouten</button>}
      {!own && <button class={`btn ${onShortlist(s, p.id) ? 'team' : ''}`} onClick={() => { toast(toggleShortlist(s, p.id) ? 'Auf die Beobachtungsliste gesetzt' : 'Von der Beobachtungsliste entfernt'); commit(); }}>{onShortlist(s, p.id) ? 'Beobachtet' : '☆ Beobachten'}</button>}
      <a class="btn" href={`#/compare/${p.id}`}><Icon e="⚖️" /> Vergleichen</a>
      <a class="btn ghost" href={`#/editor/${p.id}`}><Icon e="🛠️" /></a>
    </div>

    {t === 'overview' && <Ratings2kCard s={s} p={p} />}
    {t === 'overview' && <div class="pl-grid">
      <div class="grid" style={{ gap: 14 }}>
      <Card title="Positionen">
        <div class="pos-wrap"><div>
        {POSITIONS.map(pos => <div class="attr"><span><b>{pos}</b> <span class="small muted">{({ PG: 'Point Guard', SG: 'Shooting Guard', SF: 'Small Forward', PF: 'Power Forward', C: 'Center' })[pos]}</span></span><RB v={pr[pos]} size="sm" /><Bar v={pr[pos]} /></div>)}
        </div><div class="pos-radar"><Radar p={p} s={s} /></div></div>
      </Card>
      {((p.careerAwards?.length ?? 0) > 0 || saveAwards.length > 0) && <Card title="Karriere-Auszeichnungen">
        <div class="row wrap" style={{ gap: 6 }}>
          {(p.careerAwards ?? []).map(a => <span class="pill warn"><Icon e="🏆" /> {a}</span>)}
          {saveAwards.map(a => <span class="pill good"><Icon e="🏅" /> {a.award} ({a.season})</span>)}
        </div>
      </Card>}
      </div>
      <div class="attr-grid">
      {RATING_GROUPS.map(g => <Card title={g.name}>
        {g.keys.map((key: RatingKey) => { const v = estAttr(s, p, p.ratings[key], key); return <div class="attr"><span>{RATING_NAMES[key]}</span><span>{k < 90 && !own ? <span class="small dim">~</span> : null}<RB v={v} size="sm" /></span><Bar v={v} /></div>; })}
      </Card>)}
      </div>
    </div>}

    {t === 'persona' && <div class="grid g2">
      <Card title="Persönlichkeit" right={<button class="btn sm primary" onClick={() => setChatOpen(true)}><Icon e="💬" /> Gespräch führen</button>}>
        <div class="row wrap">{personality(s, p).map(x => <span class="pill">{x}</span>)}</div>
        {((p.careerAwards?.length ?? 0) > 0 || saveAwards.length > 0) && <div class="row wrap" style={{ marginTop: 10, gap: 6 }}>
          {(p.careerAwards ?? []).map(a => <span class="pill warn"><Icon e="🏆" /> {a}</span>)}
          {saveAwards.map(a => <span class="pill good"><Icon e="🏅" /> {a.award} {a.season}</span>)}
        </div>}
        {(s.potm ?? []).some(x => x.playerId === p.id) && <div class="row wrap" style={{ marginTop: 6 }}>{(s.potm ?? []).filter(x => x.playerId === p.id).map(x => <span class="pill" title={x.line}><Icon e="🌟" /> Spieler des Monats {fmtDate(s, x.day - 15, { month: 'short', year: '2-digit' })}</span>)}</div>}
        <div class="small muted" style={{ marginTop: 10 }}>Kenntnisstand: {Math.round(k)}%{k >= 70 ? ` · Entwicklungstyp: ${DEV_TYPE_NAMES[p.hidden.devType]}` : ''}</div>
        {p.mood && <div class="small" style={{ marginTop: 6 }}>Zuletzt: {p.mood}</div>}
      </Card>
    </div>}
    {t === 'stats' && (() => { const l = glLine(s, p); return l && <Card title={`G League ${s.season - 1}/${String(s.season).slice(2)}`}><div class="row small" style={{ gap: '6px 18px', flexWrap: 'wrap' }}><span>{l.gp} Spiele</span><span><b class="num">{dec(l.min / l.gp, 1)}</b> Min</span><span><b class="num">{dec(l.pts / l.gp, 1)}</b> Pkt</span><span><b class="num">{dec(l.reb / l.gp, 1)}</b> Reb</span><span><b class="num">{dec(l.ast / l.gp, 1)}</b> Ast</span><span class="muted">Bestwert {l.best} Punkte</span></div></Card>; })()}
    {t === 'stats' && <Card title="Karriere-Statistik">
      {seasons.length === 0 && histRows.length === 0 ? <div class="muted">Noch keine Spiele.</div> : (() => {
        const regCount = histRows.length + seasons.filter(x => !x.playoffs).length;
        let totGp = 0, totMin = 0, totPts = 0, totReb = 0, totAst = 0;
        for (const r of histRows) { totGp += r[2]; totMin += r[2] * r[3]; totPts += r[2] * r[4]; totReb += r[2] * r[5]; totAst += r[2] * r[6]; }
        for (const x of seasons) { if (x.playoffs) continue; totGp += x.s.gp; totMin += x.s.min; totPts += x.s.pts; totReb += x.s.orb + x.s.drb; totAst += x.s.ast; }
        return <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>Saison</th><th>Team</th><th>Liga</th><th class="r">Sp</th><th class="r">Min</th><th class="r">Pkt</th><th class="r">Reb</th><th class="r">Ast</th><th class="r">Stl</th><th class="r">Blk</th><th class="r">FG%</th><th class="r">3P%</th><th class="r">FT%</th></tr></thead>
          <tbody>
            {histRows.map(r => <tr class="muted">
              <td>{r[0] - 1}/{String(r[0]).slice(2)}</td><td>{r[1]}</td><td class="small dim">NBA</td><td class="r num">{r[2]}</td>
              <td class="r num">{dec(r[3], 1)}</td><td class="r num">{dec(r[4], 1)}</td><td class="r num">{dec(r[5], 1)}</td><td class="r num">{dec(r[6], 1)}</td>
              <td class="r num dim">–</td><td class="r num dim">–</td>
              <td class="r num">{r[7] ? dec(r[7], 1) : '–'}</td><td class="r num">{r[8] ? dec(r[8], 1) : '–'}</td><td class="r num dim">–</td>
            </tr>)}
            {seasons.map(x => { const g = Math.max(1, x.s.gp); const tm = s.teams[x.teamId]; return <tr>
              <td>{x.season - 1}/{String(x.season).slice(2)}{x.playoffs ? ' PO' : ''}</td><td>{tm ? tm.abbr : '?'}</td><td class="small muted">{s.leagues[x.league as LeagueId]?.name ?? x.league}</td><td class="r num">{x.s.gp}</td>
              <td class="r num">{dec((x.s.min / g), 1)}</td><td class="r num">{dec((x.s.pts / g), 1)}</td><td class="r num">{dec(((x.s.orb + x.s.drb) / g), 1)}</td><td class="r num">{dec((x.s.ast / g), 1)}</td>
              <td class="r num">{dec((x.s.stl / g), 1)}</td><td class="r num">{dec((x.s.blk / g), 1)}</td>
              <td class="r num">{x.s.fga ? dec((x.s.fgm / x.s.fga * 100), 1) : '–'}</td><td class="r num">{x.s.tpa ? dec((x.s.tpm / x.s.tpa * 100), 1) : '–'}</td><td class="r num">{x.s.fta ? dec((x.s.ftm / x.s.fta * 100), 1) : '–'}</td>
            </tr>; })}
            {regCount >= 2 && totGp > 0 && <tr style={{ borderTop: '2px solid var(--line)', fontWeight: 700 }}>
              <td colSpan={3}>Karriere-Ø (Hauptrunde)</td><td class="r num">{totGp}</td>
              <td class="r num">{dec(totMin / totGp, 1)}</td><td class="r num">{dec(totPts / totGp, 1)}</td><td class="r num">{dec(totReb / totGp, 1)}</td><td class="r num">{dec(totAst / totGp, 1)}</td>
              <td class="r num dim">–</td><td class="r num dim">–</td><td class="r num dim">–</td><td class="r num dim">–</td><td class="r num dim">–</td>
            </tr>}
          </tbody></table></div>;
      })()}
    </Card>}
    {t === 'overview' && p.combine && (() => { const cb = p.combine; const rows: [string, string, keyof typeof cb, boolean][] = [
        ['Größe', `${cb.height} cm`, 'height', false], ['Spannweite', `${cb.wing} cm (${cb.wing - cb.height >= 0 ? '+' : ''}${cb.wing - cb.height})`, 'wing', false], ['Reichhöhe im Stand', `${cb.reach} cm`, 'reach', false],
        ['Max. Vertikalsprung', `${dec(cb.vert, 1).replace('.', ',')} cm`, 'vert', false], ['¾-Feld-Sprint', `${dec(cb.sprint, 2).replace('.', ',')} s`, 'sprint', true], ['Lane Agility', `${dec(cb.lane, 2).replace('.', ',')} s`, 'lane', true], ['Bankdrücken 84 kg', `${cb.bench} Wdh.`, 'bench', false]];
      return <Card title={`Draft Combine ${cb.season}`}><table class="tbl small"><tbody>{rows.map(([l, v, k, low]) => { const [r, n] = combineRank(s, p, k, low); return <tr><td>{l}</td><td class="r num"><b>{v}</b></td><td class={`r num ${r <= Math.ceil(n * 0.15) ? 'good' : r > n * 0.85 ? 'bad' : 'muted'}`}>{n > 1 ? `#${r} von ${n}` : ''}</td></tr>; })}</tbody></table></Card>; })()}
    {t === 'overview' && (() => { const w = workoutOf(s, p.id); return w ? <Card title="Probetraining">
      <div class="grid small" style={{ gap: 4 }}><div><b>Charakter:</b> {w.character}</div><div><b>Medizin:</b> {w.medical}</div><div><b>Athletik:</b> {w.athletic}</div>{w.flags.length > 0 && <div class="muted">{w.flags.join(' · ')}</div>}</div>
    </Card> : null; })()}
    {t === 'stats' && <LeagueCompare s={s} p={p} />}
    {t === 'stats' && (() => { const z = s.analytics?.season === s.season ? s.analytics.players[p.id] : undefined; if (!z) return null; const prof = zoneProfile(z); const team = zoneProfile(s.analytics!.team); return <Card title="Wurfzonen (Saison, eigene Spiele)">
      <div class="grid" style={{ gap: 6 }}>{prof.map((x, i) => <div class="row small" style={{ gap: 8, alignItems: 'center' }}>
        <span style={{ width: 110 }}>{ZONE_LABEL[x.zone]}</span>
        <div class="bar" style={{ flex: 1 }}><i style={{ width: `${x.share}%`, background: 'var(--accent)' }} /></div>
        <span class="num" style={{ width: 160, textAlign: 'right' }}>{x.att} Würfe · <b class={x.att >= 5 ? (x.pct >= team[i].pct + 3 ? 'good' : x.pct <= team[i].pct - 3 ? 'bad' : '') : 'dim'}>{x.att ? dec(x.pct, 0) : '–'}%</b> <span class="dim">(Team {dec(team[i].pct, 0)}%)</span></span>
      </div>)}</div>
    </Card>; })()}
    {t === 'stats' && (() => { const sh = Object.values(s.stored).flatMap(g => g.shots.filter(x => x.pid === p.id)); if (sh.length < 3) return null; const m = sh.filter(x => x.made).length; const games = Object.values(s.stored).filter(g => g.shots.some(x => x.pid === p.id)).length;
      return <Card title="Wurfbild (letzte Spiele)" right={<span class="small muted num">{m}/{sh.length} · {Math.round(m / sh.length * 100)} % · {games} Sp.</span>}><ShotChart shots={sh} color={p.teamId ? s.teams[p.teamId]?.colors[0] ?? '#e8742a' : '#e8742a'} /></Card>; })()}
    {t === 'stats' && seasons.length > 0 && <Card title="Erweiterte Werte">
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Saison</th><th>Team</th><th class="r" title="True Shooting">TS%</th><th class="r">eFG%</th><th class="r" title="Usage">USG%</th><th class="r">AST%</th><th class="r">TOV%</th><th class="r">3PAr</th><th class="r">FTr</th><th class="r">A/TO</th><th class="r" title="Game Score pro Spiel">GmSc</th><th class="r">+/-</th></tr></thead>
        <tbody>{seasons.map(x => { const a = advanced(x.s, teamTotals(s, x.teamId, x.season, x.playoffs)); const tm = s.teams[x.teamId]; return <tr>
          <td>{x.season - 1}/{String(x.season).slice(2)}{x.playoffs ? ' PO' : ''}</td><td>{tm ? tm.abbr : '?'}</td>
          <td class="r num">{dec(a.ts, 1)}</td><td class="r num">{dec(a.efg, 1)}</td><td class="r num">{dec(a.usg, 1)}</td><td class="r num">{dec(a.astPct, 1)}</td>
          <td class="r num">{dec(a.tovPct, 1)}</td><td class="r num">{dec(a.tpar, 0)}</td><td class="r num">{dec(a.ftr, 0)}</td><td class="r num">{dec(a.astTo, 2)}</td>
          <td class="r num"><b>{dec(a.gmsc, 1)}</b></td><td class="r num">{a.pm > 0 ? '+' : ''}{dec(a.pm, 1)}</td>
        </tr>; })}</tbody></table></div>
    </Card>}

    {t === 'stats' && (() => {
      const log = Object.values(s.stored).map(st => { const g = s.games.find(x => x.id === st.id); if (!g) return null; const side: 0 | 1 | null = st.box[0].some(b => b.id === p.id) ? 0 : st.box[1].some(b => b.id === p.id) ? 1 : null; if (side === null || !g.score) return null; const b = st.box[side].find(x => x.id === p.id)!; const opp = s.teams[side === 0 ? g.away : g.home]; const won = g.score[side] > g.score[(1 - side) as 0 | 1]; return { g, b, opp, won, side }; }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.g.day - a.g.day).slice(0, 15);
      if (!log.length) return null;
      const mx = Math.max(10, ...log.map(x => x.b.pts));
      return <Card title="Letzte Spiele">
        <div class="row" style={{ alignItems: 'flex-end', gap: 3, height: 64, marginBottom: 10 }}>{[...log].reverse().map(x => <div title={`${x.b.pts} Pkt vs ${x.opp.abbr}`} style={{ flex: 1, height: `${Math.max(4, x.b.pts / mx * 100)}%`, background: x.won ? 'var(--good)' : 'var(--bad)', opacity: .8, borderRadius: 3 }} />)}</div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Datum</th><th>Gegner</th><th>Erg.</th><th class="r">Min</th><th class="r">Pkt</th><th class="r">Reb</th><th class="r">Ast</th><th class="r">FG</th><th class="r">3P</th><th class="r">+/-</th><th class="r">Note</th></tr></thead>
          <tbody>{log.map(x => <tr><td class="small">{fmtDate(s, x.g.day, { day: 'numeric', month: 'short' })}</td><td>{x.side === 0 ? 'vs' : '@'} {x.opp.abbr}</td>
            <td><a href={`#/game/${x.g.id}`} class={x.won ? 'good' : 'bad'}>{x.won ? 'S' : 'N'} {x.g.score![x.side]}:{x.g.score![(1 - x.side) as 0 | 1]}</a></td>
            <td class="r num">{Math.round(x.b.sec / 60)}</td><td class="r num"><b>{x.b.pts}</b></td><td class="r num">{x.b.orb + x.b.drb}</td><td class="r num">{x.b.ast}</td>
            <td class="r num">{x.b.fgm}/{x.b.fga}</td><td class="r num">{x.b.tpm}/{x.b.tpa}</td><td class="r num">{x.b.pm > 0 ? '+' : ''}{x.b.pm}</td><td class="r num" style={{ fontWeight: 700, color: grade(x.b) !== null ? gradeColor(grade(x.b)!) : undefined }}>{dec(grade(x.b), 1)}</td></tr>)}</tbody></table></div>
        <div class="small dim" style={{ marginTop: 6 }}>Ausführliche Spielberichte gibt es für die letzten 40 Spiele deines Teams.</div>
      </Card>;
    })()}
    {t === 'contract' && <div class="grid g2">
      <Card title="Vertrag" right={own && <button class="btn sm primary" onClick={() => setExtOpen(true)}><Icon n="contract" /> Verhandeln</button>}>
        {p.contract ? <dl class="kv">
          <dt>Gehalt</dt><dd class="num">{fmtMoney(p.contract.salary, cur)} / Saison</dd>
          <dt>Läuft bis</dt><dd>Saisonende {p.contract.expires}{p.contract.option && ` (${p.contract.option === 'player' ? 'Spieleroption' : 'Teamoption'} aufs letzte Jahr)`}{p.contract.noTrade && '· No-Trade-Klausel'}</dd>
          {p.contract.rookie && <><dt>Art</dt><dd>Rookie-Vertrag</dd></>}
        </dl> : <div class="muted">Kein Vertrag (Free Agent).</div>}
      </Card>
      <Card title="Marktwert (Einschätzung)">
        <dl class="kv">
          <dt>Gehaltsforderung</dt><dd class="num">{fmtMoney(askingSalary(s, p, lgId), cur)}</dd>
          {p.intl && <><dt>Nationalteam</dt><dd>{p.intl.caps} Länderspiele · {dec((p.intl.pts / Math.max(1, p.intl.caps)), 1)} Pkt{p.intl.medals.length ? ` · ${p.intl.medals.join(', ')}` : ''}</dd></>}
          {p.contract && (() => { const r = p.contract.salary / Math.max(1, askingSalary(s, p, lgId)); return <><dt>Vertrag vs. Markt</dt><dd class={r <= 0.85 ? 'good' : r >= 1.2 ? 'bad' : ''}>{r <= 0.85 ? `günstig (${Math.round((1 - r) * 100)} % unter Marktwert)` : r >= 1.2 ? `teuer (${Math.round((r - 1) * 100)} % über Marktwert)` : 'fair bezahlt'}</dd></>; })()}
          <dt>Wert-Index</dt><dd class="num">{dec(playerValue(p, s.season), 1)}</dd>
          <dt>Nationalität</dt><dd><span class="nat">{p.nat}</span> {NAT_NAMES[p.nat] ?? ''}</dd>
        </dl>
      </Card>
    </div>}

    {t === 'history' && (draftLabel || (p.careerAwards?.length ?? 0) > 0 || saveAwards.length > 0 || histRows.length > 0) && <Card title="Karriere-Historie & Auszeichnungen">
      <div class="grid" style={{ gap: 10 }}>
        {draftLabel && <div class="small"><b>Draft:</b> {draftLabel}</div>}
        {(() => {
          const stints: { abbr: string; from: number; to: number }[] = [];
          const pushStint = (abbr: string, yr: number) => {
            const last = stints[stints.length - 1];
            if (last && last.abbr === abbr) last.to = Math.max(last.to, yr);
            else stints.push({ abbr, from: yr, to: yr });
          };
          for (const r of histRows) pushStint(r[1], r[0]);
          for (const x of seasons) { if (!x.playoffs) { const tm = s.teams[x.teamId]; if (tm) pushStint(tm.abbr, x.season); } }
          if (team) pushStint(team.abbr, s.season);
          return stints.length > 0 && <div class="small"><b>Stationen:</b> {stints.map((st, i) => <span key={i}>{i > 0 ? ' → ' : ''}<b>{st.abbr}</b> <span class="muted">({st.from === st.to ? st.from : `${st.from}–${st.to}`})</span></span>)}</div>;
        })()}
        {((p.careerAwards?.length ?? 0) > 0 || saveAwards.length > 0) && <div class="row wrap" style={{ gap: 6 }}>
          {(p.careerAwards ?? []).map(a => <span class="pill warn"><Icon e="🏆" /> {a}</span>)}
          {saveAwards.map(a => <span class="pill good"><Icon e="🏅" /> {a.award} ({a.season})</span>)}
        </div>}
      </div>
    </Card>}
    {t === 'history' && <Card title="OVR-Verlauf"><History p={p} /></Card>}
    {t === 'history' && <Card title="Verletzungshistorie">
      {!p.injuryLog?.length ? <div class="muted small">Keine Verletzungen seit Spielbeginn.</div> : <>
        {[...p.injuryLog].reverse().map(x => <div class="list-item small"><span class="muted num" style={{ width: 70 }}>{x.season - 1}/{String(x.season).slice(2)}</span><span>{x.name}</span><div class="spacer" /><span class={`num ${x.days >= 30 ? 'bad' : x.days >= 10 ? 'warn' : 'muted'}`}>{x.days} Tage</span></div>)}
        <div class="small dim" style={{ marginTop: 6 }}>Insgesamt {p.injuryLog.reduce((a, x) => a + x.days, 0)} Tage verpasst in {p.injuryLog.length} Verletzung{p.injuryLog.length === 1 ? '' : 'en'}.</div>
      </>}
    </Card>}
  </div>;
}
