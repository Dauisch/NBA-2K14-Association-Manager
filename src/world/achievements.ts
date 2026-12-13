import type { GameState } from './state';
import { teamPlayers } from './state';
import { addMessage, isDerby } from './season';
import { arenaCapacity } from './manage';
import { LEAGUE_BASE } from '../data/roster';

export interface AchievementDef { id: string; icon: string; name: string; desc: string; check?: (s: GameState) => boolean }

const userGames = (s: GameState) => s.games.filter(g => g.played && (g.home === s.userTeamId || g.away === s.userTeamId)).sort((a, b) => a.day - b.day);
const won = (s: GameState, g: GameState['games'][number]) => (g.home === s.userTeamId) === (g.score![0] > g.score![1]);
function streak(s: GameState) { let best = 0, cur = 0; for (const g of userGames(s)) { cur = won(s, g) ? cur + 1 : 0; best = Math.max(best, cur); } return best; }
const titles = (s: GameState) => s.history.filter(h => h.result === 'Meister').length;

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'firstWin', icon: '✅', name: 'Erster Sieg', desc: 'Gewinne dein erstes Spiel.', check: s => userGames(s).some(g => won(s, g)) },
  { id: 'streak8', icon: '🔥', name: 'Lauf', desc: 'Gewinne 8 Spiele in Folge.', check: s => streak(s) >= 8 },
  { id: 'playoffs', icon: '🎟️', name: 'Playoff-Team', desc: 'Erreiche die Playoffs.', check: s => Object.values(s.leagues).some(l => l.playoffs?.series.some(x => x.a === s.userTeamId || x.b === s.userTeamId)) },
  { id: 'title', icon: '🏆', name: 'Meister', desc: 'Gewinne eine Meisterschaft.', check: s => titles(s) >= 1 },
  { id: 'dynasty', icon: '👑', name: 'Dynastie', desc: 'Gewinne drei Meisterschaften.', check: s => titles(s) >= 3 },
  { id: 'loyal', icon: '🤝', name: 'Vereinslegende', desc: 'Bleib fünf Saisons im Amt.', check: s => s.history.length >= 5 },
  { id: 'board', icon: '💼', name: 'Liebling des Vorstands', desc: 'Bring das Vorstandsvertrauen auf 90 %.', check: s => s.board.confidence >= 90 },
  { id: 'rich', icon: '💰', name: 'Schwarze Zahlen', desc: 'Hab mindestens ein halbes Jahresbudget auf dem Konto.', check: s => { const t = s.teams[s.userTeamId]; return t.finances.cash >= t.finances.budget * 0.5; } },
  { id: 'facility', icon: '🏗️', name: 'Bauherr', desc: 'Bau eine Einrichtung auf Stufe 5 aus.', check: s => Object.values(s.teams[s.userTeamId].facilities ?? {}).some(v => v >= 5) },
  { id: 'talent', icon: '🌱', name: 'Talentschmiede', desc: 'Hab einen Spieler mit höchstens 22 Jahren, der deutlich über Liganiveau liegt.', check: s => { const t = s.teams[s.userTeamId]; return teamPlayers(s, t.id).some(p => s.season - p.born <= 22 && p.ovr >= LEAGUE_BASE[t.leagueId] + 8); } },
  { id: 'cup', icon: '🥇', name: 'Pokalsieger', desc: 'Gewinne den BBL-Pokal.' },
  { id: 'trade', icon: '🔄', name: 'Dealmaker', desc: 'Schließ einen Trade oder Transfer ab.' },
  { id: 'fa', icon: '✍️', name: 'Unterschrift', desc: 'Verpflichte einen Free Agent.' },
  { id: 'big', icon: '💥', name: 'Gala-Abend', desc: 'Ein Spieler deines Teams erzielt 40 Punkte oder mehr.' },
  { id: 'derby', icon: '⚔️', name: 'Herr der Stadt', desc: 'Gewinne ein Stadtderby.', check: s => userGames(s).some(g => won(s, g) && isDerby(s, g)) },
  { id: 'sellout', icon: '🏟️', name: 'Ausverkauft', desc: 'Spiele in einer Saison 10-mal vor ausverkaufter Halle.', check: s => { const t = s.teams[s.userTeamId]; const cap = arenaCapacity(t); return s.games.filter(g => g.played && g.home === t.id && (g.att ?? 0) >= cap).length >= 10; } },
  { id: 'jersey', icon: '👕', name: 'Unter dem Hallendach', desc: 'Ziehe die Trikotnummer eines Vereinsidols zurück.', check: s => (s.teams[s.userTeamId].retiredJerseys?.length ?? 0) > 0 },
  { id: 'plan', icon: '🎯', name: 'Taktikfuchs', desc: 'Gewinne ein Spiel, in dem der gedoppelte Star unter 10 Punkten bleibt.' },
  { id: 'blowout', icon: '🧹', name: 'Kantersieg', desc: 'Gewinne ein Spiel mit 30 Punkten Vorsprung.', check: s => userGames(s).some(g => won(s, g) && Math.abs(g.score![0] - g.score![1]) >= 30) },
];

export function unlock(s: GameState, id: string) {
  const a = (s.achievements ??= {});
  if (a[id] !== undefined) return;
  const def = ACHIEVEMENTS.find(x => x.id === id); if (!def) return;
  a[id] = s.day;
  addMessage(s, { from: 'Erfolge', subject: `${def.icon} Erfolg freigeschaltet: ${def.name}`, body: `${def.desc}\n\n${Object.keys(a).length} von ${ACHIEVEMENTS.length} Erfolgen geschafft.`, kind: 'info', action: { label: 'Alle Erfolge', route: '#/history/achievements' } });
}

/** Prüft alle automatisch messbaren Erfolge (wöchentlich und zum Saisonende). */
export function checkAchievements(s: GameState) {
  for (const d of ACHIEVEMENTS) if (d.check && s.achievements?.[d.id] === undefined && d.check(s)) unlock(s, d.id);
}
