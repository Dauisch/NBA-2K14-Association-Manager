// Zentrale Datentypen. Engine und Welt verwenden nur diese Typen, keine UI.

export type Pos = 'PG' | 'SG' | 'SF' | 'PF' | 'C';
export const POSITIONS: Pos[] = ['PG', 'SG', 'SF', 'PF', 'C'];
export const POS_NAMES: Record<Pos, string> = {
  PG: 'Point Guard', SG: 'Shooting Guard', SF: 'Small Forward', PF: 'Power Forward', C: 'Center',
};

/** Sichtbare Attribute 1–99 (siehe Development/05). */
export interface Ratings {
  // Shooting
  three: number; mid: number; ft: number; shotIQ: number;
  // Finishing
  close: number; dunk: number; post: number; drawFoul: number;
  // Playmaking
  handle: number; pass: number; vision: number; speedBall: number;
  // Defense
  perD: number; intD: number; steal: number; block: number; helpD: number;
  // Rebounding
  oreb: number; dreb: number; boxOut: number;
  // Physical
  speed: number; agility: number; strength: number; vertical: number; stamina: number;
  // Mental
  iq: number; clutch: number; consistency: number; composure: number;
  leadership: number; teamwork: number; workEthic: number;
}
export type RatingKey = keyof Ratings;

export const RATING_GROUPS: { name: string; keys: RatingKey[] }[] = [
  { name: 'Shooting', keys: ['three', 'mid', 'ft', 'shotIQ'] },
  { name: 'Finishing', keys: ['close', 'dunk', 'post', 'drawFoul'] },
  { name: 'Playmaking', keys: ['handle', 'pass', 'vision', 'speedBall'] },
  { name: 'Defense', keys: ['perD', 'intD', 'steal', 'block', 'helpD'] },
  { name: 'Rebounding', keys: ['oreb', 'dreb', 'boxOut'] },
  { name: 'Physical', keys: ['speed', 'agility', 'strength', 'vertical', 'stamina'] },
  { name: 'Mental', keys: ['iq', 'clutch', 'consistency', 'composure', 'leadership', 'teamwork', 'workEthic'] },
];

export const RATING_NAMES: Record<RatingKey, string> = {
  three: 'Three-Point', mid: 'Mid-Range', ft: 'Free Throw', shotIQ: 'Shot IQ',
  close: 'Close Shot', dunk: 'Dunk', post: 'Post Moves', drawFoul: 'Draw Foul',
  handle: 'Ball Handling', pass: 'Passing', vision: 'Court Vision', speedBall: 'Speed with Ball',
  perD: 'Perimeter Defense', intD: 'Interior Defense', steal: 'Steal', block: 'Block', helpD: 'Help Defense',
  oreb: 'Off. Rebound', dreb: 'Def. Rebound', boxOut: 'Box Out',
  speed: 'Speed', agility: 'Agility', strength: 'Strength', vertical: 'Vertical', stamina: 'Stamina',
  iq: 'Basketball IQ', clutch: 'Clutch', consistency: 'Consistency', composure: 'Composure',
  leadership: 'Leadership', teamwork: 'Teamwork', workEthic: 'Work Ethic',
};

export type DevType = 'normal' | 'early' | 'late' | 'durable' | 'earlyDecline' | 'volatile';
export const DEV_TYPE_NAMES: Record<DevType, string> = {
  normal: 'Normal', early: 'Frühentwickler', late: 'Spätzünder', durable: 'Langlebig',
  earlyDecline: 'Früher Abbau', volatile: 'Wundertüte',
};

/** Versteckte Werte 1–99, nur über Scouting abschätzbar. */
export interface Hidden {
  potential: number; // POT als OVR-Zielwert
  devType: DevType;
  injuryProne: number; professionalism: number; ambition: number; loyalty: number;
  temperament: number; ego: number; adaptability: number; durability: number;
  determination: number; coachability: number;
}

export interface Contract {
  salary: number; // pro Saison in USD bzw. EUR (Liga-Währung)
  expires: number; // letzte Saison (Jahr, in dem die Saison endet)
  rookie?: boolean;
  option?: 'player' | 'team'; // Option auf das letzte Vertragsjahr
  playerOption?: boolean;
  teamOption?: boolean;
  noTrade?: boolean;
  poBonus?: number; // Prämie pro Saison, wenn das Team die Playoffs erreicht
}

export interface Injury { name: string; gamesOut: number; daysOut: number; severity: 1 | 2 | 3; relapse?: number; protocol?: number } // protocol: Gehirnerschütterungs-Protokoll Stufe 1–5

export interface StatLine {
  gp: number; gs: number; min: number; pts: number;
  fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number;
  orb: number; drb: number; ast: number; stl: number; blk: number; tov: number; pf: number; pm: number;
}
export const emptyStats = (): StatLine => ({
  gp: 0, gs: 0, min: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0,
  orb: 0, drb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, pm: 0,
});

export interface SeasonStats { season: number; teamId: string; league: string; playoffs: boolean; s: StatLine }

export interface Player {
  id: string;
  firstName: string; lastName: string;
  nat: string; // ISO-ähnlicher Ländercode, z. B. 'USA', 'GER'
  born: number; // Geburtsjahr
  heightCm: number; weightKg: number; wingspanCm: number;
  hand: 'R' | 'L';
  ratings: Ratings;
  hidden: Hidden;
  pos: Pos; // Hauptposition (abgeleitet, gecacht)
  ovr: number; // gecacht
  teamId: string | null; // null = Free Agent
  contract: Contract | null;
  jersey: number;
  morale: number; // 0–100
  fitness: number; // 0–100 (Energie zwischen Spielen)
  form: number; // −3 … +3
  injury: Injury | null;
  suspended?: number; // gesperrte Spiele (Platzverweis)
  intl?: { caps: number; pts: number; medals: string[] }; // Länderspiele (Sommer-Turniere)
  summerFocus?: string; // Sommertraining (Offseason), Schlüssel aus FOCUS
  injuryLog?: { season: number; day: number; name: string; days: number }[];
  stats: SeasonStats[];
  history: { season: number; ovr: number; pot: number; teamId: string | null }[];
  youth?: boolean; // Jugendspieler
  real?: boolean; // echter Spieler aus der Datenbank (Name nicht neu würfeln)
  realJersey?: boolean; // nur beim Anlegen genutzt
  fpool?: boolean;
  pitch?: { season: number; team: string; f: number }; // Pitch-Gespräch in der Free Agency
  cy?: number; // Vertragsjahr-Motivation (+Tagesform)
  buyout?: { season: number; league: string }; // Vertrag nach der Deadline aufgelöst (Buyout-Markt)
  farm?: boolean; // G League / ProA-Doppellizenz
  tenDay?: { until: number; n: number }; // NBA-Zehn-Tages-Vertrag
  tenDayLog?: { season: number; team: string; n: number };
  waiver?: { until: number; from: string; contract: Contract }; // NBA: 2 Tage auf der Waiver-Liste
  rfa?: { team: string; qo: number; season: number; sheet?: { teamId: string; salary: number; years: number } }; // Restricted Free Agent (NBA)
  twoWay?: { gp: number; up?: boolean }; // Two-Way-Vertrag (NBA): zählt nicht zum Kader, gp = NBA-Spiele dieser Saison
  loan?: { from: string; until: number; since: number; gp: number; min: number; stash?: Contract }; // ausgeliehen // wartet im Fantasy-Draft auf ein Team
  draftYear?: number; // Draft-Prospect in diesem Jahr
  draftInfo?: [number, number, number] | 'UD'; // [Jahr, Runde, Pick] oder Undrafted (lokal über Hash zugeordnet)
  careerAwards?: string[]; // Historische NBA-Auszeichnungen vor Spielbeginn
  careerHist?: import('../data/player-facts').CareerRowTuple[]; // Historische NBA-Saisons vor Spielbeginn
  combine?: import('../world/combine').CombineRes; // Draft-Combine-Werte
  custom?: boolean; // vom Nutzer erstellt
  /** 2K14-Karriere: Platz in der .ROS, ASA_ID und die 42 2K-Ratings (ganze Zahlen 25–99, Reihenfolge ros/codec RATING_KEYS) */
  ext2k?: { idx: number; asa: number; r: number[]; /** Werte, mit denen 2K14 rechnet (Rohwert/3 gerundet statt abgeschnitten), nur wo sie von r abweichen */ g?: number[]; /** Größe in cm wie in der Datei (für die OVR) */ h?: number; d?: number; pt?: number; /** aus einer Draft-Klasse (.FDC): Jahrgang und Datensatz; idx = -1, bis der Export einen Platz in der .ROS vergibt */ fdc?: { y: number; i: number }; /** eigene Kopfdatei png<head>.iff im Mod-Ordner (Kopie des Platzkopfs, vom Export vergeben) */ head?: number; /** im Spiel abgelesene OVR: v = 2K-Wert, c = Formelwert zu dem Zeitpunkt */ fix?: { v: number; c: number } }; // pt = Porträt-Nummer (PortrID) // d = OVR-Angleichung (world/ext2k calibrateOvr)
  retired?: boolean;
  lastGames: number[]; // Game-Score der letzten Spiele (für Form)
  grades?: { season: number; sum: number; n: number }; // Spielnoten der laufenden Saison
  promises: { kind: string; due: number; text: string; base?: { gp: number; gs: number; min: number } }[];
  transferListed?: boolean;
  role?: string; // Kaderrolle (world/roles.ts)
  neg?: { patience: number; blockedUntil: number; lastCounter?: number };
  mood?: string; // letzte Stimmungsursache
}

export interface Tactics {
  pace: number; // −2 … +2
  threes: number; // −2 … +2 (Dreier-Anteil)
  defense: 'man' | 'switch' | 'zone' | 'zone32' | 'zone131'; // zone = 2-3
  offense?: 'auto' | 'balanced' | 'pnr' | 'motion' | 'princeton' | 'horns' | 'fiveout' | 'post' | 'iso'; // Angriffssystem (auto = Coach wählt)
  pnrD?: 'auto' | 'drop' | 'hedge' | 'blitz' | 'switch' | 'ice'; // Pick-and-Roll-Verteidigung
  helpD?: 'packline' | 'normal' | 'deny'; // Help-Defense: Zone zu (Packline) oder Passwege zu (Deny)
  crash?: number; // −2 … +2: Rückzug vs. Offensivrebound
  goTo?: string; // Go-to-Spieler (bekommt mehr Abschlüsse)
  depth?: 'short' | 'normal' | 'deep'; // Rotationstiefe
  coachAdjust?: boolean; // Coach darf im Spiel umstellen (Standard ja)
  pressure: number; // −2 … +2 (Aggressivität: mehr Steals, mehr Fouls)
  starters: string[] | null; // null = Coach entscheidet
  minutes: Record<string, number>; // Minutenrahmen-Vorgaben (max)
  priority: 'win' | 'develop';
  rest?: 'none' | 'b2b'; // Load Management: ältere Stars/Müde bei Back-to-Back schonen
  restDomestic?: boolean; // Doppelbelastung: in der nationalen Hauptrunde müde Leistungsträger schonen, wenn ein EuroLeague-Spiel naht
  instr?: Record<string, 'more' | 'less' | 'three' | 'rim'>; // Spieler-Anweisungen: mehr/weniger Würfe, mehr Dreier, zum Korb
  hack?: string; // Hack-a-Player: diesen Gegner gezielt foulen (nur im Live-Spiel)
  closers?: string[]; // Closing Lineup: diese 5 stehen in knappen Schlussphasen auf dem Feld
  stop?: string; // nur für ein Spiel (Matchplan): Spieler-ID des gegnerischen Stars, der gedoppelt wird
}

export interface Coach {
  id: string; name: string; nat: string; age: number;
  rating: number; // 1–99, Sterne = ceil(rating/20)
  tactical: number; adjust: number; manMgmt: number; development: number;
  style: 'veterans' | 'youth' | 'defense' | 'offense' | 'balanced';
  salary: number; expires: number;
  teamId: string | null;
  role: 'head' | 'assistant' | 'dev' | 'scout' | 'medical';
  ex?: { team: string | null; gp: number; pts: number }; // ehemaliger Spieler
  noExt?: number; // lehnt in dieser Saison eine Verlängerung ab (Abwerbeversuch abgelehnt)
}

export interface Team {
  id: string;
  leagueId: LeagueId;
  conf?: string; // NBA: 'East' | 'West'
  city: string; name: string; abbr: string;
  /** Voller Vereinsname, falls er nicht „Stadt + Name“ lautet (echte Datenbank, z. B. „FC Bayern München“) */
  full?: string;
  colors: [string, string];
  arena: string;
  naming?: { sponsor: string; perYear: number; until: number; orig: string }; // Namensrechte der Halle
  namingHistory?: boolean;
  market: number; // 1–5 (Marktgröße)
  prestige: number; // 1–99
  tactics: Tactics;
  facBase?: number; // Summe der Start-Einrichtungen (Grundlage für Unterhaltskosten)
  captain?: string; // Spieler-ID des Kapitäns (sonst automatisch: beste Führung)
  retiredJerseys?: { no: number; name: string; season: number; playerId: string; gp: number }[]; // gesperrte Trikotnummern
  sysFam?: Record<string, number>;
  domestic?: LeagueId; // spielt zusätzlich in dieser nationalen Liga (z. B. Bayern: EuroLeague + BBL)
  natLeague?: string; // nationale Liga, die nicht simuliert wird (nur Belastung), z. B. Liga ACB // Eingespieltheit je Angriffssystem 0–100
  dead?: { pid: string; name: string; amount: number; from: number; until: number; stretch?: boolean }[]; // tote Gehälter (NBA: entlassene Spieler zählen weiter zum Cap)
  finances: { budget: number; cash: number; revenue: number; expenses: number; ticketPrice: number; budgetRaise?: number; merch?: number; catering?: number; breakdown?: { tickets: number; tv: number; sponsor: number; salaries: number; staff: number; ops: number; attendance: number; tax?: number; merch?: number; catering?: number; jerseys?: Record<string, number> } };
  fanMood: number; // 0–100
  facilities?: { training: number; medical: number; youth: number; arena: number; scouting?: number; fanzone?: number; housing?: number };
  human?: boolean;
}

export type LeagueId = 'NBA' | 'EL' | 'BBL' | 'ACB' | 'BSL' | 'GBL' | 'ABA' | 'LKL' | 'LBA' | 'LNB' | 'ISR';
export type Ruleset = 'NBA' | 'FIBA';
