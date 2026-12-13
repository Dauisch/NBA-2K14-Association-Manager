// Staff-Meeting: konkrete Vorschläge des Stabs, per Klick annehmen oder ablehnen (wie in FM).
import type { GameState } from './state';
import { teamPlayers } from './state';
import { roleOf, setRole, ROLE_NAMES } from './roles';
import { systemFits, famOf } from './tactics';
import { SYSTEMS } from '../engine/playbook';
import { rosterNeeds } from './needs';
import { headCoach } from './season';

export interface Advice { key: string; from: string; icon: string; text: string; why: string; accept: string; route?: string }

const staffName = (s: GameState, role: string, fallback: string) => Object.values(s.coaches).find(c => c.teamId === s.userTeamId && c.role === role)?.name ?? fallback;

/** Aktuelle Vorschläge (höchstens 3). Abgelehnte kommen in derselben Saison nicht wieder. */
export function staffAdvice(s: GameState): Advice[] {
  const t = s.teams[s.userTeamId];
  if (!t || s.fired) return [];
  const seen = s.adviceSeen ?? {};
  const out: Advice[] = [];
  const ps = teamPlayers(s, t.id).filter(p => !p.youth);
  const ranked = [...ps].sort((a, b) => b.ovr - a.ovr);
  const asst = staffName(s, 'assistant', 'Co-Trainer');
  if (s.phase !== 'offseason') {
    // 1) Talent verdient Spielzeit
    const eighth = ranked[7]?.ovr ?? 0;
    const tal = ps.filter(p => s.season - p.born <= 22 && ['bench', 'prospect'].includes(roleOf(s, p)) && p.ovr >= eighth - 4 && p.hidden.potential - p.ovr >= 8 && !(p.injury && p.injury.daysOut > 0))
      .sort((a, b) => (b.hidden.potential - b.ovr) - (a.hidden.potential - a.ovr))[0];
    if (tal) out.push({ key: `min-${tal.id}`, from: asst, icon: '🌱', text: `Mehr Spielzeit für ${tal.firstName} ${tal.lastName}`, why: `${s.season - tal.born} Jahre, OVR ${tal.ovr} und viel Luft nach oben. Mit Minuten in der Rotation entwickelt er sich schneller und bleibt bei Laune.`, accept: 'Rolle: Rotation' });
    // 2) Load Management bei älteren Leistungsträgern
    const old = ranked.slice(0, 6).filter(p => s.season - p.born >= 31);
    if (old.length >= 2 && (t.tactics.rest ?? 'none') === 'none') out.push({ key: 'rest', from: staffName(s, 'medical', 'Medizinische Abteilung'), icon: '🩺', text: 'Ältere Leistungsträger bei Back-to-Backs schonen', why: `${old.map(p => p.lastName).join(', ')} sind über 30. Pausen beim zweiten Spiel in Folge senken das Verletzungsrisiko spürbar.`, accept: 'Load Management an' });
    // 3) Angriffssystem passt nicht zum Kader
    const off = t.tactics.offense ?? 'auto';
    if (off !== 'auto') {
      const fits = systemFits(s, t.id); const cur = fits.find(f => f.id === off); const best = fits[0];
      if (cur && best.id !== off && best.fit - cur.fit >= 12 && famOf(t, best.id) >= 45) {
        const hc = headCoach(s, t.id);
        out.push({ key: `sys-${off}-${best.id}`, from: hc?.name ?? 'Head Coach', icon: '📋', text: `Angriff umstellen: ${SYSTEMS.find(x => x.id === best.id)!.name} statt ${SYSTEMS.find(x => x.id === off)!.name}`, why: `Der Kader passt deutlich besser dazu (Passung ${best.fit} % statt ${cur.fit} %). Die Eingespieltheit muss erst wachsen.`, accept: 'System übernehmen' });
      }
    }
  }
  // 4) Kaderbedarf
  const need = rosterNeeds(s)[0];
  if (need && need.weight > 5) out.push({ key: `need-${need.text}`, from: staffName(s, 'scout', 'Scouting'), icon: need.icon, text: `Kaderbedarf: ${need.text}`, why: 'Der Scout hat passende Spieler auf dem Markt gefunden.', accept: 'Markt öffnen', route: '#/market/search' });
  return out.filter(a => seen[a.key] !== s.season).slice(0, 3);
}

/** Vorschlag annehmen: wirkt sofort. Rückgabe: Hinweistext */
export function acceptAdvice(s: GameState, a: Advice): string {
  const t = s.teams[s.userTeamId];
  (s.adviceSeen ??= {})[a.key] = s.season;
  if (a.key.startsWith('min-')) { const p = s.players[a.key.slice(4)]; if (p) return setRole(s, p, 'rotation') || `${p.lastName} ist jetzt ${ROLE_NAMES.rotation}.`; }
  if (a.key === 'rest') { t.tactics.rest = 'b2b'; return 'Load Management bei Back-to-Backs ist aktiv.'; }
  if (a.key.startsWith('sys-')) { const to = a.key.split('-')[2] as NonNullable<typeof t.tactics.offense>; t.tactics.offense = to; return 'Neues Angriffssystem eingestellt.'; }
  return '';
}

export function dismissAdvice(s: GameState, a: Advice) { (s.adviceSeen ??= {})[a.key] = s.season; }
