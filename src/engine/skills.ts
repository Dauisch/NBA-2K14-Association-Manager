import type { Player } from './types';

/** Abgeleitete Spielfähigkeiten (Skala ~ wie Attribute 1–99), aus Attributen + Körpermaßen. */
export interface Skills {
  rim: number; paint: number; mid: number; three: number; ft: number;
  create: number; // Wurf kreieren / Usage
  drawFoul: number;
  ball: number; // Ballsicherheit
  pass: number;
  perD: number; intD: number; steal: number; block: number;
  oreb: number; dreb: number;
  clutch: number; teamwork: number; ego: number; consistency: number; stamina: number; iq: number;
}
export type SkillKey = keyof Skills;
export const SKILL_KEYS: SkillKey[] = [
  'rim', 'paint', 'mid', 'three', 'ft', 'create', 'drawFoul', 'ball', 'pass',
  'perD', 'intD', 'steal', 'block', 'oreb', 'dreb', 'clutch', 'teamwork', 'ego', 'consistency', 'stamina', 'iq',
];

export function skills(p: Player): Skills {
  const r = p.ratings;
  const h = (p.heightCm - 200) / 2.5; // Größenvorteil in "Punkten"
  const ws = (p.wingspanCm - p.heightCm) / 2.5; // Wingspan-Bonus
  const ath = (r.speed + r.agility + r.vertical) / 3;
  return {
    rim: 0.42 * r.close + 0.22 * r.dunk + 0.12 * r.vertical + 0.12 * r.strength + 0.12 * r.speedBall + 0.6 * h + 0.3 * ws,
    paint: 0.5 * r.close + 0.3 * r.post + 0.2 * r.mid + 0.3 * h,
    mid: 0.8 * r.mid + 0.2 * r.shotIQ,
    three: 0.88 * r.three + 0.12 * r.shotIQ,
    ft: r.ft,
    create: 0.3 * r.handle + 0.2 * r.speedBall + 0.2 * Math.max(r.three, r.mid) + 0.2 * Math.max(r.close, r.post) + 0.1 * ath,
    drawFoul: 0.7 * r.drawFoul + 0.3 * r.strength,
    ball: 0.5 * r.handle + 0.3 * r.iq + 0.2 * r.pass,
    pass: 0.5 * r.pass + 0.35 * r.vision + 0.15 * r.iq,
    perD: 0.55 * r.perD + 0.2 * r.agility + 0.15 * r.speed + 0.1 * r.helpD + 0.4 * ws,
    intD: 0.45 * r.intD + 0.2 * r.strength + 0.15 * r.helpD + 0.2 * r.vertical + 0.8 * h + 0.6 * ws,
    steal: 0.65 * r.steal + 0.2 * r.perD + 0.15 * r.agility + 0.8 * ws,
    block: 0.6 * r.block + 0.2 * r.vertical + 0.2 * r.intD + 1.2 * h + 1.0 * ws,
    oreb: 0.55 * r.oreb + 0.15 * r.boxOut + 0.15 * r.vertical + 0.15 * r.strength + 1.2 * h + 0.4 * ws,
    dreb: 0.55 * r.dreb + 0.2 * r.boxOut + 0.1 * r.vertical + 0.15 * r.strength + 1.2 * h + 0.4 * ws,
    clutch: 0.6 * r.clutch + 0.4 * r.composure,
    teamwork: r.teamwork,
    ego: p.hidden.ego,
    consistency: r.consistency,
    stamina: r.stamina,
    iq: r.iq,
  };
}

/** Liga-Kontext: Durchschnitt der Fähigkeiten der Rotationsspieler. Die Engine rechnet relativ dazu,
 *  so bleiben NBA- und EuroLeague-Statistiken realistisch, obwohl die Spieler unterschiedlich stark sind. */
export type LeagueContext = Record<SkillKey, number>;

export function contextFromPlayers(players: Player[]): LeagueContext {
  const ctx = {} as LeagueContext;
  for (const k of SKILL_KEYS) ctx[k] = 0;
  if (!players.length) { for (const k of SKILL_KEYS) ctx[k] = 60; return ctx; }
  for (const p of players) { const s = skills(p); for (const k of SKILL_KEYS) ctx[k] += s[k]; }
  for (const k of SKILL_KEYS) ctx[k] /= players.length;
  return ctx;
}
