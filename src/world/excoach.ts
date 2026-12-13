// Ehemalige Spieler werden Trainer: Wer mit hohem Spielverständnis und Führungsqualität abtritt, taucht später
// auf dem Staff-Markt auf. Legenden des eigenen Klubs melden sich persönlich.
import type { Coach, Player } from '../engine/types';
import type { GameState } from './state';
import { Rng, clamp } from '../engine/rng';
import { career } from './records';
import { addMessage } from './season';

export function maybeBecomeCoach(s: GameState, p: Player, lastTeam: string | null, rng: Rng): Coach | null {
  const r = p.ratings, c = career(p);
  const brain = (r.iq + r.leadership) / 2;
  if (c.gp < 100 || brain < 62 || !rng.chance(0.25 + (brain - 62) / 80)) return null;
  const roles: Coach['role'][] = r.leadership >= r.iq ? ['assistant', 'head', 'assistant'] : ['dev', 'assistant', 'scout'];
  const role = rng.pick(roles);
  const v = (x: number, k = 1) => Math.round(clamp(x * k + rng.normal(0, 6), 25, 88));
  const tactical = v(r.iq, 0.85), adjust = v((r.iq + r.composure) / 2, 0.85), manMgmt = v(r.leadership, 0.9), development = v((r.workEthic + r.teamwork) / 2, 0.85);
  const coach: Coach = {
    id: `c-ex-${p.id}`, name: `${p.firstName} ${p.lastName}`, nat: p.nat, age: s.season - p.born + 1,
    rating: Math.round(tactical * 0.35 + adjust * 0.3 + manMgmt * 0.2 + development * 0.15), tactical, adjust, manMgmt, development,
    style: r.iq >= 75 ? 'offense' : r.workEthic >= 75 ? 'youth' : 'balanced', salary: 0, expires: s.season + 2, teamId: null, role,
    ex: { team: lastTeam, gp: c.gp, pts: c.pts },
  };
  s.coaches[coach.id] = coach;
  if (lastTeam === s.userTeamId) addMessage(s, { from: 'Staff', subject: `${coach.name} will Trainer werden`, kind: 'staff',
    body: `${coach.name} beendet seine Karriere und möchte als Trainer bei euch bleiben. Er steht auf dem Staff-Markt (${coach.rating}er-Rating, als ${role === 'head' ? 'Head Coach' : role === 'assistant' ? 'Co-Trainer' : role === 'dev' ? 'Entwicklungstrainer' : 'Scout'}). Als Klub-Legende bringt er Ansehen in der Kabine mit.`, action: { label: 'Zum Staff', route: '#/staff' } });
  return coach;
}
