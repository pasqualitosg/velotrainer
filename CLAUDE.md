# Velotrainer

Web-App für den Hometrainer **Tacx Flux 2 Smart** (Bluetooth-Name `Tacx Flux-2 17032`; der Name spielt für die Verbindung keine Rolle, gefiltert wird auf den FTMS-Dienst).

## Stand / Phasen
- **Phase 1 (fertig):** verbinden und Messwerte live anzeigen (Watt, Kadenz, Tempo).
- **Phase 2a (fertig im Code, Version 6, heute in `/v6`):** ERG-Modus per FTMS Control Point. Meilenstein-Test am Trainer (200 W bei 55/70/90 U/min) steht noch aus.
- **Beta (`/beta`, ab Version 7, 26.12.2026):** Phase 2b (Steigung, Gewicht, Kalibrierung) + Phase 3 (Workouts, FTP/Zonen, .zwo-Import, FTP-Rampentest) + neues Design mit Spiel-Elementen. Ab Version 12 (28.12.2026) zusätzlich Phase 5 (Fahrten sekundengenau speichern, Auswertung, FIT-Export) und das Laptop-Cockpit. Ab Version 13 (29.12.2026) zusätzlich die «Weltreise»: neun geführte Fahrten in animierten 3D-Welten. Ab Version 15 (30.12.2026) zusätzlich die Fahrt «Montepulciano» (30 Min., mittel). Ab Version 16 (30.12.2026) zusätzlich die echte Strecke «Gracciano – Montepulciano» mit echter Steigung am Trainer und die Steigungsanzeige in % auf jeder Weltreise. Ab Version 17 (30.12.2026) fährt «Gracciano – Montepulciano» durch eine vermessene Landschaft (`geoview.js`, `geo/montepulciano`). Ab Version 19 (30.12.2026) sieht diese Fahrt fotoähnlich aus (Fotohimmel, Fotostoffe, gewachsene Bäume, echte Fensteröffnungen, ausmodellierte Fahrer). Ab Version 20 (30.12.2026) treten die Fahrer in allen Welten richtig herum, das Bild ist bei gleichem Aufwand schärfer (Bilder werden über die Zeit zusammengerechnet) und es gibt die Grafikstufe «Maximal». Ab Version 21 (30.12.2026) haben die Häuser am Corso ihr wirkliches Aussehen nach Fotos (`geotown.js`), dazu Bogen über der Strasse, Sant’Agostino mit Treppe, Palazzo Comunale mit Zinnen, Schilder, Laternen, Tische. Ab Version 22 (31.12.2026) sind dort Leute unterwegs (`geopeople.js`), der Bogen steht am belegten Ort und die Häuser um die Piazza delle Erbe sind nach Fotos nachgezogen. Ab Version 23 (31.12.2026) steht der Dom nach Fotos (rohe Lagenmauer, Glockenturm mit Glocken, Freitreppe), an der Landstrasse blühen Blumen und kein Ast ragt mehr in die Fahrbahn. Ab Version 24 (31.12.2026) sind auch die Häuser an der Piazzetta San Bartolomeo (Streckenmeter 6830–6874) nach Fotos. Ab Version 25 (1.1.2027) gibt es die zweite echte Strecke «Montepulciano über Caggiole» (SP326, Spital, Nottola, SP17) in derselben vermessenen Grafik. Erste echte Fahrt mit Version 11 am Laptop am 28.12.2026 (30 Min., freie Fahrt); ERG, Steigung, Workouts, Kalibrierung am Trainer noch ungetestet.
- **Hauptversion (Root) = Version 14 seit 29.12.2026:** Inhalt der Beta Version 13, auf Wunsch des Nutzers übernommen, obwohl ERG, Steigung, Workouts, Kalibrierung und Weltreise am Trainer noch nicht getestet sind.
- **`/v6`** = Sicherung der alten Hauptversion 6 (verbinden, Messwerte, ERG). Rückfall-Lösung, **nicht ändern**.
- **Ablauf für neue Funktionen:** nur in `beta/` ändern und Version erhöhen → testen → wenn der Nutzer es freigibt `node tools/release.js` (kopiert `beta/` in den Root und ersetzt Name, Beta-Schild, Link und Offline-Speicher) → Tests mit `haupt` → Commit und Push. Dateien im Root **nie von Hand** ändern, sie werden überschrieben.
- Hauptversion und Beta teilen sich `localStorage` und IndexedDB (gleiche Adresse): Fahrten, FTP und Erfolge gelten in beiden. Datenformate darum immer rückwärts-verträglich ändern. Die Offline-Speicher sind getrennt (`velotrainer-main-…` / `velotrainer-beta-…`).

## Technik
- Reines HTML + JavaScript, **kein Framework, kein Build-Schritt**. Dateien: siehe «Beta – Aufbau», im Root liegt dieselbe Struktur.
- Verbindung per **Web Bluetooth** in Chrome (Windows). Benötigt Secure Context → muss über `http://localhost` laufen, nicht als `file://`.
- UI-Sprache: Deutsch.

## Bluetooth / FTMS
- Dienst Fitness Machine (FTMS): `0x1826`
- Characteristic Indoor Bike Data: `0x2AD2` (notify)
- Fitness Machine Feature `0x2ACC` (read, 2× uint32: Messwerte / Zielvorgaben; Bit 3 Zielleistung, Bit 13 Simulation, Bit 15 Spin Down)
- Supported Power Range `0x2AD8` (read: s16 min, s16 max, u16 Schritt, W) · Supported Resistance Level Range `0x2AD6` (read: s16, s16, u16, Auflösung 0.1)
- Fitness Machine Status `0x2ADA` (notify) – Meldungen im Klartext ins Log
- Control Point `0x2AD9` (write + indicate)
- `requestDevice`: Filter auf Dienst `0x1826`, `optionalServices: [0x1818]` (Cycling Power)

## Tacx Flux 2 – gemessen (Test 13.12.2026, Version 5)
- Feature `82 40 00 00 0c a0 00 00`: Messwerte Kadenz, Widerstandsstufe, Leistung; Zielvorgaben Widerstand, Leistung (ERG), Simulation, Spin Down (kein Radumfang).
- Power Range 0–800 W, Schritt 1 W · Resistance Range 0–100, Schritt 0.1.
- Indoor Bike Data immer Flags `0x0044` (Tempo, Kadenz, Leistung) in einem Paket, 3–4 Pakete/s, etwa die Hälfte byte-gleiche Wiederholungen.
- Alle CP-Befehle (0x00, 0x07, 0x05, 0x08) mit Erfolg beantwortet, Antwort nach ca. 150–300 ms. Nach Set Target Power kommt Status `0x08` (Zielleistung geändert).
- Status `0x04`/`0x02` (gestartet/gestoppt) schickt der Trainer **nicht**.
- ERG regelt in ca. 3 s auf das Ziel ein; bei Kadenzwechsel kurzes Überschwingen. Nach Stop meldet er noch ca. 3 s die letzte Leistung, dann Grundwiderstand.

## ERG-Ablauf (Control Point)
- Beim Verbinden: Feature + Ranges lesen und loggen → Indoor Bike Data + Status abonnieren → **zuerst Indications am Control Point**, dann `Request Control` (0x00).
- „ERG starten“: `Start/Resume` (0x07), dann `Set Target Power` (0x05 + sint16 W).
- Antwort jeweils `0x80, Op Code, Ergebnis` (01 Erfolg, 02 nicht unterstützt, 03 ungültiger Parameter, 04 fehlgeschlagen, 05 Steuerung nicht erlaubt). Jede Antwort wird im Log als Klartext angezeigt.
- Befehle laufen über eine Warteschlange (immer nur einer offen, Timeout 3 s). Zielwatt-Klicks werden 300 ms gesammelt und dann einmal gesendet.
- Zielbereich: Power Range des Trainers, zusätzlich max. **400 W** (`ERG_MAX_WATT`), min. 0 W. Startwert 100 W.
- „Widerstand aus“: Ziel auf Minimum, dann `Stop/Pause` (0x08, Param 0x01 = Stop). Wird auch beim Trennen ausgeführt.
- Status 0xFF (Control Permission Lost) beendet ERG in der App.

## Demo-Modus
- Knopf „Demo“: simulierter Trainer ohne Bluetooth (geht auch auf Geräten ohne Web Bluetooth).
- Erzeugt echte FTMS-Bytes (Feature, Ranges, Indoor Bike Data, CP-Antworten, Status) und schickt sie durch dieselben Parser.
- Im ERG-Modus nähern sich die gemessenen Watt dem Ziel an; ohne ERG pendeln sie um 120 W.

## Debug-Log
- Zwei Puffer, zeitlich gemischt angezeigt: Ereignisse (Verbindung, Control Point, Status, Fehler) bis 1000 Zeilen, Messdaten-Pakete nur die letzten 200.
- Ein Paket, das byte-gleich mit dem vorherigen ist, erzeugt keine neue Zeile, sondern erhöht `(×N)` an der letzten.
- Kopf von Kopieren/Teilen enthält Anzahl Pakete und Duplikate.

## Indoor Bike Data – Parser-Regeln
- Erste 2 Byte: Flags (uint16, little endian). Danach Felder in Reihenfolge der Flag-Bits, alle little endian.
- **Bit 0 "More Data" ist invertiert:** 0 = Instantaneous Speed vorhanden (uint16, 0.01 km/h).
- Bit 1 Avg Speed u16 · Bit 2 Kadenz u16 (0.5 rpm) · Bit 3 Avg Kadenz u16 · Bit 4 Distanz u24 (m) ·
  Bit 5 Widerstand s16 · Bit 6 Leistung **s16** (W) · Bit 7 Avg Leistung s16 · Bit 8 Energie (u16 + u16 + u8) ·
  Bit 9 Herzfrequenz u8 · Bit 10 MET u8 (0.1) · Bit 11 Elapsed Time u16 (s) · Bit 12 Remaining Time u16 (s).
- Alle optionalen Felder korrekt überspringen.
- Der Trainer verteilt Daten auf mehrere Pakete → **jedes Paket einzeln auswerten**, nur enthaltene Felder aktualisieren.
- Rohdaten werden als Hex im Debug-Bereich geloggt.

## Versionsnummer (Cache-Busting) – bei JEDER Änderung beachten
Handys laden nach einem Update sonst oft die alte `app.js`/`style.css` aus dem Cache. Deshalb:
- In `beta/index.html` werden alle Dateien mit Versionsnummer eingebunden, z. B. `style.css?v=N` und `app.js?v=N`.
- In `beta/app.js` steht dieselbe Nummer als `const APP_VERSION = N;`, in `beta/sw.js` im `CACHE`-Namen und in `FILES`.
- **Bei jeder Änderung in `beta/` die Nummer an allen Stellen um 1 erhöhen** (immer alle gleich, auch wenn nur eine Datei geändert wurde). Der Root bekommt sie über `tools/release.js`.
- Die Version wird unten auf der Seite angezeigt und steht im Debug-Log. Passt `?v=` in `index.html` nicht zu `APP_VERSION`, erscheint dort eine Warnung (alte `app.js` im Cache).
- Aktuelle Version: **14** (Hauptversion im Root), **25** (Beta), **6** (`/v6`).

## Repository / Hosting
- GitHub: https://github.com/pasqualitosg/velotrainer (öffentlich, Branch `main`)
- GitHub Pages (aus `main`, Root): https://pasqualitosg.github.io/velotrainer/ – jeder Push auf `main` wird automatisch veröffentlicht.
- Commits laufen über die GitHub-Noreply-Adresse (lokal im Repo konfiguriert), nicht über die private E-Mail.

## Lokal starten
```
npx --yes http-server -p 8000 -c-1
```
Dann in Chrome `http://localhost:8000` öffnen. (Python ist auf diesem Rechner nicht installiert, Node schon.)

## Test des Parsers
`parseIndoorBikeData` ist (wie auch die übrigen Parser und Befehle) in `ftms.js` per `module.exports` auch unter Node nutzbar:
```
node -e "const {parseIndoorBikeData}=require('./beta/ftms.js'); const b=new Uint8Array([0x44,0,0xe8,0x03,0xb4,0,0xc8,0]); console.log(parseIndoorBikeData(new DataView(b.buffer)))"
```


## Beta (`/beta`) – Aufbau
Online: https://pasqualitosg.github.io/velotrainer/beta/
- `ftms.js` – FTMS-Protokoll: Parser, Befehle (Set Target Power 0x05, Simulation 0x11, Spin Down 0x13), Gewichtskorrektur, Physik. Reine Funktionen.
- `workouts.js` – Zonen (Coggan Z1–Z7), Workout-Format, Bibliothek, .zwo-Import (eigener kleiner XML-Leser), Rampentest, Treffgenauigkeit/Sterne, TSS.
- `game.js` – «Passjagd»: Höhenmeter (= Arbeit / (Masse · g)), Stufen = Schweizer Pässe nach Höhe, Wochenserie (ISO-Wochen, Wochenziel in Minuten), Abzeichen.
- `climbs.js` – Pass-Fahrten: 13 Schweizer Pässe (Eckdaten aus cols-cyclisme.com u. a.), angenähertes Profil aus Abschnitten (100-m-Raster, exakt auf die Höhenmeter skaliert), FIETS-Schwierigkeit 1–5, GPX-Import (echte Höhen, geglättet) inkl. vereinfachter Strecke für die Karte.
- `landscape.js` – Fahrtansicht: Pseudo-3D-Strasse (Canvas 2D), folgt dem Höhenprofil (Höhen ×3.2 überhöht), Kehren in steilen Abschnitten, Bäume/Fels/Kühe/Chalets nach Höhe, Ortstafeln, km-Pfosten, Passschild, Ziel. Klausen hat eigene Szenerie (Urnerboden-Weiden, Claridenwand, Chlus).
- `streetview.js` – «Film» aus Google Street View (Static API) entlang der Strecke: Bild je 15/25/40 m, Blickrichtung entlang der Strasse, Überblenden + langsamer Zoom als Fahrgefühl. Nur mit eigenem Schlüssel des Nutzers (`settings.svKey`, nur im localStorage, nie im Repo). Google-Regeln: nicht vorab laden, nicht speichern → immer nur das nächste Bild, kurz bevor man es erreicht; `return_error_code=true`, bei 6 Fehlern in Folge zurück zur gezeichneten Ansicht; Bildlimit pro Fahrt (`svMax`).
- `rides.js` – Fahrten (ab Version 12): Spur im Sekundentakt (spaltenweise `t,p,c,s,d,a`), Auswertung (Ø/NP/IF/TSS, Bestwerte 5 s–20 Min., Zonenzeiten, Aufstieg), FIT-Export (file_id, event, record, lap, session, activity; mit Garmin-FIT-SDK geprüft), IndexedDB-Speicher `velotrainer`/`rides` (max. 300 Fahrten, Zwischenstand als `draft`).
- `app.js` – UI, Bluetooth, Modi, Workout-Player, Pass-Fahrten, Fahrt-Aufzeichnung, Demo, Speicher. Alle Dateien oben werden vorher als normale `<script>` geladen (globale Funktionen) → **keine doppelten Namen** auf oberster Ebene.
- `worlds.js` – «Weltreise» (ab Version 13), Trainings-Teil: `WORLD_RIDES` (12 Fahrten, davon zwei echte Strecken; 30 Min. Toskana/Japan/Montepulciano/Island, 45 Min. Norwegen/Marokko/Peru, 60 Min. Kanada/Tansania/Nepal, je leicht/mittel/schwer) mit Abschnitten (`wSeg(Min., Anteil FTP, sichtbare Steigung, Name, Kadenz)`), Stationen, Sätzen der Begleitung und Sammelstücken; `buildWorldRoute` rechnet daraus die Strecke pro Sekunde. Reine Funktionen.
- `worldroutes.js` – Daten der echten Strecken (ab Version 16): Länge, Höhe alle 20 m, Fahrtrichtung alle 20 m, Höhen 70/220 m neben der Strasse, Lage der Altstadt. Ab Version 17 aus denselben Quellen wie `geo/` (Strassenmitte am Luftbild, Höhen TINITALY + Höhenpunkte der Karte 1:2000); nicht von Hand ändern.
- `geoview.js` – 3D-Ansicht in wahren Koordinaten (ab Version 17), gleiche Schnittstelle wie `createWorldView`. Wird benutzt, wenn die Fahrt `geo` hat; fehlen die Daten (offline) oder scheitert der Aufbau, zeigt `openWorld` die Fahrt in der alten Ansicht. Enthält `loadGeoData`, `createGeoGround` (Gelände + Strasse, reine Rechnung, auch unter Node), Boden, Strasse (`GEO_ROAD`), Dächer, Wahrzeichen von Hand (Porta al Prato, Dom, Palazzo Comunale, Sant’Agostino, Uhrturm, Piazza), Kameras und Ablauf. Achsen: x = Osten, y = m ü. M., z = −Norden, 1 Einheit = 1 m. Auf dem Handy bei «auto» Stufe `sparsam`.
  - `georoutes.js` (ab Version 25) – **was an jeder vermessenen Strecke eigen ist**: Breite, Belag (`kind` 0–8), Mauern, Trottoirs, Pfosten, Lampen, Tafeln, Autos, Nebenstrassen (`side`), Tankstelle. `GEO_END` = gemeinsames Schlussstück ab Meter 4793. Neue Strecken hier eintragen, `geoview.js` bleibt allgemein.
    - **Meterzählung:** In der 3D-Ansicht gelten auf dem gemeinsamen Stück für alle Strecken dieselben Meter (darum passen `geotown.js`, `geomarks.js`, `geopeople.js` ohne Änderung). Eine längere Strecke beginnt bei einem negativen Meter: `start` in `data.json`, im Code `G.S0` (Caggiole: −272). Meter der Fahrt = Meter der Ansicht − S0.
    - **`base`:** Eine Strecke kann auf den Daten einer anderen aufbauen. `geo/caggiole/` enthält nur eigene Strasse, Häuser, Pflanzen, Wälder und 101 Luftbildkacheln; Gelände, Fernsicht, Altstadt und deren Kacheln kommen aus `geo/montepulciano/` (`geoMerge`). Die Häuser der Grunddaten stehen zuerst, ihre Nummern gelten in `geotown.js`; `off` = Häuser der Grunddaten, die weggelassen werden.
  - `geolight.js` (ab Version 19) – `createGeoStage`: Himmelsfoto, Sonne (Azimut 104°, Höhe 48°, wie im Foto), zwei Schattenkarten (nah jedes Bild, weit nur alle rund 35 m), Umgebungslicht als Kugelfunktionen (`GEO_SH`), Fotostoffe als Texturstapel (`GEO_LAYERS`), Grundmaterial `mat()` (eigenes Licht `GEO_LIGHTS`, setzt `gN`, `gAO`, `gGloss`, `gTrans`), Nachbearbeitung (Umgebungsverdeckung, Lichthof, Filmkurve `geoTone`). `sparsam` ohne Schatten und Nachbearbeitung, aber mit derselben Filmkurve. Bei zu wenig Bildern pro Sekunde sinkt zuerst die Auflösung, dann schaltet `ease()` Verdeckung und Kantenglättung zurück.
    - **Zeitliche Glättung (ab Version 20, `Q.taa`, nicht bei `sparsam` und nicht mit `still`):** Die Leinwand hat immer die volle Auflösung, gerechnet wird nur ein Teil davon (`setScale` 0.5–1, Ziel rund 55 Bilder/s) mit leicht versetzter Kamera; `pTa` setzt daraus das scharfe Bild zusammen. Alles, was sich bewegt, braucht darum eine Kennung: `stage.track()` liefert eine Nummer mit eigener Bewegungsmatrix (`uMv`, im Alpha-Kanal), sonst verwischt es. 1 = steht still, 100 = Schatten von etwas Bewegtem. Bei Kamerasprüngen `stage.cut()` aufrufen. Durchsichtige Schilder in `stage.over` (werden nachher scharf darübergezeichnet).
    - Drei Schattenkarten: nah und weit stehen still und werden nur nach einigen Metern neu gerechnet, eine dritte, enge gilt jedes Bild für `stage.movers` (Fahrer, fahrende Autos).
  - Uniform-Namen müssen sich von denen in `worldview.js` unterscheiden: dort wird `THREE.ShaderChunk` für den Dunst geändert, das gilt für alle Materialien (darum `uGeoSun` statt `uSunC`).
  - `geoplants.js` – Bäume (nah Netz aus `baum.bin`, ab rund 60 m Bild mit eigenen Normalen), Reben, Gras in 16-m-Feldern rund um die Kamera (Farbe aus dem Luftbild), Topfpflanzen. Laub mit Alpha-to-Coverage.
  - `geohouse.js` – baut alle Häuser aus `data.json`: Wände (Shader `GEO_WALL_F`: Stil 0–16 = Stoffe, ab 20 = Bauteile), Dächer, Sparren und Rinnen. Häuser bis 32 m neben der Strasse haben echte Öffnungen, weiter weg flache Fenster (Stil 25/26). Knicke bis 25 cm im Umriss werden am Corso geglättet.
  - `geotown.js` (ab Version 21) – **Aussehen der Häuser am Corso**, Abschnitt für Abschnitt nach Streckenmeter und Seite (L/R beim Hinauffahren): Stoff, Farbe, Stockwerke, Fensterart, Läden, Erdgeschoss Achse für Achse (Buchstaben siehe Kopf der Datei); `b` = Häuser an der Piazza nach Nummer in `data.json`, `h` = Traufhöhen, `skip` = kein Haus. Grundlage: frei lizenzierte Fotos (Wikimedia Commons, vor allem Walter Giannetti, CC BY-SA 4.0; nur angeschaut) und Beschreibungen der Palazzi. Mit «frei» markierte Abschnitte sind geschätzt. Neue Fotos auswerten = nur diese Datei ändern.
  - `geofacade.js` (ab Version 21) – baut eine Wand nach so einer Beschreibung (`facade`), vervollständigt sie (`full`) und erfindet für alle übrigen Häuser ein typisches Muster (`typical`, Vorstadt mit Balkonen und Garagen).
  - `geomarks.js` (ab Version 21) – Wahrzeichen aus Einzelteilen: Porta al Prato, Bogen über dem Corso (`GEO_ARCH_S` = 6684.6, knapp unter der Piazza delle Erbe, durch Fotos belegt), Sant’Agostino, Palazzo Comunale, Dom (`duomo`, ab Version 23; Masse aus Fotos abgeleitet, Haus 953 in `data.json` ist nur noch der niedrige Teil dahinter); dazu Ladenschilder (erfundene, allgemeine Namen), Laternen, Tische und Schirme.
  - `geopeople.js` (ab Version 22) – Leute: vier Körper (MakeHuman, CC0; `geo/natur/leute.bin`, erzeugt mit `tools/geo/natur/leute.py`), je acht Bilder Gehen und vier Haltungen (stehen, reden, Handy, sitzen) als Textur, Kleidung im Shader. Stehende und Sitzende als Instanzen (Kennung 1 = still), Spaziergänger einzeln mit `stage.track()` (links am Rand, damit niemand in der Spur der Fahrer geht). Anzahl `walk` je Grafikstufe, bei `sparsam` keine Leute.
  - `GEO_SINK` in `geoview.js` – offene Hallen am Corso (Logge del Grano): Boden dahinter auf Strassenhöhe.
  - `GEO_SQUARE` in `geoview.js` – Piazza Grande: Ebene durch bekannte Höhenpunkte (`at`), dazu die Reste der Punkte und der Strasse weich dazugerechnet (das 10-m-Höhenmodell ist dort von den Häusern verfälscht). `p` = Umriss, `rot` = Feld aus rotem Backstein nach Luftbild, rundherum Platten wie im Corso.
  - Kamera in der Stadt (ab Version 23): `sight()` prüft, ob eine Hausmauer zwischen Kamera und Fahrer steht, und holt die Kamera dann näher heran.
  - `georider.js` – Fahrer (Körper, Beine per Inverse-Kinematik auf den Pedalen, Kleidung im Shader), Rennvelo, Autos (`geoCar`). Drehrichtung: vorwärts ist −z, das Pedal steht bei `BB.z + sin(a)·Kurbel`, `BB.y + cos(a)·Kurbel` (oben → vorne → unten). Nur Fahrer mit `near: 1` (du und die Begleitung) haben einzeln verfolgte Beine und Kurbeln.
  - `geo/natur/` – Fotostoffe, Himmel, Bäume, Fahrer (rund 10 MB), Herkunft und Lizenzen in `QUELLEN.md` (nicht löschen, EZ-Tree verlangt die Nennung). Erzeugt mit `tools/geo/natur/`.
- `geo/montepulciano/` – Daten dazu (rund 13 MB): `data.json` (Strasse je 2 m, 957 Häuser mit Umriss/Dach/Stil, Kachelliste), `veg.bin` (Bäume, Rebzeilen im Umkreis von 125 m), `woods.bin` (Wälder bis 1.2 km), `dem.png`/`far.png` (Höhen 10 m / 250 m, als 16 Bit in Rot und Grün), `n_i_j.jpg` (Luftbild 0.25 m, Kacheln 128 m, werden beim Fahren nachgeladen), `m_i_j.jpg` (1.4 m), `weit10.jpg`/`weit30.jpg` (Fernsicht, 10 und 30 m pro Bildpunkt; östlich der Regionsgrenze gespiegelt, weil dort Daten fehlen). Bei Änderungen `GEO_DATA_VERSION` in `geoview.js` erhöhen. Erzeugt mit `tools/geo/*.py` (Rohbilder nicht im Repo).
  - Quellen (Nennung auf der Startseite der Fahrt ist Pflicht): Regione Toscana Ortofoto 2023 (CC BY 4.0) und Karte CTR 1:2000, TINITALY 1.1/INGV (CC BY 4.0), OpenStreetMap (ODbL). Google Street View wurde nur angeschaut (Farben, Aussehen), nichts daraus kopiert. Ab Version 19 dazu: Poly Haven und ambientCG (CC0), EZ-Tree (MIT), MakeHuman (CC0).
  - Genau: Lage der Häuser, Strassenverlauf und -breite, Höhen, Bäume, Reben. Geschätzt: Fassaden ausserhalb der belegten Abschnitte in `geotown.js`, Haushöhen (vorne in der Vorstadt aus dem Schatten, Altstadt nach Typ), Baumhöhen. Höfe an der SP135 von Hand nach Luftbild.
- `worldscenes.js` – Aussehen der zwölf Welten als Daten: Himmel nach Zeit, Bergkulisse, Landschaftstypen (Profil links/rechts, Reihen, Streuung), Wahrzeichen, Auftritte (Tiere, Züge, Geysire, Wasserfälle, Wal), Brücken, Tunnel.
- `worldkit.js` – rund 180 selbst gebaute Low-Poly-Objekte (Bäume, Häuser, Tiere, Velofahrer, Sammelstücke). Keine fremden Modelle. Leuchten: > 1.5 = immer, 0 bis 1.5 = nur nachts, negativ = nur nachts und beliebig stark (Fenster).
- **Montepulciano (`welt-montepulciano`, ab Version 15):** echte Vorbilder: Porta al Prato, Corso mit Marzocco-Säule und Torre di Pulcinella, San Biagio, Val d’Orcia mit Monte Amiata, Piazza Grande (605 m) mit Palazzo Comunale und Dom. Dazu neu in der Engine: `wTown()` = lückenlose Häuserzeile (`flip` dreht die rechte Seite zur Strasse), `SC.borgo` = Stadt auf dem Hügel, die näher kommt, `hill: 1` bei Wahrzeichen = auf die nächste Kuppe setzen, Darsteller `botti` (Fassrennen Bravìo delle Botti) und `bells`, Wetter `confetti`. `stamp` = Text im Stempel statt des Landes. Die Etappen in Italien zählen für die Länder-Abzeichen als ein Land (`worldCountries` in game.js).
- **Gracciano – Montepulciano (`welt-gracciano`, ab Version 16), echte Strecke:** 7219 m, 332 Hm, 302 → 602 m, max. rund 13 %. Verlauf: Via Marche, Via di Graccianello, Via di Torrita (SP135), Viale Calamandrei, Porta al Prato (km 6.38), Corso, Piazza Grande.
  - Beschreibung in `worlds.js` nach Kilometern (`sections`, `stops`, `talk`, `photoKm`, `tourKm`, `real` = Schlüssel in `worldroutes.js`). `worldPlan(ride, ftp, speedFn)` rechnet daraus Abschnitte und Minuten für die eigene FTP; `worldSceneFor(scene, route)` macht dasselbe mit der Landschaft (`km: 1` in `worldscenes.js`). In `WORLD_RIDES` liegt die Fahrt fertig gerechnet für 200 W / 90 kg (für Liste und Tests).
  - **Hier bestimmt die Leistung den Ort, nicht die Uhr** (`realStep` in app.js, Zustand in `wo.real`): Leistung → Tempo (Physik) → Meter → `wo.t`. Trainer je nach `settings.worldTrainer`: `real` (echte Steigung per 0x11), `soft` (halbe Steigung bergauf) oder `erg` (Zielwatt); die allgemeine «Schwierigkeit» aus den Optionen gilt hier nicht. In der Pause flach. Im Steigungsmodus sind die Watt nur ein Richtwert: Sterne und Trauben ab 85 %, golden ab 100 %.
  - Bestzeit in `profile.world[id].time`, nur wenn nichts übersprungen wurde.
  - Kurven: `worldview.js` nimmt die echte Fahrtrichtung, rechnet die langsame Drehung heraus (`baseAt`) und dreht dafür Sonne, Berge und ferne Stadt in die richtige Himmelsrichtung. Hänge links/rechts aus `cross`. `flat: 1` bei einer Landschaft = ohne echte Hänge (Altstadt).
  - Neue Marken-Angaben: `clear` = Platz ohne Reihenhäuser (Welt-Meter), `ds` = Versatz in Welt-Metern, `yaw: 'front'` = Front zum Fahrer.
- **Montepulciano über Caggiole (`welt-caggiole`, ab Version 25), zweite echte Strecke:** 7491 m, 312 Hm, 302 → 602 m. Gracciano (Via Lazio, SP326), Kreuzung beim Spital (km 1.2–1.4), SP17 durch Nottola, Kehre in den Reben (km 3.0), an Caggiole vorbei (km 3.3–3.9), Steilstück (km 4.1–5.0, max. rund 9 %), ab km 5.07 gleich wie die erste Strecke (+272 m).
  - Häuser aus dem Kataster (Agenzia delle Entrate, CC BY 4.0), an den Dächern im Luftbild ausgerichtet. Höhen nur aus TINITALY (keine Messpunkte). Geschätzt: Fassaden, Haushöhen, Gartenmauern in Gracciano, Aussehen von Spital und Tankstelle, Standort der Ortstafeln.
  - Luftbild zwischen km 0.35 und 4.8 vorerst nur 1.2 m fein, weil die Server der Regione Toscana seit dem 31.12.2026 ausgefallen sind. Nachrüsten: siehe `tools/geo/README.md`.
- **Steigungsanzeige** (`#wvGradeBox`, ab Version 16): in jeder Welt links unter der Kadenz, Farbe wie bei den Pässen. Ausser auf echten Strecken ist es nur die Steigung im Bild, der Trainer bleibt im ERG-Modus.
- `worldview.js` – 3D-Ansicht mit Three.js: Gelände in 96-m-Stücken, Shader (Himmel, Boden, Strasse, Wasser), Wetter, Figuren, Kameras, automatische Auflösung. Pro geöffneter Welt eine neue `<canvas>`.
- `worldsound.js` – Musik und Geräusche, live erzeugt (Web Audio, keine Dateien).
- `worlds/` – Vorschaubilder und Symbole (aus der 3D-Ansicht gerechnet).
- `vendor/three.min.js` – Three.js 0.188.0 (MIT), nur die gebrauchten Teile (`vendor/three-entry.js`), wird erst beim Öffnen einer Welt geladen, mit `?r=…` in `app.js` und `sw.js` (bei einer neuen Datei ändern). Neu bauen: `npm i three@0.188.0 esbuild`, dann `npx esbuild three-entry.js --bundle --minify --format=esm --outfile=three.min.js`.
- `style.css` – Design (Farben: Alpennacht #0f1c26, Fels #172936, Firn #eef3f5, Pass-Signalgelb #f2c200, Gletscher #3fc1c9, Alpenglühen #ff7a59; Schrift Barlow / Barlow Semi Condensed von Google Fonts).
- Versionsnummer: `?v=N` an **allen Skripten und style.css** in `beta/index.html` + `APP_VERSION` in `beta/app.js` + **`CACHE`-Name und `FILES` in `beta/sw.js`** gleich halten und bei jeder Änderung erhöhen.
- **Laptop/PWA (ab Version 10):** Ab 1000 px Breite: oben in der Mitte das **Cockpit** (ab Version 12: Höhenmeter | Kadenz | Watt | Tempo | Distanz in einer Reihe, Fahrzeit als Uhr über den Watt; Watt-Kachel mit Rahmen in Zonenfarbe, Zonenbalken bis 160 % FTP, Marke für 3-s-Mittel und Zielwatt), darunter links Stufe, «Verlauf» (letzte 10 Min. Watt in Zonenfarben + Kadenz) und Tastenhilfe, rechts Reiter und Inhalt. Auf dem Handy bleibt alles wie bisher (`.cockpit .live/.ride` nur auf dem Laptop `display: contents`). Tasten: ↑/↓ Watt bzw. Steigung (Shift = grosse Schritte, im Workout Intensität ±5 %), Leertaste = Start/Pause/Widerstand aus (immer, auch wenn ein Knopf den Fokus hat), F = Vollbild, 1–6 = Reiter (2 = Weltreise), Esc = Startseite/Zusammenfassung schliessen. `manifest.webmanifest` + `icons/` + `sw.js` → in Chrome/Edge als App installierbar («App installieren»-Knopf erscheint bei `beforeinstallprompt`). Service Worker: eigene Dateien zuerst aus dem Netz, offline aus dem Speicher; fremde Adressen (Street View, Karten-, Höhendienste) nie gespeichert.
- Web Bluetooth gibt es in Chrome/Edge auf Windows, Mac, ChromeOS und Android, nicht in Safari/Firefox.

### Modi (Variable `mode`)
`null` | `'erg'` | `'sim'` | `'workout'` | `'climb'` | `'calib'`. Nur einer aktiv. «Widerstand aus» = ERG: Ziel auf Minimum / Steigung: flach, danach Stop (0x08 0x01).
- Befehle laufen über die CP-Warteschlange; `latestSender` schickt bei schnellen Änderungen immer nur den neuesten Wert.
- **Steigung:** gesendet wird `effectiveGrade` = Steigung × Schwierigkeit (nur bergauf) × (Gewicht / Trainer-Gewicht); Crr wird ebenfalls mit dem Gewichtsfaktor skaliert. Grund: Über FTMS kann man dem Trainer kein Gewicht schicken; er rechnet mit dem Standardgewicht aus der Tacx-App (ohne Änderung 75 kg Fahrer + 10 kg Velo = 85 kg). Eingabe 0 bis 16 %, gesendet höchstens 20 %.
- **Kalibrierung:** Spin Down 0x13 0x01 (Feature meldet Spin Down). Antwort enthält Ziel-Tempobereich; Status 0x14: 01 angefordert, 04 aufhören zu treten, 02 Erfolg, 03 Fehler. Am echten Flux 2 ungetestet – lehnt er ab, Hinweis auf Tacx-App.
- **Workout:** ERG mit Zielwatt aus dem Workout (Obergrenze 700 W statt 400 W), Freifahrt-Abschnitte = Simulation flach. Auto-Pause nach 4 s ohne Kadenz. Pause = 40 % FTP. Intensität 50–150 %. Bei Verbindungsabbruch wird pausiert, nach Wiederverbinden weitergesteuert.
- **Pass-Startseite:** Antippen eines Passes öffnet eine Startseite mit animierter Vorschau, Profil, persönlichen Medaillenzeiten (Gold/Silber/Bronze = gleichmässig mit 85/75/65 % der FTP, Physik mit eigenem Gewicht), Bestzeit, Datenquelle, Knöpfen «Losfahren», «Echte Strecke laden», «GPX laden».
- **Echte Strecke laden** (`loadRealRoute` in climbs.js, läuft im Browser des Handys): Nominatim-Suche für Start und Passhöhe (Treffer nur innerhalb 12 km der hinterlegten Koordinaten, sonst die hinterlegten), Velo-Route von routing.openstreetmap.de (FOSSGIS-OSRM, Gotthard mit Zwischenziel «Tremola»), Höhen alle 50 m von api.open-meteo.com (Copernicus-DEM, max. 100 Punkte pro Anfrage). Ergebnis wie GPX in `vt.climbreal` (`source: 'osm'`), Strecke alle ca. 15 m für Street View. Abweichung > 25 % zu den Passdaten → Warnung. Live noch ungetestet (aus der Entwicklungsumgebung nicht erreichbar), im Test nachgebildet.
- **Pass-Fahrt (`'climb'`):** virtuelles Tempo aus gemessener Leistung + Physik (Gewicht, Crr, Cw; Tremola-Pflaster Crr 0.008), Distanz läuft mit, Steigung wird über ±15 m geglättet und per Simulation (0x11) gesendet (inkl. Gewichtskorrektur/Schwierigkeit). Ohne Treten rollt man bergauf schnell aus. Ziel erreicht → Bestzeit, beste Medaille und Zwischenzeiten (alle 500 m) in `profile.climbs`, Stempel im Stempelheft, Pass-Abzeichen. Während der Fahrt: Abstand zur Bestzeit («Geist», auch als Linie im Profil) bzw. zum Medaillenkurs, km-Zeiten. «Widerstand aus» pausiert nur den Widerstand.
- **Weltreise (`'workout'` + `openWorld`):** Der Trainer fährt ein normales ERG-Workout; die Welt ist nur die Ansicht dazu. Die Strecke ist an die **Trainingszeit** gebunden (Minute t = immer gleicher Ort), darum stehen Hügel, Tore und Auftritte genau am richtigen Intervall. Die Steigung ist nur sichtbar, sie geht **nicht** an den Trainer. Tempo aus Leistung + Physik; wer mehr oder weniger tritt als geplant, fährt der Begleitperson etwas davon oder hinterher (sie fährt genau nach Plan). `WORLD_SCALE` = 1.6 (Welt läuft optisch schneller vorbei).
  - Sammelstück ca. alle 36 s: zählt, wenn die Leistung im Ziel liegt (±12 %, mind. ±12 W), golden, wenn auch die Kadenz stimmt (±6). Nie in den ersten 12 s nach einem Zielwechsel.
  - Startseite «Wie fühlst du dich heute?» = Intensität (Müde/Normal/Stark). «Rundflug» zeigt die Welt ohne Trainer und ohne Workout.
  - Am schönsten Punkt entsteht automatisch eine Postkarte (`vt.postcards`), am Ende gibt es einen Stempel im Reisepass (`profile.world`) und Abzeichen.
  - Tasten in der Welt: ↑/↓ Intensität, Leertaste Pause, K Kamera, T Ton, F Vollbild, Esc Bedienung einblenden (im Rundflug: beenden).
  - Einstellungen `worldQuality` (auto/maximal/hoch/mittel/sparsam), `worldSound`, `worldCam`.
- **Rampentest:** 5 Min. 100 W, dann +20 W/Min. ab 120 W. Ende per Knopf oder automatisch, wenn die Kadenz 6 s unter 35 U/min liegt. FTP = 75 % der besten 60-s-Leistung, Übernahme per Knopf.

### Fahrt und Spiel
- Eine Fahrt startet automatisch beim ersten Treten (Kadenz > 0 oder > 5 W) und endet mit «Beenden», Trennen oder Ende des Workouts. Unter 60 s wird nicht gezählt.
- **Fahrzeit und Kilometer (ab Version 11):** zwei grosse Felder unter den Live-Werten (`#rideBar`), auch vor der Fahrt sichtbar (0:00 / 0.0; auf dem Handy dann nur im Reiter «Fahren»). Die Fahrzeit zählt nur, solange man tritt; im Stillstand steht «Fahrzeit (Pause)». An einem Pass kommen die Kilometer aus der gefahrenen Strecke am Pass (`cl.dist`), sonst aus dem Tempo des Trainers. «Passzeit» unter dem Profil = nur die Zeit am Pass, ohne Einfahren.
- Aufzeichnung im Sekundentakt (setInterval 1 s mit gemessener Zeit), nicht pro Paket (Pakete kommen doppelt).
- Sterne: Anteil der Zeit im Zielbereich (±10 %, mind. ±10 W; die ersten 5 s nach Zielwechsel zählen nicht): ≥ 90 % ★★★, ≥ 75 % ★★, ≥ 50 % ★, nur wenn das Workout fertig gefahren wurde. Bonus-Höhenmeter +5/10/20 %.
- **Aufzeichnung (ab Version 12):** jede Sekunde beim Treten ein Messpunkt (Watt, Kadenz, Tempo – am Pass virtuelles Tempo –, Distanz, Höhe am Pass bzw. virtuelle Höhe im Steigungsmodus). Zwischenstand alle 30 s und beim Verstecken der Seite als `draft`; beim nächsten Start wird eine nicht beendete Fahrt gerettet (gezählt mit Endzeit der Spur). «Letzte Fahrten» (Eintrag hat `id`) und die Zusammenfassung öffnen die **Auswertung** (Kurven mit Mauszeiger-Werten, Bestwerte, Zonen) und den **FIT-Download** für Strava/Garmin. Fahrten vor Version 12 haben nur die Zusammenfassung.
- Speicher: `localStorage` `vt.settings`, `vt.profile` (inkl. `climbs` = Bestzeiten), `vt.workouts` (importierte), `vt.best` (beste Sterne je Workout), `vt.climbreal` (echte Profile aus GPX je Pass), `vt.customclimbs` (eigene GPX-Strecken), `vt.postcards` (Postkarten der Weltreise); dazu IndexedDB `velotrainer` (Fahrten mit Spur). Nur auf dem Gerät.
- Echte Höhendaten: Google Maps liefert Höhen nur über die kostenpflichtige Elevation API mit eigenem Schlüssel → stattdessen GPX-Import (swisstopo map.geo.admin.ch, Komoot, Bikemap). Später möglich: Höhen direkt im Handy-Browser von einer offenen Quelle laden.

## Tests
- Beide Tests prüfen ohne Zusatz die Beta, mit dem Zusatz `haupt` die Hauptversion (`node tests/unit.test.js haupt`, `python3 tests/browser_test.py haupt`). Mit `haupt` erst nach `tools/release.js` prüfen: Solange die Beta voraus ist, passen neue Tests nicht zur alten Hauptversion.
- `node tests/unit.test.js` – Parser, Befehle, Gewichtskorrektur, .zwo-Import, Rampentest, Sterne, Stufen, Wochenserie, Abzeichen, Pässe, GPX, echte Strecke (nachgebildete Dienste), Medaillen, Street-View-URLs, Spur/Auswertung/FIT, Weltreise (Dauer, Belastung, Stationen, Strecke, Sammelstücke, Reisepass), alle Objekte lassen sich bauen, echte Strecke (Länge, Höhen, Steigungen, Zeiten), vermessene Landschaft (Dateien, Höhen, kein Haus auf der Fahrbahn), gleiche Versionsnummern überall (57 Tests).
- `python3 tests/browser_test.py` – headless Chrome (Playwright) in Handy-Grösse, Demo-Modus: ERG, Steigung, Kalibrierung, Import, Workout mit Auto-Pause, Zusammenfassung, Rampentest, Pass-Fahrt Klausen über die Startseite, GPX-Import, echte Strecke und Street View mit nachgebildeten Diensten (page.route), Stempelheft, dazu Laptop-Ansicht 1440×900 (Cockpit in der Mitte, Tastatur, Service Worker, Manifest), Aufzeichnung, Auswertung, FIT-Download, gerettete Fahrt, Weltreise (Liste, Rundflug, Fahrt, Sammelstück, Pause, Stempel; WebGL in Software über `GL_ARGS`, dauert darum ca. 4–5 Min.) echte Strecke mit Steigung am Trainer (92 Prüfungen); Screenshots in `tests/screens/` (nicht eingecheckt). Braucht `pip install playwright` + `playwright install chromium`.
- `window.__vt` in der Beta ist nur für diese Tests da (Zeit vorspulen, Stillstand simulieren).
- FIT prüfen: `pip install garmin-fit-sdk`, dann `Decoder(Stream.from_file(...)).read()` – keine Fehler erwartet.
