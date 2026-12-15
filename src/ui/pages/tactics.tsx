import { ov } from '../components';
import { CoachLink } from '../coach';
import { dec } from '../../world/format';
import { presets, savePreset, deletePreset, presetPatch } from '../../world/presets';
import { useState } from 'preact/hooks';
import { useGame, commit, go } from '../store';
import { Card, Seg, RB, Fitness, contrast, DayRB, Stars, Bar, toast } from '../components';
import type { Player, Pos } from '../../engine/types';
import { POSITIONS } from '../../engine/types';
import { posRating, dayRating } from '../../engine/ratings';
import { teamPlayers } from '../../world/state';
import { activeRoster, headCoach } from '../../world/season';
import { stars } from '../../data/generate';
import { TacticsEditor } from '../tactics-editor';
import { coachSystem, famOf } from '../../world/tactics';
import { ACT_NAMES, SYSTEMS, SCHEMES } from '../../engine/playbook';
import { skills, type SkillKey } from '../../engine/skills';
import { Icon } from '../icons';
import { COURT_FIBA, COURT_NBA } from '../court-draw';
import { draggable } from '../dnd';
import { Face } from '../portraits';

/** Kurze Erklärung + Empfehlung je Taktik-Regler, berechnet aus dem eigenen Kader im Vergleich zur Liga. */
function useAdvice(s: ReturnType<typeof useGame>, players: Player[]) {
  const lg = s.leagues[s.teams[s.userTeamId].leagueId];
  const top = players.slice(0, 8).map(skills);
  const rel = (k: SkillKey) => top.length ? top.reduce((a, x) => a + x[k], 0) / top.length - lg.ctx[k] : 0;
  const three = rel('three'), stamina = rel('stamina'), perD = rel('perD'), intD = rel('intD'), steal = rel('steal'), rim = rel('rim');
  const tag = (v: number, good: string, bad: string) => (v > 2 ? `${good}` : v < -2 ? `${bad}` : 'Dein Kader liegt hier im Liga-Schnitt.');
  return {
    pace: `Mehr Tempo = mehr Angriffe und Fastbreaks, kostet aber Kraft. ${tag(stamina, 'Dein Kader hat viel Ausdauer: schnelles Spiel passt.', 'Wenig Ausdauer: lieber langsamer spielen.')}`,
    threes: `Mehr Dreier = höhere Streuung, mehr Punkte bei guten Schützen. ${tag(three - rim * 0.5, 'Gute Schützen: mehr Dreier lohnen sich.', 'Schwache Schützen: lieber zum Korb ziehen.')}`,
    defense: `Mann-Mann ist solide. Zone schützt die Zone, gibt aber Dreier frei. Switch braucht vielseitige Verteidiger. ${perD > intD + 3 ? 'Starke Flügelverteidigung: Switch passt.' : intD > perD + 3 ? 'Starke Innenverteidigung: Zone kann passen.' : ''}`,
    pressure: `Aggressiv = mehr Ballgewinne, aber mehr Fouls und Freiwürfe für den Gegner. ${tag(steal, 'Viele Balldiebe: Druck lohnt sich.', 'Wenig Balldiebe: Druck bringt eher Fouls.')}`,
    priority: 'Bei „Junge Spieler entwickeln“ bekommen Talente mehr Minuten (wichtig für ihr Wachstum), dafür sinkt die Siegchance etwas.',
  };
}

/** Maßstabsgetreues Halbfeld (FIBA bzw. NBA) als SVG in Metern: Grundlinie oben, Mittellinie unten */
function HalfCourt({ ruleset, color }: { ruleset: string; color: string }) {
  const C = ruleset === 'NBA' ? COURT_NBA : COURT_FIBA; const HW = C.Wd / 2, HL = C.L / 2, H = C.Wd * 14 / 15;
  const lw = 0.07;
  return <svg viewBox={`${-HW} 0 ${C.Wd} ${H}`} preserveAspectRatio="xMidYMid slice" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
    <rect x={-HW} y={0} width={C.Wd} height={H} fill="#c98b4a" />
    {Array.from({ length: 22 }, (_, i) => <rect x={-HW + i * 0.7} y={0} width={0.35} height={H} fill="#0000000f" />)}
    <rect x={-C.key / 2} y={0} width={C.key} height={C.ft} fill={color + '40'} />
    <circle cx={0} cy={HL} r={C.center} fill={color + '55'} />
    <g stroke="#fffffff0" stroke-width={lw} fill="none">
      <rect x={-HW + lw / 2} y={lw / 2} width={C.Wd - lw} height={HL} />
      <rect x={-C.key / 2} y={0} width={C.key} height={C.ft} />
      <path d={`M ${-C.ftR} ${C.ft} A ${C.ftR} ${C.ftR} 0 0 0 ${C.ftR} ${C.ft}`} />
      <path d={`M ${-C.ftR} ${C.ft} A ${C.ftR} ${C.ftR} 0 0 1 ${C.ftR} ${C.ft}`} stroke-dasharray="0.3 0.25" />
      <path d={`M ${-C.cornerY} 0 L ${-C.cornerY} ${C.cornerLen} L ${-C.cornerY} ${C.cornerLen} A ${C.three} ${C.three} 0 0 0 ${C.cornerY} ${C.cornerLen} L ${C.cornerY} 0`} />
      <path d={`M ${-C.nc} ${C.rim} A ${C.nc} ${C.nc} 0 0 0 ${C.nc} ${C.rim}`} />
      {C.hashes.flatMap(d => [-1, 1].map(sy => <line x1={sy * C.key / 2} y1={d} x2={sy * (C.key / 2 + 0.2)} y2={d} />))}
      {[-1, 1].map(sy => <line x1={sy * HW} y1={C.side} x2={sy * (HW - 0.25)} y2={C.side} />)}
      <circle cx={0} cy={HL} r={C.center} />
    </g>
    <line x1={-C.bbW / 2} y1={C.bb} x2={C.bbW / 2} y2={C.bb} stroke="#fff" stroke-width={0.1} />
    <line x1={0} y1={C.bb} x2={0} y2={C.rim - 0.23} stroke="#fff" stroke-width={0.06} />
    <circle cx={0} cy={C.rim} r={0.23} fill="none" stroke="#ff6a00" stroke-width={0.07} />
  </svg>;
}
const SLOT_XY: Record<Pos, [number, number]> = { PG: [50, 78], SG: [83, 58], SF: [17, 58], PF: [70, 28], C: [33, 22] };

/** Aufstellung, die der Coach wählen würde. */
export function autoStarters(players: Player[]): Player[] {
  const out: Player[] = []; const used = new Set<string>();
  for (const i of [4, 0, 3, 1, 2]) {
    let best: Player | null = null, bv = -1;
    for (const p of players) { if (used.has(p.id) || (p.injury && p.injury.daysOut > 0)) continue; const v = posRating(p.ratings, p.heightCm, POSITIONS[i]) + (dayRating(p) - p.ovr); if (v > bv) { bv = v; best = p; } }
    if (best) { out[i] = best; used.add(best.id); }
  }
  return out;
}

type TView = 'lineup' | 'system' | 'roles' | 'report';
export function TacticsPage({ tab }: { tab?: string }) {
  const [view, setView] = useState<TView>((['lineup', 'system', 'roles', 'report'].includes(tab ?? '') ? tab : 'lineup') as TView);
  const s = useGame();
  const team = s.teams[s.userTeamId];
  const tac = team.tactics;
  const roster = teamPlayers(s, team.id).filter(p => !p.youth);
  const [sel, setSel] = useState<string | null>(null);
  const coach = headCoach(s, team.id);
  const starters: Player[] = tac.starters ? tac.starters.map(id => s.players[id]).filter(Boolean) : autoStarters(activeRoster(s, team.id));
  const bench = roster.filter(p => !starters.includes(p)).sort((a, b) => ov(b) - ov(a));
  const set = (f: () => void) => { f(); commit(); };
  const adv = useAdvice(s, [...roster].sort((a, b) => ov(b) - ov(a)));
  const lastG = [...s.games].reverse().find(g => g.played && g.tac && (g.home === team.id || g.away === team.id));
  const lastTac = lastG?.tac; const lastSide = lastG?.home === team.id ? 0 : 1;

  /** Zwei Spieler tauschen (Starter–Starter tauscht die Positionen, Starter–Bank wechselt ein). false = beide auf der Bank. */
  function swap(a: string, b: string): boolean {
    const cur = starters.map(p => p.id);
    const i = cur.indexOf(a), j = cur.indexOf(b);
    if (i >= 0 && j >= 0) { [cur[i], cur[j]] = [cur[j], cur[i]]; }
    else if (i >= 0) cur[i] = b; else if (j >= 0) cur[j] = a;
    else return false;
    set(() => { tac.starters = cur; });
    return true;
  }
  function tap(id: string) {
    if (!sel) { setSel(id); return; }
    if (sel === id) { setSel(null); return; }
    if (!swap(sel, id)) { setSel(id); return; }
    setSel(null);
  }
  const dnd = (id: string) => draggable(id, (a, b) => { setSel(null); swap(a, b); });
  const faces = !!s.settings.tacFaces;
  /** Kreis eines Spielers: Gesicht (falls gewählt und vorhanden) oder Trikotnummer */
  const tok = (p: Player) => <div style={{ width: 54, height: 54, borderRadius: '50%', margin: '0 auto', boxShadow: sel === p.id ? '0 0 0 4px var(--accent)' : '0 3px 8px #0006' }}>
    {faces && p.ext2k?.pt !== undefined ? <Face p={p} colors={[team.colors[0], sel === p.id ? '#fff' : team.colors[1]]} size={54} />
      : <div style={{ width: 54, height: 54, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: team.colors[0], border: `3px solid ${sel === p.id ? '#fff' : team.colors[1]}`, color: contrast(team.colors[0]), fontWeight: 900, fontSize: 20 }}>{p.jersey}</div>}
  </div>;

  return <div class="grid" style={{ gap: 14 }}>
    <div class="page-h"><h1>Taktik & Aufstellung</h1><div class="spacer" />
      <span class="small muted">Head Coach: <b style={{ color: 'var(--text)' }}><CoachLink c={coach} /></b> {coach && <Stars n={stars(coach.rating)} />}</span>
    </div>
    <div class="tac-tabs"><Seg value={view} onChange={v => { setView(v); history.replaceState(null, '', `#/tactics/${v}`); }} options={[['lineup', 'Aufstellung'], ['system', 'Spielsystem'], ['roles', 'Rollen & Vorgaben'], ['report', 'Auswertung']]} /></div>
    {view === 'lineup' && <><div class="grid g2">
      <Card title="Starting Five" right={<div class="row" style={{ gap: 8 }}>{!tac.starters && <span class="small muted">Aufstellung vom Coach</span>}<button class="btn sm" title="Die Starting Five so setzen, wie dein Head Coach sie aufstellen würde" disabled={!tac.starters} onClick={() => set(() => { tac.starters = null; })}><Icon n="staff" /> Empfehlung vom Coach</button></div>}>
        <div class="row" style={{ alignItems: 'flex-start', gap: 8 }}>
        <div class="court-wrap" style={{ flex: 1 }}>
          <HalfCourt ruleset={s.leagues[team.leagueId]?.ruleset ?? 'FIBA'} color={team.colors[0]} />
          {POSITIONS.map((pos, i) => { const p = starters[i]; const [x, y] = SLOT_XY[pos]; return p && <button key={pos} {...dnd(p.id)} class="court-tok" onClick={() => tap(p.id)} style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, transform: 'translate(-50%,-50%)', background: 'none', border: 0, cursor: 'pointer', textAlign: 'center', color: '#fff' }}>
            {tok(p)}
            <div style={{ background: '#000b', borderRadius: 6, padding: '1px 6px', marginTop: 3, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>{pos} · <span class="plink" onClick={e => { e.stopPropagation(); go(`/player/${p.id}`); }}>{p.lastName}</span> <span style={{ color: 'var(--accent2)' }}>{posRating(p.ratings, p.heightCm, pos)}</span></div>
          </button>; })}
        </div>
        <div class="tok-mode">
          <button class={faces ? '' : 'on'} title="Trikotnummern" onClick={() => set(() => { s.settings.tacFaces = false; })}>#</button>
          <button class={faces ? 'on' : ''} title="Gesichter" onClick={() => set(() => { s.settings.tacFaces = true; })}><Icon n="user" size={16} /></button>
        </div>
        </div>
        <div class="small muted" style={{ marginTop: 8 }}>Spieler greifen und auf einen anderen ziehen, um zu tauschen (auf dem iPad kurz gedrückt halten). Antippen und dann den zweiten antippen geht auch.</div>
      </Card>
      <Card title="Bank">
        <div class="bench-grid">{bench.map(p => <div key={p.id} class="bench-tok" {...dnd(p.id)}>
          <button class="bench-row" onClick={() => tap(p.id)} title="Antippen oder auf einen Starter ziehen" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit' }}>{tok(p)}</button>
          <div class="small" style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 96 }}><span class="plink" onClick={() => go(`/player/${p.id}`)}>{p.lastName}</span></div>
          <div class="row" style={{ gap: 4, justifyContent: 'center' }}><span class="pos">{p.pos}</span><RB v={ov(p)} size="sm" /><Fitness p={p} /></div>
          <select title="Minutenlimit" value={tac.minutes[p.id] ?? ''} onChange={e => set(() => { const v = (e.target as HTMLSelectElement).value; if (v) tac.minutes[p.id] = +v; else delete tac.minutes[p.id]; })} style={{ minHeight: 28, padding: '1px 4px', fontSize: 12 }}>
            <option value="">Minuten frei</option>{[10, 15, 20, 25, 30, 34].map(m => <option value={m}>max {m}</option>)}
          </select>
        </div>)}</div>
        {starters.map(p => tac.minutes[p.id] ? <div class="small muted"><a href={`#/player/${p.id}`}>{p.lastName}</a>: max {tac.minutes[p.id]} Min</div> : null)}
      </Card>
    </div>
    <Card title="Closing Lineup" right={tac.closers ? <button class="btn sm" title="Der Head Coach wählt die Schlussformation selbst" onClick={() => set(() => { tac.closers = undefined; })}><Icon n="staff" /> Empfehlung vom Coach</button> : <button class="btn sm" onClick={() => set(() => { tac.closers = [...roster].sort((a, b) => ov(b) - ov(a)).slice(0, 5).map(p => p.id); })}>Selbst festlegen</button>}>
      <div class="small muted" style={{ marginBottom: 6 }}>Diese fünf stehen in knappen Schlussphasen (letzte 5 Minuten, höchstens 10 Punkte Abstand) auf dem Feld, sofern sie fit sind und nicht ausgefoult. Oft sind das nicht die Starter, sondern deine besten Verteidiger und Werfer.</div>
      {tac.closers && <div class="row wrap" style={{ gap: 6 }}>{tac.closers.map((id, i) => <select value={id} onChange={e => set(() => { const v = (e.target as HTMLSelectElement).value; const c = [...tac.closers!]; const j = c.indexOf(v); if (j >= 0) c[j] = c[i]; c[i] = v; tac.closers = c; })}>
        {roster.map(p => <option value={p.id}>{p.pos} · {p.firstName[0]}. {p.lastName} ({p.ovr})</option>)}</select>)}</div>}
    </Card>
    </>}
    {view === 'system' && <><TacticsEditor tac={tac} players={roster} ctx={s.leagues[team.leagueId].ctx} ruleset={s.leagues[team.leagueId].ruleset} onChange={set}
      fam={sys => famOf(team, sys)} coachPick={coachSystem(s, team.id)} coachPnr={lastTac?.start?.[lastSide]?.pnrD} />
    <PresetCard /></>}
    {view === 'roles' && <><Card title="Spieler-Anweisungen">
      <div class="small muted" style={{ marginBottom: 6 }}>Einzelne Spieler bekommen eine Rolle im Angriff: mehr oder weniger Würfe, mehr Dreier oder öfter zum Korb. Das gilt in jedem Spiel, bis du es zurücksetzt.</div>
      {[...roster].sort((a, b) => ov(b) - ov(a)).slice(0, 10).map(p => <div class="list-item small" style={{ flexWrap: 'wrap' }}>
        <span class="pos">{p.pos}</span><a href={`#/player/${p.id}`} style={{ minWidth: 130 }}>{p.firstName[0]}. {p.lastName}</a><div class="spacer" />
        <Seg value={tac.instr?.[p.id] ?? ''} onChange={v => set(() => { const m = { ...(tac.instr ?? {}) }; if (v) m[p.id] = v as NonNullable<typeof tac.instr>[string]; else delete m[p.id]; tac.instr = m; })} options={[['', 'Normal'], ['more', 'Mehr Würfe'], ['less', 'Weniger Würfe'], ['three', 'Mehr Dreier'], ['rim', 'Zum Korb']]} />
      </div>)}
    </Card>
    <Card title="Weitere Vorgaben">
      <div class="grid g2">
        <div><div class="small muted">Priorität</div><Seg value={tac.priority} onChange={v => set(() => { tac.priority = v; })} options={[['win', 'Siegen'], ['develop', 'Junge Spieler entwickeln']]} /><div class="small dim hint">{adv.priority}</div></div>
        <div><div class="small muted">Load Management</div><Seg value={tac.rest ?? 'none'} onChange={v => set(() => { tac.rest = v; })} options={[['none', 'Immer volle Stärke'], ['b2b', 'Bei Back-to-Back schonen']]} /><div class="small dim hint">Beim zweiten Spiel an aufeinanderfolgenden Tagen setzen ältere Stars (30+) und müde Leistungsträger aus. Weniger Verletzungen und frischere Beine, aber das Spiel wird schwerer. Nie in den Playoffs.</div></div>
        {team.domestic && <div><div class="small muted">Doppelbelastung ({s.leagues[team.domestic].name})</div><Seg value={tac.restDomestic ? 'on' : 'off'} onChange={v => set(() => { tac.restDomestic = v === 'on'; })} options={[['off', 'Liga mit voller Stärke'], ['on', 'In der Liga schonen']]} /><div class="small dim hint">In der Hauptrunde von {s.leagues[team.domestic].name} setzt der müdeste Leistungsträger aus, liegt ein {s.leagues[team.leagueId].name}-Spiel höchstens 2 Tage entfernt, sogar zwei. So machen es die großen Klubs: frischer für {s.leagues[team.leagueId].name}, aber mehr Liga-Niederlagen. Nie in Playoffs und Pokal.</div></div>}
      </div>
      <div class="small dim" style={{ marginTop: 10 }}>Im Spiel entscheidet dein Head Coach (Wechsel, Auszeiten, Foul-Trouble, Umstellungen). Je besser sein Rating, desto öfter liegt er richtig. Die Entscheidungen siehst du im Spielbericht.</div>
    </Card>
    </>}
    {view === 'report' && <TacticReport />}
  </div>;
}

/** Taktik-Vorlagen speichern und laden */
function PresetCard() {
  const s = useGame(); const team = s.teams[s.userTeamId]; const tac = team.tactics;
  const [name, setName] = useState('');
  const sys = (id?: string) => SYSTEMS.find(x => x.id === id)?.name ?? 'Coach wählt';
  return <Card title="Taktik-Vorlagen">
    <div class="small muted" style={{ marginBottom: 6 }}>Speichere System, Verteidigung, Tempo und Druck als Vorlage (z. B. „Gegen große Teams“). Laden geht hier und im Live-Spiel mit einem Tipp. Aufstellung und Minuten bleiben unverändert.</div>
    <div class="row wrap" style={{ gap: 6, marginBottom: 8 }}>
      <input type="text" placeholder="Name der Vorlage" value={name} maxLength={30} onInput={e => setName((e.target as HTMLInputElement).value)} />
      <button class="btn sm team" onClick={() => { const err = savePreset(s, name, tac); if (err) toast(err); else { setName(''); commit(); toast('Vorlage gespeichert'); } }}>Aktuelle Taktik speichern</button>
    </div>
    {presets(s).length === 0 ? <div class="small dim">Noch keine Vorlagen.</div> : presets(s).map(p => <div class="list-item small">
      <b>{p.name}</b><span class="muted">{sys(p.tac.offense)} · {SCHEMES.find(x => x.id === p.tac.defense)?.name ?? p.tac.defense} · Tempo {p.tac.pace > 0 ? '+' : ''}{p.tac.pace}</span><div class="spacer" />
      <button class="btn sm" onClick={() => { Object.assign(tac, presetPatch(p)); commit(); toast(`„${p.name}“ geladen`); }}>Laden</button>
      <button class="btn sm ghost" onClick={() => { deletePreset(s, p.name); commit(); }}>✕</button>
    </div>)}
  </Card>;
}

/** Auswertung der letzten Spiele: Spielzüge, Effizienz, was der Gegner gegen dich macht */
function TacticReport() {
  const s = useGame(); const me = s.userTeamId;
  const gs = s.games.filter(g => g.played && g.tac?.acts && (g.home === me || g.away === me)).slice(-10);
  if (!gs.length) return <Card title="Taktik-Auswertung"><div class="muted small">Nach den ersten Spielen siehst du hier, welche Spielzüge dein Team läuft und wie effizient sie sind.</div></Card>;
  const agg = (side: 'us' | 'them') => { const a: Record<string, { n: number; pts: number }> = {}; for (const g of gs) { const i = (g.home === me) === (side === 'us') ? 0 : 1; for (const [k, v] of Object.entries(g.tac!.acts![i])) { const x = (a[k] ??= { n: 0, pts: 0 }); x.n += v.n; x.pts += v.pts; } } return a; };
  const us = agg('us'), them = agg('them');
  const total = (a: typeof us) => Object.values(a).reduce((x, y) => x + y.n, 0);
  const rows = (a: typeof us) => Object.entries(a).sort((x, y) => y[1].n - x[1].n).map(([k, v]) => { const ppp = v.pts / Math.max(1, v.n); return <div class="act-row small">
    <span>{ACT_NAMES[k as keyof typeof ACT_NAMES] ?? k}</span><span class="num r">{dec((v.n / gs.length), 1)}</span><span class={`num r ${ppp >= 1.1 ? 'good' : ppp < 0.9 ? 'bad' : ''}`}>{dec(ppp, 2)}</span><Bar v={v.n / Math.max(1, total(a)) * 100} max={35} color="var(--accent)" /></div>; });
  const sys = gs.map(g => g.tac!.sys[g.home === me ? 0 : 1]); const sysName = (id: string) => SYSTEMS.find(x => x.id === id)?.name ?? id;
  const oppSys = gs.map(g => g.tac!.sys[g.home === me ? 1 : 0]);
  const adj = gs.filter(g => { const i = g.home === me ? 0 : 1; return g.tac!.end && g.tac!.start && (g.tac!.end[i].pnrD !== g.tac!.start[i].pnrD || g.tac!.end[i].defense !== g.tac!.start[i].defense); }).length;
  const ppp = (a: typeof us) => Object.values(a).reduce((x, y) => x + y.pts, 0) / Math.max(1, total(a));
  return <div class="grid g2">
    <Card title={`Dein Angriff · letzte ${gs.length} Spiele`} right={<span class="small muted">{sysName(sys[sys.length - 1])} · {dec(ppp(us), 2)} Pkt/Angriff</span>}>
      <div class="act-row small dim"><span>Spielzug</span><span class="r">pro Spiel</span><span class="r">Pkt/Angr.</span><span>Anteil</span></div>{rows(us)}
    </Card>
    <Card title="Was die Gegner gegen dich spielen" right={<span class="small muted">{dec(ppp(them), 2)} Pkt/Angriff</span>}>
      <div class="act-row small dim"><span>Spielzug</span><span class="r">pro Spiel</span><span class="r">Pkt/Angr.</span><span>Anteil</span></div>{rows(them)}
      <div class="small dim" style={{ marginTop: 8 }}>Gegner-Systeme: {[...new Set(oppSys)].map(sysName).join(', ')}.{adj ? ` Dein Coach hat in ${adj} Spiel${adj > 1 ? 'en' : ''} die Verteidigung umgestellt.` : ''} Liga-Richtwert: Cuts und Abroller um 1,2 Punkte pro Angriff, Isolation und Post-up um 0,9.</div>
    </Card>
  </div>;
}
