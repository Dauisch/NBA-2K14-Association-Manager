import { ov } from './components';
// Tiefe Taktik-Einstellungen (Verein und Nationalteam): Angriffssystem mit Kaderpassung, Verteidigung, Tempo, Rotation.
import type { Player, Tactics } from '../engine/types';
import type { LeagueContext } from '../engine/skills';
import { SYSTEMS, COVERAGES, SCHEMES, rankSystems } from '../engine/playbook';
import { sk } from '../world/tactics';
import { Card, Seg, Bar } from './components';
import { Icon } from './icons';

export function TacticsEditor({ tac, players, ctx, ruleset, onChange, fam, coachPick, coachPnr, compact }: {
  tac: Tactics; players: Player[]; ctx: LeagueContext; ruleset: 'NBA' | 'FIBA'; onChange: (f: () => void) => void;
  fam?: (sys: string) => number; coachPick?: string; coachPnr?: string; compact?: boolean;
}) {
  const fits = rankSystems(players, ctx, sk);
  const fitOf = (id: string) => fits.find(f => f.id === id)?.fit ?? 50;
  const off = tac.offense ?? 'auto';
  const top = [...players].filter(p => !p.youth).sort((a, b) => ov(b) - ov(a)).slice(0, 8);
  const S = top.map(p => ({ p, s: sk(p) }));
  const big = [...S].sort((a, b) => b.p.heightCm - a.p.heightCm)[0];
  const rel = (v: number, k: keyof LeagueContext) => v - ctx[k];
  const perDs = S.slice(0, 5).map(x => x.s.perD); const spread = perDs.length ? Math.max(...perDs) - Math.min(...perDs) : 20;
  const ok = (good: boolean, bad: boolean, gt: string, bt: string) => good ? <span class="good"><Icon e="✅" /> {gt}</span> : bad ? <span class="warn"><Icon e="⚠️" /> {bt}</span> : null;
  const covHint: Record<string, preact.JSX.Element | null> = big ? {
    drop: ok(rel(big.s.intD, 'intD') > 5, rel(big.s.intD, 'intD') < -2, `${big.p.lastName} schützt den Korb`, `kein echter Rim Protector`),
    hedge: ok(rel(big.s.perD, 'perD') > 3, rel(big.s.perD, 'perD') < -6, `${big.p.lastName} ist beweglich genug`, `${big.p.lastName} ist zu langsam zum Hedgen`),
    blitz: ok(S.slice(0, 5).reduce((a, x) => a + x.s.steal, 0) / 5 > ctx.steal + 3, false, 'lange Arme und schnelle Hände', ''),
    switch: ok(spread < 14, spread > 24, 'vielseitige Verteidiger', 'große Unterschiede in der Verteidigung, Mismatches drohen'),
    ice: ok(rel(big.s.perD, 'perD') > 0, rel(big.s.perD, 'perD') < -6, 'Big kann seitlich mitgehen', 'Big ist zu langsam'),
  } : {};
  const cov = tac.pnrD ?? 'auto';
  const sch = SCHEMES.find(x => x.id === tac.defense) ?? SCHEMES[0];
  return <>
    <Card title="Angriffssystem" right={<button class={`btn sm ${off === 'auto' ? 'primary' : 'ghost'}`} onClick={() => onChange(() => { tac.offense = 'auto'; })}>Coach entscheidet{coachPick ? ` (${SYSTEMS.find(x => x.id === coachPick)?.name})` : ''}</button>}>
      <div class="sys-grid">{SYSTEMS.map(x => { const f = fitOf(x.id); const on = off === x.id || (off === 'auto' && coachPick === x.id); const fm = fam?.(x.id);
        return <button class={`sys-card ${on ? 'on' : ''} ${off === 'auto' && on ? 'auto' : ''}`} onClick={() => onChange(() => { tac.offense = x.id; })}>
          <div class="row" style={{ gap: 6 }}><b>{x.name}</b><div class="spacer" /><span class={`small ${f >= 75 ? 'good' : f < 40 ? 'warn' : 'muted'}`}>{f} %</span></div>
          <Bar v={f} color={f >= 75 ? 'var(--good)' : f < 40 ? 'var(--warn)' : 'var(--accent)'} />
          {!compact && <div class="small muted" style={{ marginTop: 6 }}>{x.desc}</div>}
          <div class="small dim" style={{ marginTop: 4 }}>Braucht: {x.needs}</div>
          {fm !== undefined && <div class="small dim">Eingespielt: {Math.round(Math.min(100, fm))} %</div>}
        </button>; })}</div>
      <div class="small dim" style={{ marginTop: 8 }}>Passung = wie gut die Spielzüge des Systems zu deinen besten Spielern passen (Ballführer, Schützen, Bigs, Spielverständnis). Ein neues System muss sich erst einspielen: in den ersten Spielen kostet das ein paar Punkte.</div>
    </Card>
    <Card title="Verteidigung">
      <div class="grid g2">
        <div><div class="small muted">Grundformation</div><Seg value={tac.defense} onChange={v => onChange(() => { tac.defense = v; })} options={SCHEMES.map(x => [x.id, x.name] as [Tactics['defense'], string])} />
          <div class="small dim hint">{sch.desc}{(sch.id === 'zone' || sch.id === 'zone32' || sch.id === 'zone131') ? (ruleset === 'FIBA' ? ' Unter FIBA-Regeln (kein Defensive Three Seconds) wirkt die Zone stärker.' : ' In der NBA schwächt die Defensive-Three-Seconds-Regel Zonen.') : ''}</div></div>
        <div><div class="small muted">Pick-and-Roll-Verteidigung {tac.defense !== 'man' && <span class="dim">(gilt nur bei Mann-Mann)</span>}</div><Seg value={cov} onChange={v => onChange(() => { tac.pnrD = v; })} options={[['auto', 'Coach'], ...COVERAGES.map(x => [x.id, x.name.split(' ')[0]] as [string, string])] as [NonNullable<Tactics['pnrD']>, string][]} />
          <div class="small dim hint">{cov === 'auto' ? `Der Coach wählt je Gegner${coachPnr ? ` (zuletzt: ${COVERAGES.find(c => c.id === coachPnr)?.name})` : ''}. Gute Taktiker doppeln Star-Guards und spielen Drop gegen Teams ohne werfende Ballführer.` : <>{COVERAGES.find(c => c.id === cov)?.desc} {covHint[cov]}</>}</div></div>
        <div><div class="small muted">Help-Defense</div><Seg value={tac.helpD ?? 'normal'} onChange={v => onChange(() => { tac.helpD = v; })} options={[['packline', 'Packline'], ['normal', 'Normal'], ['deny', 'Passwege zu']]} />
          <div class="small dim hint">{(tac.helpD ?? 'normal') === 'packline' ? 'Alle helfen in der Zone: weniger Korbleger und Cuts, dafür mehr offene Dreier. Gut gegen schwache Schützen.' : tac.helpD === 'deny' ? 'Passwege zustellen: mehr Ballverluste, Blöcke abseits des Balls verpuffen, aber Backdoor-Cuts werden gefährlich (Princeton!).' : 'Ausgewogen zwischen Zone schützen und Schützen stören.'}</div></div>
        <div><div class="small muted">Aggressivität (Steals vs. Fouls)</div><Seg value={tac.pressure} onChange={v => onChange(() => { tac.pressure = v; })} options={[[-2, 'Passiv'], [-1, 'Ruhig'], [0, 'Normal'], [1, 'Aggressiv'], [2, 'Full Court Press']]} />
          <div class="small dim hint">Mehr Druck bringt Ballgewinne, aber auch Fouls und Freiwürfe für den Gegner.</div></div>
      </div>
    </Card>
    <Card title="Tempo, Würfe, Rebounds">
      <div class="grid g2">
        <div><div class="small muted">Tempo</div><Seg value={tac.pace} onChange={v => onChange(() => { tac.pace = v; })} options={[[-2, 'Sehr langsam'], [-1, 'Langsam'], [0, 'Normal'], [1, 'Schnell'], [2, 'Run & Gun']]} /><div class="small dim hint">Mehr Angriffe und Fastbreaks, kostet Kraft. Langsam hilft dem Underdog (weniger Angriffe, weniger Zufall zugunsten des Besseren).</div></div>
        <div><div class="small muted">Dreier-Anteil</div><Seg value={tac.threes} onChange={v => onChange(() => { tac.threes = v; })} options={[[-2, 'Sehr wenig'], [-1, 'Wenig'], [0, 'Normal'], [1, 'Viel'], [2, 'Bombardement']]} /><div class="small dim hint">Verschiebt Würfe zwischen Mitteldistanz und Dreier. Lohnt sich nur mit Schützen.</div></div>
        <div><div class="small muted">Offensivrebound</div><Seg value={tac.crash ?? 0} onChange={v => onChange(() => { tac.crash = v; })} options={[[-2, 'Alle zurück'], [-1, 'Absichern'], [0, 'Normal'], [1, 'Nachsetzen'], [2, 'Crash the Glass']]} /><div class="small dim hint">Mehr zweite Chancen, aber der Gegner läuft öfter Fastbreaks. Gegen Zonen besonders wertvoll.</div></div>
      </div>
    </Card>
    <Card title="Rotation & Rollen">
      <div class="grid g2">
        <div><div class="small muted">Rotationstiefe</div><Seg value={tac.depth ?? 'normal'} onChange={v => onChange(() => { tac.depth = v; })} options={[['short', 'Kurz (8 Mann)'], ['normal', 'Normal'], ['deep', 'Tief (11 Mann)']]} /><div class="small dim hint">Kurz: Stars spielen mehr, werden aber müder (mehr Verletzungen bei Doppelbelastung). Tief: frische Beine, mehr Minuten für Ergänzungsspieler.</div></div>
        <div><div class="small muted">Go-to-Spieler</div><select value={tac.goTo ?? ''} onChange={e => onChange(() => { const v = (e.target as HTMLSelectElement).value; tac.goTo = v || undefined; })}>
          <option value="">– Coach entscheidet –</option>{top.map(p => <option value={p.id}>{p.firstName} {p.lastName} ({p.pos}, {ov(p)})</option>)}</select>
          <div class="small dim hint">Bekommt bei Ballführer-Aktionen (Pick & Roll, Isolation, Post-up, Blöcke) deutlich mehr Abschlüsse.</div></div>
        <div><div class="small muted">Anpassungen im Spiel</div><Seg value={tac.coachAdjust === false ? 'no' : 'yes'} onChange={v => onChange(() => { tac.coachAdjust = v === 'yes'; })} options={[['yes', 'Coach darf umstellen'], ['no', 'Plan durchziehen']]} /><div class="small dim hint">Läuft es schlecht, stellt der Coach in den Viertelpausen um, etwa von Drop auf Blitz oder von Zone auf Mann-Mann. Wie gut, hängt von seinem Adjustment-Wert ab.</div></div>
      </div>
    </Card>
  </>;
}
