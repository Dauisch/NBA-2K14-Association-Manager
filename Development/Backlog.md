# Backlog (Stand 13.12.2026, aus Luis' Feedback)

Reihenfolge = Priorität. ✓ = erledigt.

## A. Schnelle UI-Punkte
✓ 1. „Transfers“ heißt überall „Trades“.
✓ 2. Spielerprofil: Gesicht deutlich größer.
✓ 3. Herkunft: nicht mehr jeder „USA“ (bis die Faktendatenbank da ist: Nation unbekannt statt falsch).
✓ 4. Taktik: Umschalter Nummer/Gesicht; Bank als Kreise statt ganzer Zeilen; Spielsystem und Rollen nicht rechts oben, sondern Mitte/unten; Ziehen per Maus und auf dem iPad per kurzem Halten.
✓ 5. Start: Frage „Mit Tutorial spielen?“. Hauptmenü leichter erreichbar.
✓ 6. Einstellungen (inkl. Verhandlungs-Schwierigkeit) als Pop-up statt verstreut im Spiel.

## B. Mittel
7. (16.12. gebaut, Spieltest offen: BMTEST6_DRAFT.ROS) Draft-System mit echten Draft-Klassen: KMTS-Klassen 2027–2030 (.FDC im Mod-Ordner) lesen, Draft im Manager, Gedraftete in freie .ROS-Plätze schreiben (mit gültigem Gesichtsblock, damit sie im Spiel nicht unsichtbar sind). Ab 2031 eigene Klassen erzeugen, gleiches Schreiben.
8. Rückschreiben in die .ROS (Plan Schritt 5) und Ablauf „eigenes Spiel in 2K14 spielen → Box-Score per Screenshot importieren“.
9. OVR wie in 2K: Formel aus ~30 im Spiel abgelesenen Gesamtwerten (Luis), 2K-Originalwerte im Profil zeigen.
✓ 10. G-League (gab es schon: Kader → G League): Spieler runterschicken (Kaderplatz frei, Gehalt läuft weiter, wie in der NBA); Two-Way gibt es schon.
✓ 11. (16.12.) Trade-Suche wie in 2K (Trades → Trade-Suche, ohne KI): eigene Spieler wählen → Angebote aller Teams; Hilfe durch die lokale KI (Ollama).
✓ 12. (16.12., `world/daily.ts`: Zuspätkommen, Nachtleben, kritischer Post, Startplatz-Wunsch, Pause für Veteranen, Charity, Interview, Extraschichten, Überlastung, „Team ist platt“; etwa eins pro Woche, hält „Weiter“ an) „Weiter“ simuliert Tage mit Ereignissen (Disziplin, Presse, Verletzungen, Wünsche), die Entscheidungen verlangen.

## C. Groß
13. Faktendatenbank ohne Namen: Herkunft, Auszeichnungen (MVP, DPOY …), Spannweite, Werdegang je Spieler. Im Repo nur unter einem Schlüssel aus der .ROS (z. B. Hash von Name + Geburtsdatum), Namen kommen nur aus der Datei. Ohne .ROS: fiktive Namen.
✓ 14. (16.12., `world/load.ts`: Intensität begrenzt die Frische (Hart 92 %, Sehr hart 84 %), Entwicklung ±15–30 %, Trainingsverletzungen nach Arzt + Medizin-Einrichtung, Frische und Risiko je Spieler auf der Trainingsseite, Staff-Wirkung in Prozent auf Training und Staff) Training mit Gewicht: Intensität ↔ Verletzungsrisiko, Trainer- und Ärztequalität wirken spürbar, Entscheidungen statt Klicks.
15. Einrichtungen wie in Dream League Soccer: Fanzone (Rabattaktionen), Rekrutierungszentrum (Scouts), Trainingszentrum, Medizin, Unterkunft; mit Geld ausbauen; schräge 3D- oder Pixel-Ansicht (Vorlage: 3D-Vorschau aus Luis' Wirtschaftssimulator). Luis' Screenshots (13.12.) dienen nur als Anregung, eigenes Design: Campus mit Halle (Kapazität), Trainingszentrum, Medizin (weniger Verletzungen), Scouting/Rekrutierung, Fanzone, Kommerz, Unterkunft; je 1–5 Sterne mit konkreten Boni und Ausbaukosten.
✓ 16. Englische Oberfläche (Sprachumschalter). Stufe 1 (16.12.): Einstellungen → Sprache, `ui/i18n.ts` übersetzt Menüs, Knöpfe, Tabellen, Seitentitel per Wörterbuch auf dem DOM; Zahlen mit Punkt, englisches Datum. Offen: lange Hilfetexte, Nachrichten, Ereignisse.
17. Trikots anpassen: schwierig, da im Spiel selbst; zurückgestellt.

## Nachträge 13.12. (Luis)
18. Draft-Test im Spiel vorab: Test-.ROS mit 1–2 gedrafteten Spielern (gültiger Gesichtsblock, generisches Gesicht), Luis spielt damit, erst danach Draft-Schreiben freigeben.
✓ 19. Spieler ohne Porträt: erzeugter Platzhalter (Silhouette in Teamfarben mit Initialen) statt leer/schwarz. 
✓ 20. Eigenes Bild je Spieler: Bearbeiten-Knopf im Spielerprofil → Bild wählen (nur lokal in IndexedDB); in den Einstellungen mehrere auf einmal (Dateiname = Name oder Porträt-Nummer).

## Feedback Runde 2 (13.12., Luis)
Erledigt: Weiter läuft Tag für Tag bis zur nächsten Nachricht ✓, ⋯-Menü (Einstellungen, Hilfe, Editor, Hauptmenü; schließt beim Tippen daneben) ✓, Suche breit oben ✓, Taktik-Ziehen mit Gesichtern ✓, #/Gesicht-Knöpfe rechts neben dem Feld ✓, größere Gesichter im Kader ✓, Persönlichkeit als eigener Reiter ✓.
Offen:
- **Trades neu**: je Seite ~5 große abgerundete Plätze, je Platz Spieler (Gehalt, Rating, Alter, Position) oder Draft-Pick (Auswahl rechts daneben); Standard 2 Teams, „Team hinzufügen“ für 3–4-Team-Trades; rechts Partnerteam wählen; Verhandlung mit Nachrichten und Gegenangeboten.
- **Trade-Suche** (2K-Trade-Finder, optional lokale KI).
- **Gespräche-Reiter**: beliebigen Spieler suchen und über lokale KI sprechen (z. B. Wechsel nach der Saison); Persönlichkeit je Spieler aus Karriere abgeleitet. Gespräch im Profil als Pop-up.
- Verträge-Seite → „Free Agents“.
- Taktik-Reiter größer und mit mehr Inhalt.
- Englische Oberfläche (noch nicht vorhanden).

## Reihenfolge (Luis 13.12. abends)
1. **Jetzt:** Zurückschreiben in die .ROS (Trades, Verträge, Ratings, Verletzungen), damit in 2K gespielt werden kann.
2.–4. **Später:** Trade-Bildschirm + Trade-Suche, Gespräche mit Spielern über lokale KI, Englisch.
- **Später, Bild-Upload-Dialog:** je Spieler Link zur Wikipedia-Seite und zur Websuche nach Bildern, dazu Grunddaten aus der .ROS (Größe, Gewicht, Position, Alter) als Vorlage für Luis' eigene Bilder (ComfyUI). Keine von Claude geschriebenen Aussehens-Beschreibungen echter Personen.

## Spielen in 2K14 (Luis 13.12. abends)
- Ablauf: Jedes eigene Spiel als Schnellspiel/Freundschaftsspiel in 2K14 mit der übertragenen .ROS, keine 2K-Association.
- Vor jedem Spiel wählbar „In 2K14 spielen“ mit Viertellänge (beliebig, z. B. 4 Min. → ×3, 5 Min. → ×2,4). Beim Box-Score-Import alle Zählwerte und Minuten × 12/Länge, Quoten bleiben.
- Box-Score automatisch erfassen (z. B. Mod, die das Ergebnis ausliest); Grundlage bleibt der Screenshot-Import. Machbarkeit prüfen.
- Pokal bzw. Feier bei Playoffs und Finals, evtl. über eine Mod. Machbarkeit prüfen.

## Feedback Runde 3 (13.12. abends, Luis)
Grundsatz: Alles muss **ohne lokale KI** voll spielbar sein (KI nur Zusatz). Box-Score-Import ohne KI: Texterkennung im Browser oder Eingabe von Hand. Export der .ROS braucht keine KI.
- Taktik: statt „Coach entscheidet / Meine Vorgabe“ oben rechts Knopf „Empfehlung vom Coach“, sonst stellt man selbst auf. Beim Ziehen den Namen mitziehen.
- **Alles anklickbar**: Spieler (auch Bild), Teams, Staff/Mitarbeiter überall verlinken; beim Überfahren unterstreichen.
- Nationalitäten reparieren (wie, ist egal).
- Navigation: Vorstand → Management, Presse & Fans und Historie → Liga, Medizin weiter nach unten.
- Kalender-Datum oben antippen → Spielplan.
- Fremde Spiele (z. B. Knicks gegen Bucks): Spielbericht mit Topscorern wie beim eigenen Spielplan, alles anklickbar.
- Spielbericht: „Entscheidende Szene“ entfernen (verbuggt, „Nochmal“ zeigt nur „Wiederholung“). Wurfkarte als ganzes Feld, links/rechts je Team umschaltbar. Führungsverlauf gefällt.
- Verträge: im Spielerprofil Vertrag direkt antippbar (kein Stift-Symbol, kein extra „Verlängern“), Verhandlung als Gespräch mit Spieler bzw. Berater.
- Statistik: Zeilen sollen beim Wechsel Übersicht ↔ andere Reiter nicht verrutschen (Nummer und Spieler fest). Bei „Teams“ verschwindet „Playoffs“: Saison/Playoffs-Auswahl links und immer sichtbar. Hinweistexte (Mindestversuche, „Spaltenkopf antippen zum Sortieren“) entfernen.
- Jugend/Scouting: Scouts und Draft-Klassen ausbauen.
- Einrichtungen: zusätzliche Einrichtung und 3D-Ansicht.
- Tagesrating „Heute“ beim Export in die .ROS: umgesetzt (Häkchen „Tagesform einrechnen“, Standard an). Genau gleicher 2K-OVR erst mit der OVR-Formel.

## Box-Score-Mod (Luis 13.12., geplant „wenn neues Limit“)
- Memory-Reader für NBA 2K14: liest nach einem Schnellspiel den Box Score direkt aus dem Speicher (Cheat-Engine-Adressen suchen, kleines Hilfsprogramm schreibt JSON, die Seite liest es ein). Ersetzt die Screenshots. 2K14 speichert Freundschaftsspiele nirgends als Datei (13.12. geprüft).

## Roster nur mit den zwei Teams der Partie (Luis 15.12.)
- Wunsch: In 2K14 beim Schnellspiel nicht durch alle Teams blättern müssen. Teams komplett aus der .ROS zu entfernen geht vermutlich nicht, weil 2K14 feste 30 NBA-Plätze erwartet. Zu prüfen sind: Teams in der Auswahl ausblenden (Team-Flag), Reihenfolge der Auswahl ändern, oder Spiel-Kader auf die ersten beiden Plätze legen. Erst nach der Box-Score-Mod, jeweils mit einer Test-.ROS.
- Stand 15.12. (Box-Score-Mod): Spielzusammenfassung gefunden (Viertelstände je Team als 4 Bytes direkt hinter dem Teamnamen UTF-16, 532 Byte zwischen den Teams, danach Namen der besten Spieler). Die Spielerwerte (PKT, REB, FG …) stehen weder als 1/2/4-Byte-Zahlen noch als float hintereinander, auch nicht mit festem Abstand je Spieler. Vermutung: bitgepackt wie in der .ROS oder erst beim Anzeigen berechnet. Nächster Versuch: Differenzsuche im laufenden Spiel, Zeiger auf die Zusammenfassung, Text der Tabelle (UTF-16). Werkzeuge: tools/boxscore/*.ps1.

- Stand 15.12. abends (Live-Spiel + Speicherabzug Spiel 1, Dateien in den Projektdateien 2k14/boxscore-mod/):
  - Spielertabelle ab 0x01C574E8, je Spieler 0x444 Byte, 24 Einträge, in beiden Spielen an derselben Adresse. Index 0–11 = Team A, 12–23 = Team B (u16 bei −4 = Index). Index-Reihenfolge = Rotation/Kader des Teams (Starter PG..C zuerst, zu prüfen gegen die .ROS).
  - Ab dem Eintrag: Block aus 46 u16 (0x5C Byte), danach 4 Viertelblöcke gleicher Form. u32 PKT, dann FTM/FTA, 2PM/2PA, 3PM/3PA. Der Rest des Blocks sind Wurfzonen (Treffer/Versuche/Punkte), keine Box-Werte. Teamsumme steht ab 0x01DE2188 im selben Format (Team A, Team B +0x484).
  - +0x330 u16: 13 = auf dem Feld, 15 = Bank; +0x334 = Aufstellungsplatz 1–5.
  - REB, AST, STL, BLK, TO und MIN stehen nicht als Zähler im Eintrag und auch nicht als Liste mit festem Abstand (u8/u16/u32/float über den ganzen Abzug 0x01000000–0x03000000 gesucht). Ein Ballverlust ändert nur eine Ereignisliste bei +0x23C..+0x290. Vermutung: liegen außerhalb des Abzugs oder werden aus dem Spielprotokoll berechnet.
  - Nächster Schritt: Differenzsuche über den ganzen Prozess je Einzelereignis (Rebound, Assist, Steal, Block), etwa 10 Minuten mit Luis.
  - Live-Runde 15.12. 17:00–17:25 (Ganzspeicher-Differenzen je Einzelereignis, Werkzeug stat-probe.ps1 auf Luis' PC): Statistikzeile des gesteuerten/ersten Spielers (L. Ball) ab 0x01DF1D28, alles u16: 1D3A FGA, 1D3C FGM, 1D3E/1D40 FT (Reihenfolge M/A offen), 1D42 TO, 1D44 PF (Fouls, im 2K-Box-Score Spalte FLS), 1D48 3PA, 1D4A 3PM, AST = 1D32 oder 1D34 (beide +1 beim Assist), STL = 1D28 oder 1D36, 1D6E = „BP“ (+3 bei Assist zum Dreier und beim eigenen Dreier, wohl Punkte inkl. vorbereiteter). REB/OREB/BLK noch offen (Ball hatte 0). Davor Zeigerblock (u32 ~0x0488xxxx) bei 0x01DF1CC0. Zweite, ähnliche Zeile bei 0x01DF3494 (zählt Fouls und TO mit, Würfe höher, keine Assists): wohl Sammel-/Teamzeile. Pro Team nur ein Block mit zwei Zeilen, Blöcke 0x11D4 auseinander. Offen: wo stehen die Zeilen der übrigen Spieler (evtl. nur gesteuerter Spieler hier, andere über die Zeiger). Plus/Minus steht nicht dort, wird aus Spielstand + „auf dem Feld“ berechnet. Minuten: Runde gemacht, Auswertung offen.
  - Nächste Runde (neues Spiel reicht, Adressen vorher prüfen): kurze Pausen direkt vor/nach je einem Rebound (offensiv/defensiv), Steal, Block, gern von verschiedenen Spielern; dabei Zeigerblock folgen, um die Zeilen aller Spieler zu finden.

- 16.12.: BM-Sync gebaut (tools/bm-sync, Seite: Karte „Automatisch aus 2K14“ + Hinweis „Neues 2K-Spiel erkannt“). Spieltest mit Luis steht aus. Danach: OVR aus dem Speicher lesen.

## Nacht 16.12. (Claude, Luis schlief)
- ✓ Trade-Suche: eigene Spieler antippen (max. 3), optional Position, alle Teams machen ihr bestes Angebot, „Übernehmen“ lädt es in den Trade-Reiter.
- ✓ Trade-Bildschirm: je Seite feste, abgerundete Plätze (Spieler mit Rating, Position, Alter, Gehalt oder Pick), Partnerteam rechts oben, Antwort des Partner-GMs als Sprechblase. Offen: 3–4-Team-Trades.
- ✓ Gespräche: eigener Menüpunkt, beliebige Spieler suchen; fremde Spieler reden über Wechselgedanken (ohne Moralwirkung), Gespräch im Profil als Pop-up.
- ✓ Campus (Management → Campus): Schrägansicht aller Einrichtungen, neu Rekrutierungszentrum (genauere Potenzial-Einschätzung), Fanzone (Fanartikel, Stimmung), Spielerunterkunft (Moral, Free Agents).
- ✓ Aufräumen: Hilfe ohne EuroLeague/BBL/Nationalteams, Ligafilter und Nationalteam-Reiter nur bei mehreren Ligen. Wurfkarte: Gast links.
- ✓ BM-Sync: Verlängerung wird übernommen, wenn der fünfte Abschnitt die Punkte genau ergänzt (ungeprüft, braucht ein Spiel mit OT).
- ✓ 16.12. abends: OVR exakt aus dem Spielcode (src/ros/ovr2k.ts, 77/77 abgelesene Werte gleich), keine Live-Runde mehr nötig.
- Offen: Adressen nach 2K-Neustart (zeigt sich beim nächsten Spiel), Englisch nur Stufe 1 (Beta), 3–4-Team-Trades.

## Playoffs und Finals (16.12.)
✓ Feier mit eigenem Pokal (SVG, kein Liga-Logo) nach jeder gewonnenen Serie (klein), Conference-Titel und Meisterschaft (Konfetti, Finals-MVP mit Bild). Finals-MVP als Auszeichnung für jeden Meister, Conference-Titel werden für alle Teams gemerkt und stehen mit dem Pokalschrank in der Vereinsgeschichte. `world/trophy.ts`, `ui/celebrate.tsx`. Pokal/Feier direkt in 2K14 per Mod: nicht umgesetzt (keine Schnittstelle).
