# 2K14 Association Manager – Übergabe (Stand 13.12.2026)

Eigene, öffentliche Seite für die NBA-2K14-Association (Auftraggeber Luis, **Antworten auf Deutsch**). Hervorgegangen aus `Dauisch/basketball-manager` (Branch `claude/project-thread-arqx5a`, Stand 9cf5457); das alte Repo bleibt unverändert. Engine, Welt und UI sind von dort übernommen, die Doku dort (`CLAUDE.md`, `Development/`) gilt für die übernommenen Teile weiter.

## Regeln (öffentliche Seite)
- **Nie ins Repo:** echte Spieler-/Trainernamen, echte Teamnamen, NBA/2K-Logos, `.ROS`-Dateien. Teamnamen und Spieler kommen nur zur Laufzeit aus der .ROS des Nutzers (`dbFrom2k`).
- `src/data/nba-base.json` = NBA-Grundgerüst ohne Namen (Team-IDs, Geo-Städte, Konferenzen, 2K-Kürzel, fiktive Farben/Hallen).
- `src/data/default-db.json` (fiktive Welt mit allen Ligen) dient nur noch den Engine-Tests.
- Ratings im Manager und beim Schreiben ganze Zahlen 25–99. Nach Trades Rotation nach echter Position neu ordnen (`rebuildRotation`).
- Keine Emojis/Flaggen in der Oberfläche, Akzent Lila (Design-Regeln wie im Basketball-Manager).

## Technik
- Vite + Preact 10 + TypeScript, Vitest. Build nach `dist/` (nicht committet). Cloudflare Pages: `npm run build`, Ausgabe `dist`, Branch `main`.
- `src/ros/codec.ts`: .ROS lesen/schreiben (Trades, Ratings, Gehälter, Verträge, Verletzungen, Free Agents, Prüfregeln). `scripts/ros-check.ts` = Lesetest an einer echten Datei (mit rolldown bündeln).
- `src/world/ext2k.ts`: Welt aus der .ROS (`read2k`, `dbFrom2k`, 2K→Manager-Umrechnung `ratingsFrom2k`, `calibrateOvr`).
- Startseite (`src/ui/pages/start.tsx`): nur „Neue Association“ aus .ROS-Datei, kein normaler Modus.
- Spielerbilder: `src/ros/portraits.ts` (portrait.iff = Verzeichnis, Schlüssel = CRC32 der Porträt-Nummer als Text mit mind. 4 Stellen; portrait.cdf Eintrag i ab i·349792 + 240 Byte, DXT5 512×512) und `src/ui/portraits.tsx` (Mod-Ordner per `showDirectoryPicker`, Handle in IndexedDB `bm-mod-dir`, WebP-Vorschau 192 px im Cache `bm-pt-<id>`, Komponente `Face`). Porträt-Nummer = PortrID im Spieler-Datensatz Bit 256/16 (`p.ext2k.pt`); Bit 498/16 meist gleich (png####.iff-Gesicht, 65535 = keins). KMTS-Mod „NB4 2KI4 - 2K27“: 770 Porträts, ~676 Spieler mit Bild. Bilder nie ins Repo.
- Teamlogos: `src/ros/logos.ts` liest `logoNNN_wm.iff` (512×512 Primärlogo; Nummer über Teamkürzel `LOGO_FILE`, nicht der 2K-Team-Index). .iff: Magic 0xFF3BEF94, Blockanzahl @0x10, Tabelle @0x14 + u32 − 1, je Block 32 Byte (+20 Offset, +24 Länge), Block „ZLIB“ + 12 Byte Kopf + zlib. Block 0 = Texturkopf (Format @8 „DXT5“ oder 21 = BGRA, Breite/Höhe @0x68/0x6A), Block 1 = Pixel mit Mips. Ecken 4×4 haben Farbflecken (= Teamfarben, `colors`), werden transparent gesetzt. `TeamBadge` zeigt das Logo, sonst das Schild (Cache `bm-logo-<Kürzel>`).
- Testdateien BMTEST*.ROS liegen in den Projektdateien (`/mnt/project-files/2k14/`), nicht im Repo.

## Nächste Schritte (Plan: https://claude.ai/artifact/TH5XwhTNWwWwwg3uerWEmk)
1. Schritt 5 gebaut (13.12.): `src/world/write2k.ts` `exportTo2k(s, original)` schreibt Wechsel, Entlassungen, Verpflichtungen, Verträge, Ratings (Manager-Änderung anteilig zurück auf die 2K-Werte), Verletzungen (neue = Art 68) und Rückennummern; ohne Änderungen bytegleich. Original-.ROS liegt je Spielstand in IndexedDB (`bm-ros-src-<saveId>`), Dialog `src/ui/export2k.tsx` im ⋯-Menü. Offen: Spieltest durch Luis, eigene Draft-Picks (nicht in der Datei) werden noch übersprungen.
2. „In 2K14 spielen“ gebaut (13.12.): Seite `src/ui/pages/play2k.tsx` (`#/play2k/<Spiel>`, ⋯-Menü „Nächstes Spiel in 2K14“ und Spielabfrage), Logik `src/world/play2k.ts` (Hochrechnen 12/Viertellänge, `buildResult` → `liveResults` + `advanceDay`, Texterkennung mit tesseract.js im Browser, `parseBoxText` mit einstellbarer Spaltenreihenfolge `settings.cols2k`, mehrere Screenshots werden zusammengeführt). Eingaben je Spiel im localStorage `bm-2k-<Spiel>`. Fremde Spiele speichern einen kompakten Box Score (`Game.mini`, `Game.qs`). Testschritte: `Development/Test_In_2K14_spielen.md`. Offen: echte 2K14-Spaltenreihenfolge (Luis), Viertelstände (aktuell gleichmäßig verteilt), Mod zum automatischen Auslesen.
2b. BM-Sync gebaut (16.12.): `tools/bm-sync/bm-sync.ps1` (PowerShell + C#, nur ReadProcessMemory) liest den Box Score aus nba2k14.exe und bietet ihn auf http://127.0.0.1:27014 an (`/status`, `/box`, `/debug`; letztes Spiel bleibt in `letztes-spiel.json`). Speicheraufbau steht im Kopf des Skripts (Statistikblock 0x01DF1CD8, Spielertabelle 0x01C574E8, sonst Mustersuche). Offline-Test: `-Abzug mem.bin -Basis 01000000`. Seite: `src/world/sync2k.ts` (Zuordnung über Namen aus den Spielerobjekten, Team A/B über Namen), Karte „Automatisch aus 2K14“ auf `play2k` und Hinweis `src/ui/sync2k-banner.tsx` auf allen Seiten. Offen: Test im echten Spiel (Namen-Kodierung, Adressen nach Neustart), Verlängerung (nur 4 Viertelblöcke).
3. OVR-Formel aus ~30 im Spiel abgelesenen Werten (Luis), danach Umrechnung nachziehen.
4. Übernommene Seiten aufräumen, die nur für EuroLeague/BBL/Nationalteams Sinn haben.
