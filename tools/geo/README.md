# Landschaft einer echten Strecke erzeugen

Skripte, mit denen `beta/geo/montepulciano` und `beta/worldroutes.js` entstanden sind (30.12.2026). Arbeitsordner war `/tmp/geo2`, die Pfade stehen so in den Skripten. Die Rohbilder (WMS der Regione Toscana, TINITALY) sind nicht im Repo.

Reihenfolge: `save`, `savectr` (Bilder ablegen) → `dem` (Höhen lesen) → `b4`, `b5`, `filt` (Häuser aus der Karte 1:2000) → `road`, `road2` (Strassenmitte am Luftbild) → `man` (Höfe und Wahrzeichen von Hand) → `prof` (Höhenprofil mit Messpunkten aus `spots`) → `roofs`, `heights` → `veg`, `woods` (Bäume, Reben) → `routejs` → `build`.

Pakete: numpy, scipy, opencv, pillow, shapely, pyproj.

## caggiole/ (zweite Strecke über Spital, Nottola und Caggiole; Version 25, 1.1.2027)

Baut auf den Daten von `montepulciano` auf und erzeugt nur, was dazukommt (`beta/geo/caggiole`, Eintrag `caggiole-montepulciano` in `worldroutes.js`). Arbeitsordner `/tmp/geo3`, Hilfsdateien der ersten Strecke in `/tmp/geo2`.

Reihenfolge: `line` (Verlauf von OSRM, `sp17.json`) → `route` (mit dem gemeinsamen Schlussstück verbinden) → `kat` (Katasterkarten zusammensetzen, Ausschnitte in `kat.json`) → `vec` (Häuser als Vielecke) → `reg` (Häuser an den Dächern im Luftbild ausrichten) → `road3` (Strassenmitte am Luftbild) → `prof3` (Höhenprofil) → `houses3` → in `p/`: `roofs`, `heights`, `veg`, `woods`, `build3` → `routejs3`. `apron` rechnet Flächen von Einmündungen.

Quelle der Häuser: WMS der Agenzia delle Entrate (`https://wms.cartografia.agenziaentrate.gov.it/inspire/wms/ows01.php`, Ebenen `CP.CadastralParcel,acque,strade,fabbricati`, CC BY 4.0). Grund: Die Server der Regione Toscana waren seit dem 31.12.2026 nach einem Hackerangriff nicht erreichbar. Darum sind die Luftbilder zwischen km 0.35 und 4.8 nur 1.2 m fein (sonst 0.3 m). Sobald der Dienst wieder läuft: Kacheln aus `grid3.py` (0.3 m) laden, in `ortho.json` eintragen, `veg` mit `FINE=1`, `build3` neu rechnen, `GEO_DATA_VERSION` erhöhen.

## natur/ (Fotostoffe, Bäume, Fahrer; Version 19)

`get` (Bilder von Poly Haven über GitHub-Kopien) → `leaves` (Laubbild) → `specs`, `lab`, `bake` (Bäume mit EZ-Tree wachsen lassen, Netze und Fernbilder) → `man`, `rider`, `bike` (MakeHuman-Körper in Fahrhaltung, Rennvelo) → `assets` (Himmel, Umgebungslicht, Texturstapel, Fernsicht). Arbeitsordner war `/tmp/as`.
