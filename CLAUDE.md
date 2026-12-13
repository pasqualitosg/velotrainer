# Velotrainer

Web-App für den Hometrainer **Tacx Flux 2 Smart** (Bluetooth-Name `Tacx Flux-2 17032`; der Name spielt für die Verbindung keine Rolle, gefiltert wird auf den FTMS-Dienst).

## Stand / Phasen
- **Phase 1 (aktuell):** verbinden und Messwerte live anzeigen (Watt, Kadenz, Tempo). **Keine Widerstandssteuerung.**
- Spätere Phasen: Widerstand/ERG über FTMS Control Point (0x2AD9) – noch nicht umsetzen, solange nicht ausdrücklich gewünscht.

## Technik
- Reines HTML + JavaScript, **kein Framework, kein Build-Schritt**. Dateien: `index.html`, `app.js`, `style.css`.
- Verbindung per **Web Bluetooth** in Chrome (Windows). Benötigt Secure Context → muss über `http://localhost` laufen, nicht als `file://`.
- UI-Sprache: Deutsch.

## Bluetooth / FTMS
- Dienst Fitness Machine (FTMS): `0x1826`
- Characteristic Indoor Bike Data: `0x2AD2` (notify)
- `requestDevice`: Filter auf Dienst `0x1826`, `optionalServices: [0x1818]` (Cycling Power)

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
- Aktuelle Version: **4**.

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
`parseIndoorBikeData` ist in `app.js` per `module.exports` auch unter Node nutzbar:
```
node -e "const {parseIndoorBikeData}=require('./app.js'); const b=new Uint8Array([0x44,0,0xe8,0x03,0xb4,0,0xc8,0]); console.log(parseIndoorBikeData(new DataView(b.buffer)))"
```
