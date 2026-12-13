# Velotrainer

Web-App für den Hometrainer **Tacx Flux 2 Smart** (Bluetooth-Name `Tacx Flux-2 17032`; der Name spielt für die Verbindung keine Rolle, gefiltert wird auf den FTMS-Dienst).

## Stand / Phasen
- **Phase 1 (fertig):** verbinden und Messwerte live anzeigen (Watt, Kadenz, Tempo).
- **Phase 2a (aktuell):** Widerstand per FTMS Control Point, **nur ERG-Modus** (feste Zielwatt).
- Später: Simulation (Steigung, 0x11), Zielwiderstand (0x04), Spin Down (0x13) – erst umsetzen, wenn ausdrücklich gewünscht.

## Technik
- Reines HTML + JavaScript, **kein Framework, kein Build-Schritt**. Dateien: `index.html`, `app.js`, `style.css`.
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
- In `index.html` werden die Dateien mit Versionsnummer eingebunden: `style.css?v=N` und `app.js?v=N`.
- In `app.js` steht dieselbe Nummer als `const APP_VERSION = N;`.
- **Bei jeder Änderung an `index.html`, `app.js` oder `style.css` die Nummer an allen drei Stellen um 1 erhöhen** (immer alle gleich, auch wenn nur eine Datei geändert wurde).
- Die Version wird unten auf der Seite angezeigt und steht im Debug-Log. Passt `?v=` in `index.html` nicht zu `APP_VERSION`, erscheint dort eine Warnung (alte `app.js` im Cache).
- Aktuelle Version: **6**.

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
`parseIndoorBikeData` ist (wie auch die übrigen Parser, `clampTarget` und `buildSetTargetPower`) in `app.js` per `module.exports` auch unter Node nutzbar:
```
node -e "const {parseIndoorBikeData}=require('./app.js'); const b=new Uint8Array([0x44,0,0xe8,0x03,0xb4,0,0xc8,0]); console.log(parseIndoorBikeData(new DataView(b.buffer)))"
```
