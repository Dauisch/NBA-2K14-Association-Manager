import { ntcEligible } from '../world/notrade';
import { Seg } from './components';
import type { Player } from '../engine/types';
import type { GameState } from '../world/state';
import { AGENT_NAMES, agentOf, negState, preferredYears, bonusWeight } from '../world/agent';
import { fmtMoney } from '../world/state';
import { Icon } from './icons';

/** Kopfzeile in Vertragsdialogen: Agent, Geduld, Laufzeitwunsch. */
export function AgentBar({ s, p }: { s: GameState; p: Player }) {
  const n = negState(s, p);
  const blocked = s.day < n.blockedUntil;
  return <div class="row wrap small" style={{ gap: 10, marginTop: 8 }}>
    <span class="pill"><Icon e="🕴️" /> {AGENT_NAMES[agentOf(p)]}</span>
    <span class="pill" title="Wie viele Angebote der Agent noch anhört">Geduld {blocked ? '–' : '●'.repeat(Math.max(0, n.patience)) + '○'.repeat(Math.max(0, 5 - n.patience))}</span>
    <span class="pill">Wunsch: {preferredYears(s, p)} Jahre</span>
  </div>;
}

export function StarterPromise({ value, onChange, p }: { value: boolean; onChange: (v: boolean) => void; p: Player }) {
  return <label class="row small" style={{ gap: 8, marginTop: 10, cursor: 'pointer' }}>
    <input type="checkbox" checked={value} onChange={e => onChange((e.target as HTMLInputElement).checked)} />
    <span>Startplatz versprechen <span class="muted">(senkt die Forderung{p.hidden.ambition > 60 ? ' deutlich' : ''}; er muss in 60 % der Spiele starten, sonst sinkt die Moral stark)</span></span>
  </label>;
}

export function OptionPick({ value, onChange, years }: { value: 'player' | 'team' | undefined; onChange: (v: 'player' | 'team' | undefined) => void; years: number }) {
  if (years < 2) return null;
  return <div style={{ marginTop: 10 }}>
    <div class="small muted">Option auf das letzte Jahr</div>
    <Seg value={value ?? 'none'} onChange={v => onChange(v === 'none' ? undefined : v as 'player' | 'team')} options={[['none', 'Keine'], ['player', 'Spieleroption'], ['team', 'Teamoption']]} />
    <div class="small dim" style={{ marginTop: 4 }}>{value === 'player' ? 'Er darf vor dem letzten Jahr aussteigen (macht er, wenn der Markt mehr zahlt). Senkt die Forderung um ca. 6 %.' : value === 'team' ? 'Du entscheidest vor dem letzten Jahr, ob er bleibt. Erhöht die Forderung um ca. 7 %.' : 'Normaler Vertrag ohne Ausstieg.'}</div>
  </div>;
}

/** No-Trade-Klausel: nur für Spieler ab 28. */
export function NtcPick({ s, p, value, onChange }: { s: GameState; p: Player; value: boolean; onChange: (v: boolean) => void }) {
  if (!ntcEligible(s, p)) return null;
  return <div style={{ marginTop: 10 }}>
    <label class="small" style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={value} onChange={e => onChange((e.target as HTMLInputElement).checked)} /> No-Trade-Klausel anbieten</label>
    <div class="small dim" style={{ marginTop: 4 }}>{value ? 'Er kann jeden Trade per Veto stoppen, außer er will selbst weg oder es geht zu einem Titelkandidaten. Senkt die Forderung um ca. 5 %.' : 'Ohne Klausel kannst du ihn jederzeit tauschen.'}</div>
  </div>;
}

/** Playoff-Prämie: Anteil vom Fixgehalt, nur bei Playoff-Teilnahme. */
export function BonusPick({ s, p, pct, onChange, base, cur }: { s: GameState; p: Player; pct: number; onChange: (v: number) => void; base: number; cur: string }) {
  const w = bonusWeight(s, p);
  return <div style={{ marginTop: 10 }}>
    <div class="small muted">Playoff-Prämie pro Saison</div>
    <Seg value={pct} onChange={onChange} options={[0, 0.1, 0.2, 0.3].map(x => [x, x ? `+${Math.round(x * 100)} % (${fmtMoney(Math.round(base * x / 10000) * 10000, cur)})` : 'Keine'] as [number, string])} />
    {pct > 0 && <div class="small dim" style={{ marginTop: 4 }}>Wird nur gezahlt, wenn ihr die Playoffs erreicht. Er rechnet sie mit etwa {Math.round(w * 100)} % ihres Werts an (Playoff-Chance, Ehrgeiz, Agent).</div>}
  </div>;
}
