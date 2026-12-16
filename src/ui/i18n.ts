// Englische Oberfläche (Backlog 16), Stufe 1: Sprachumschalter + Übersetzung der festen Oberflächentexte.
// Arbeitet auf dem fertigen DOM: Textknoten und title/placeholder/aria-label werden über ein Wörterbuch
// (exakte Texte) und wenige Muster übersetzt. Preact setzt geänderte Texte neu, der Beobachter übersetzt sie wieder.
// Lange Erklärtexte, Nachrichten und Ereignisse bleiben vorerst deutsch.
import { setLang, type Lang } from '../world/format';

const KEY = 'bm-lang';
export function getLang(): Lang {
  try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'de'; } catch { return 'de'; }
}
export function switchLang(l: Lang) {
  try { localStorage.setItem(KEY, l); } catch { /* egal */ }
  location.reload();
}

/** Deutsch → Englisch, exakte Texte (getrimmt). */
export const EN: Record<string, string> = {
  // Navigation und Kopfleiste
  'Übersicht': 'Overview', 'Posteingang': 'Inbox', 'Kader': 'Roster', 'Taktik': 'Tactics', 'Training': 'Training',
  'Spielplan': 'Schedule', 'Tabelle': 'Standings', 'Statistiken': 'Stats', 'Statistik': 'Stats', 'Presse & Fans': 'Press & Fans', 'Historie': 'History',
  'Trades': 'Trades', 'Verträge': 'Contracts', 'Gespräche': 'Conversations', 'Scouting & Jugend': 'Scouting & Draft', 'Staff': 'Staff',
  'Medizin': 'Medical', 'Finanzen': 'Finances', 'Campus': 'Campus', 'Vorstand': 'Front Office', 'Editor': 'Editor', 'Hilfe': 'Help',
  'Einstellungen': 'Settings', 'Schnellzugriff': 'Shortcuts', 'Liga': 'League', 'Management': 'Management', 'Menü': 'Menu',
  'Home': 'Home', 'Post': 'Inbox', 'Mehr': 'More', 'Weiter': 'Continue', 'Simuliere…': 'Simulating…', 'Lade…': 'Loading…',
  'Spieler, Teams, Seiten suchen …': 'Search players, teams, pages …', 'Strg K': 'Ctrl K',
  'Einen Tag': 'One day', 'Eine Woche': 'One week', 'Einen Monat': 'One month', 'Bis Saisonende': 'To end of season',
  'Nächstes Spiel in 2K14': 'Next game in 2K14', 'Nach 2K14 übertragen': 'Export to 2K14', 'OVR-Werte aus 2K14 einlesen': 'Import OVRs from 2K14',
  'Speichern und Hauptmenü': 'Save and main menu', 'Zurück, wo du vorher warst': 'Back', 'Suchen (Strg+K)': 'Search (Ctrl+K)',
  'Zum Spielplan': 'To schedule', 'Weiter (Leertaste)': 'Continue (Space)', 'Mehr Optionen': 'More options',
  'Diese Seite als Schnellzugriff merken': 'Pin this page', 'Aus Schnellzugriff entfernen': 'Unpin',
  'Neues 2K-Spiel erkannt': 'New 2K game detected', 'Synchronisieren': 'Sync', 'Ausblenden': 'Hide',
  // Spielauswahl
  'In 2K14 spielen': 'Play in 2K14', 'Schnellsimulation': 'Quick sim', 'Taktik-Simulation (2D)': 'Tactical sim (2D)', 'Viertelweise': 'Quarter by quarter',
  'Spielbericht': 'Box score', 'Zum Spielbericht': 'To box score', 'Nochmal': 'Again', 'Weiterspielen': 'Keep playing',
  // Häufige Wörter und Spaltenköpfe
  'Spieler': 'Player', 'Team': 'Team', 'Teams': 'Teams', 'Alle': 'All', 'Saison': 'Season', 'Spiele': 'Games', 'Pos': 'Pos', 'Alter': 'Age',
  'Pkt': 'Pts', 'Reb': 'Reb', 'Ast': 'Ast', 'Min': 'Min', 'Stl': 'Stl', 'Blk': 'Blk', 'FW': 'FT', 'Sp': 'GP', 'Note': 'Grade',
  'Gegner': 'Opponent', 'Heim': 'Home', 'Ausw.': 'Away', 'Datum': 'Date', 'Bilanz': 'Record', 'Ergebnis': 'Result', 'Erg.': 'Res.',
  'Gesamt': 'Total', 'Ges.': 'Tot.', 'Geg.': 'Opp.', 'Wert': 'Value', 'Kategorie': 'Category', 'Klub': 'Club', 'Typ': 'Type', 'Jahr': 'Year',
  'Gehalt': 'Salary', 'Gehälter': 'Salaries', 'Vertrag': 'Contract', 'Moral': 'Morale', 'Fitness': 'Fitness', 'Frische': 'Freshness',
  'Nationalität': 'Nationality', 'Nation': 'Nation', 'Persönlichkeit': 'Personality', 'Profil': 'Profile', 'Positionen': 'Positions',
  'Entwicklung': 'Development', 'Verteidigung': 'Defense', 'Angriffssystem': 'Offense', 'Tempo': 'Pace', 'Coach': 'Coach',
  'Hauptrunde': 'Regular season', 'Playoffs': 'Playoffs', 'Meister': 'Champion', 'Finale': 'Finals', 'Finalist': 'Finalist', 'Serie': 'Series',
  'Spieler / Team': 'Player / Team', 'Letzte Spiele': 'Recent games', 'Nächstes Spiel': 'Next game', 'Nächste Spiele': 'Upcoming games',
  'Dein Kader': 'Your roster', 'Bank': 'Bench', 'Starting Five': 'Starting five', 'Rotation & Rollen': 'Rotation & roles', 'Wechsel': 'Substitutions',
  'Saisonverlauf': 'Season progress', 'Spielverlauf': 'Game flow', 'Führungsverlauf': 'Lead tracker', 'Boxscore': 'Box score', 'Teamvergleich': 'Team comparison',
  'Spielstand': 'Score', 'Wurfbild': 'Shot chart', 'Spielvorschau': 'Game preview', 'Beste Spieler': 'Top players', 'Topspieler': 'Top players',
  'Bestenlisten': 'Leaders', 'Erweitert': 'Advanced', 'Award-Rennen': 'Award race', 'Analyse': 'Analysis', 'Power Ranking': 'Power ranking',
  'Erweiterte Werte': 'Advanced stats', 'Karriere-Statistik': 'Career stats', 'Spieler des Monats': 'Player of the month',
  'Verletzungshistorie': 'Injury history', 'OVR-Verlauf': 'OVR history', 'Marktwert (Einschätzung)': 'Market value (estimate)',
  'Gespräch führen': 'Talk to him', 'Verhandeln': 'Negotiate', 'Verlängern': 'Extend', 'Entlassen': 'Release', 'Verpflichten': 'Sign',
  'Annehmen': 'Accept', 'Ablehnen': 'Decline', 'Abbrechen': 'Cancel', 'Übernehmen': 'Apply', 'Entfernen': 'Remove', 'Speichern': 'Save',
  'Schließen': 'Close', 'Zurück': 'Back', 'Fertig': 'Done', 'Ansehen': 'View', 'Suchen': 'Search', 'Einladen': 'Invite', 'Einstellen': 'Hire',
  'Herunterladen': 'Download', 'Zuteilen': 'Assign', 'Beenden': 'End', 'Bewerben': 'Apply', 'Scouten': 'Scout', 'Zulassen': 'Allow',
  'Angebot machen': 'Make offer', 'Angebot abschicken': 'Send offer', 'Gegenangebot annehmen': 'Accept counter', 'Angebote suchen': 'Find offers',
  'Keine Nachrichten.': 'No messages.', 'Noch keine Spiele.': 'No games yet.', 'Nichts gefunden.': 'Nothing found.', 'Noch keine Statistiken.': 'No stats yet.',
  'Keine offenen Angebote.': 'No open offers.', 'Noch kein Titel.': 'No titles yet.', 'Spiel nicht gefunden.': 'Game not found.', 'Team nicht gefunden.': 'Team not found.',
  'Free Agent': 'Free agent', 'Free Agents': 'Free agents', 'Kommende FA': 'Upcoming FA', 'vereinslos': 'free agent', 'Vereinslos': 'Free agent',
  'Kapitän': 'Captain', 'Jugendspieler': 'Youth player', 'Rookie': 'Rookie', 'Two-Way': 'Two-way', 'Draft-Picks': 'Draft picks', 'Pick': 'Pick',
  'Trade': 'Trade', 'Trade-Suche': 'Trade finder', 'Angebote': 'Offers', 'Anfragen': 'Inquiries', 'Gerüchteküche': 'Rumor mill',
  'Angebote anderer Teams': 'Offers from other teams', 'Du bekommst': 'You get', 'Wen willst du abgeben?': 'Who do you want to trade?',
  'Kaderbedarf laut Co-Trainer': 'Roster needs (assistant coach)', 'Steht auf dem Trade-Block': 'On the trade block', 'Cap Space': 'Cap space', 'Kein Cap Space': 'No cap space',
  'nach dem Trade': 'after the trade', 'Die Trade-Deadline ist vorbei.': 'The trade deadline has passed.', 'Trade-Deadline': 'Trade deadline',
  'Gehaltsübersicht': 'Payroll', 'Spielergehälter': 'Player salaries', 'Staff-Gehälter': 'Staff salaries', 'No-Trade-Klausel': 'No-trade clause',
  'Spieleroption': 'Player option', 'Teamoption': 'Team option', 'Laufzeit': 'Length', 'Auslaufende Verträge': 'Expiring contracts',
  'Kontostand': 'Cash', 'Budget': 'Budget', 'Netto': 'Net', 'Saldo': 'Balance', 'Gehaltsbudget': 'Salary budget', 'Spielraum': 'Room',
  'Einnahmen & Ausgaben (laufende Saison)': 'Revenue & expenses (this season)', 'Fanartikel & Trikots': 'Merchandise & jerseys',
  'Einrichtungen': 'Facilities', 'Fan-Stimmung': 'Fan mood', 'Vertrauen': 'Confidence', 'Strenge des Vorstands': 'Board strictness',
  'Pressekonferenz': 'Press conference', 'Medienecho': 'Media echo', 'Fan-Stimmung (Verlauf)': 'Fan mood (trend)', 'Selbst posten': 'Post yourself',
  // Training, Staff, Medizin
  'Team-Training': 'Team training', 'Individuelles Training': 'Individual training', 'Schwerpunkt': 'Focus', 'Intensität': 'Intensity',
  'Locker': 'Light', 'Normal': 'Normal', 'Hart': 'Hard', 'Sehr hart': 'Very hard', 'wie Team': 'as team', 'Prognose/Jahr': 'Projection/yr',
  'Risiko/Wo.': 'Risk/wk', 'Ausgewogen': 'Balanced', 'Offense': 'Offense', 'Defense': 'Defense', 'Wurf': 'Shooting', 'Athletik': 'Athleticism', 'Taktik/IQ': 'Tactics/IQ',
  'Verletzungsrisiko im Training': 'Training injury risk', 'Heilung und Erholung': 'Healing and recovery',
  'Dein Staff': 'Your staff', 'Verfügbare Trainer & Staff': 'Available coaches & staff', 'Head Coach': 'Head coach', 'Co-Trainer': 'Assistant coach',
  'Development-Coach': 'Development coach', 'Chefscout': 'Head scout', 'Physio / Arzt': 'Physio / doctor', 'Physio': 'Physio', 'Development': 'Development', 'Scout': 'Scout',
  'Stelle frei': 'Vacant', 'läuft aus': 'expiring', 'Ex-Profi': 'Ex-pro', 'Klub-Legende': 'Club legend', 'Menschenführung': 'Man management',
  'Verletzte Spieler': 'Injured players', 'Verletzungen & Fitness': 'Injuries & fitness', 'Ausfälle & Fitness': 'Absences & fitness', 'Schonen': 'Rest', 'Risiko': 'Risk',
  'niedrig': 'low', 'mittel': 'medium', 'hoch': 'high',
  // Taktik
  'Aufstellung': 'Lineup', 'Spielsystem': 'System', 'Rollen & Vorgaben': 'Roles & instructions', 'Auswertung': 'Report', 'Closing Lineup': 'Closing lineup',
  'Empfehlung vom Coach': 'Coach recommendation', 'Taktik-Vorlagen': 'Tactic presets', 'Taktik-Auswertung': 'Tactics report', 'Spieler-Anweisungen': 'Player instructions',
  'Weitere Vorgaben': 'Further instructions', 'Matchplan': 'Game plan', 'Grundformation': 'Base defense', 'Help-Defense': 'Help defense',
  'Dreier-Anteil': 'Three-point rate', 'Offensivrebound': 'Offensive rebounding', 'Rotationstiefe': 'Rotation depth', 'Go-to-Spieler': 'Go-to player',
  'Kurz (8 Mann)': 'Short (8 men)', 'Tief (11 Mann)': 'Deep (11 men)', 'Coach darf umstellen': 'Coach may adjust', 'Plan durchziehen': 'Stick to the plan',
  '– Coach entscheidet –': '– coach decides –', 'Fünf auf dem Feld': 'Five on the floor', 'Spielzug': 'Play', 'Anteil': 'Share', 'Angriffe': 'Possessions',
  // Scouting, Draft, Offseason
  'NBA-Draft': 'NBA draft', 'Draft durchführen': 'Run the draft', 'Dein Big Board': 'Your big board', 'Prospect': 'Prospect', 'Probetraining': 'Workout',
  'Draft-Lotterie': 'Draft lottery', 'Letzte Picks': 'Recent picks', 'Mock Draft (Experten-Prognose, 1. Runde)': 'Mock draft (experts, round 1)',
  'Talente auf dem Radar': 'Prospects on the radar', 'Eigene Jugend': 'Own youth', 'Scouting-Reise': 'Scouting trip', 'Offseason': 'Offseason',
  'Offene Entscheidungen': 'Open decisions', 'Weiter zur Free Agency': 'Continue to free agency', 'Free Agents ansehen': 'View free agents',
  'Neue Saison starten': 'Start new season', 'Summer League': 'Summer League', 'Summer League spielen': 'Play Summer League', 'Sommertraining': 'Summer training',
  'Free Agency': 'Free agency', 'Restricted Free Agents': 'Restricted free agents', 'Offer Sheet': 'Offer sheet',
  // Historie, Team, Feier
  'Auszeichnungen': 'Awards', 'Titel': 'Titles', 'Vereinsgeschichte': 'Club history', 'Zurückgezogene Nummern': 'Retired numbers',
  'Ewige Bestenliste (Punkte)': 'All-time leaders (points)', 'Beste Saison': 'Best season', 'Zeitraum': 'Span', 'Saison in Zahlen': 'Season in numbers',
  'Punkte pro Spiel': 'Points per game', 'Rebounds pro Spiel': 'Rebounds per game', 'Assists pro Spiel': 'Assists per game',
  'Bisherige Saisons': 'Past seasons', 'Deine Saisons': 'Your seasons', 'Deine GM-Karriere': 'Your GM career', 'Meister dieser Saison': 'Champions this season',
  'Feiern': 'Celebrate', 'Finals-MVP': 'Finals MVP', 'Bester Spieler der Serie': 'Series MVP', 'Conference-Titel': 'Conference title', 'gegen': 'vs',
  'Spielervergleich': 'Player comparison', 'Transaktionen deines Klubs': 'Your club\'s transactions', 'Liga-News': 'League news',
  // Einstellungen
  'Simulation': 'Simulation', 'KI-Spielerchat': 'AI player chat', 'Über': 'About', 'Sprache': 'Language', 'Spielerbilder': 'Player images',
  'Datenbank': 'Database',
  // Übersicht
  'Heimspiel gegen': 'Home vs', 'Auswärts bei': 'Away at', 'Form Gegner': 'Opponent form', 'Gefährlichster Spieler': 'Most dangerous player',
  'Letztes Duell': 'Last meeting', 'auswärts': 'away', 'Markt öffnen': 'Open market', 'Einnahmen Saison': 'Season revenue', 'Ausgaben Saison': 'Season expenses',
  'Vorstand erwartet:': 'Board expects:', 'Staff-Meeting': 'Staff meeting', 'Ungelesen': 'Unread', 'Aufgaben': 'Tasks', 'Verletzungen': 'Injuries',
  'Alle gelesen': 'Mark all read', 'Zum Spieler': 'To player', 'Salary Cap': 'Salary cap', 'Live': 'Live', 'Details': 'Details', 'Rolle': 'Role',
  'Heute': 'Today', 'Form': 'Form', 'Ø Note': 'Avg grade', 'Bis': 'Until', 'Name': 'Name', 'Starter': 'Starter', 'Star': 'Star', 'Rotation': 'Rotation',
  'Talent': 'Prospect', 'Shooting': 'Shooting', 'Finishing': 'Finishing', 'Playmaking': 'Playmaking', 'Rebounding': 'Rebounding', 'Physical': 'Physical', 'Mental': 'Mental',
  'Frische im Schnitt': 'Avg freshness', 'Staff und Einrichtungen:': 'Staff and facilities:', 'Wirkung heute (mit Einrichtungen):': 'Effect today (with facilities):',
  'Mentor wählen (27+)': 'Choose mentor (27+)', 'Schützling wählen (bis 23)': 'Choose mentee (up to 23)', 'Vorschau': 'Preview', 'Sieg': 'Win', 'Niederlage': 'Loss',
  // G League
  'G League': 'G League', 'In die G League': 'Assign to G League', 'Zurückholen': 'Recall', 'Zehn-Tages-Verträge': '10-day contracts',
};

const PATTERNS: [RegExp, string][] = [
  [/^(\d+) J\.$/, '$1 yrs'], [/^(\d+) Spiele$/, '$1 games'], [/^(\d+) Tage$/, '$1 days'], [/^(\d+) Wochen$/, '$1 weeks'],
  [/^Platz (\d+)$/, '#$1'], [/^Platz (\d+) im Osten$/, '#$1 in the East'], [/^Platz (\d+) im Westen$/, '#$1 in the West'],
  [/^noch kein Spiel$/, 'no games yet'], [/^(\d+) Sp\.$/, '$1 GP'], [/^Titel seit Spielbeginn · (\d+)$/, 'Titles since start · $1'],
  [/^Mentoren \((\d+)\/(\d+)\)$/, 'Mentors ($1/$2)'], [/^Development-Coach: (\d+)\/99$/, 'Development coach: $1/99'],
  [/^Alle (\d+) anzeigen$/, 'Show all $1'], [/^(\d+) Spieler$/, '$1 players'], [/^(\d+) ungelesene Nachrichten$/, '$1 unread messages'],
  [/^Nächstes Spiel: (vs|@) (.+)$/, 'Next game: $1 $2'], [/^(.+) gewonnen$/, '$1 won'],
];

function tr(text: string): string | null {
  const t = text.trim();
  if (!t || t.length > 90) return null;
  const hit = EN[t];
  if (hit !== undefined) return text.replace(t, hit);
  for (const [re, rep] of PATTERNS) if (re.test(t)) return text.replace(t, t.replace(re, rep));
  // „Kader →“, „Gesucht:“ usw.: Kern übersetzen, Rand behalten
  const m = t.match(/^(.*?)\s*(→|:|…)$/);
  if (m && EN[m[1]]) return text.replace(t, `${EN[m[1]]}${m[2] === '→' ? ' →' : m[2]}`);
  return null;
}

const ATTRS = ['title', 'placeholder', 'aria-label'];
function walk(n: Node) {
  if (n.nodeType === 3) { if (n.parentElement?.closest('a[href^="#/player/"],a[href^="#/team/"],a[href^="#/coach/"],.no-tr')) return; const v = tr((n as Text).data); if (v !== null && v !== (n as Text).data) (n as Text).data = v; return; }
  if (n.nodeType !== 1) return;
  const el = n as Element;
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'TEXTAREA') return;
  for (const a of ATTRS) { const v0 = el.getAttribute(a); if (v0) { const v = tr(v0); if (v !== null && v !== v0) el.setAttribute(a, v); } }
  // Namen nie übersetzen (Spieler „Hart“, Teams …)
  if (el.tagName === 'A' && /^#\/(player|team|coach)\//.test(el.getAttribute('href') ?? '')) return;
  for (let c = el.firstChild; c; c = c.nextSibling) walk(c);
}

/** Beim Start aufrufen: bei Englisch Zahlenformat umstellen und Oberfläche beobachten. */
export function initLang() {
  const l = getLang();
  setLang(l);
  document.documentElement.lang = l;
  if (l !== 'en' || typeof MutationObserver === 'undefined') return;
  const run = () => walk(document.body);
  new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'characterData') walk(m.target);
      else if (m.type === 'attributes') walk(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  run();
}
