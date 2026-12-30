# Landschaft einer echten Strecke erzeugen

Skripte, mit denen `beta/geo/montepulciano` und `beta/worldroutes.js` entstanden sind (30.12.2026). Arbeitsordner war `/tmp/geo2`, die Pfade stehen so in den Skripten. Die Rohbilder (WMS der Regione Toscana, TINITALY) sind nicht im Repo.

Reihenfolge: `save`, `savectr` (Bilder ablegen) → `dem` (Höhen lesen) → `b4`, `b5`, `filt` (Häuser aus der Karte 1:2000) → `road`, `road2` (Strassenmitte am Luftbild) → `man` (Höfe und Wahrzeichen von Hand) → `prof` (Höhenprofil mit Messpunkten aus `spots`) → `roofs`, `heights` → `veg`, `woods` (Bäume, Reben) → `routejs` → `build`.

Pakete: numpy, scipy, opencv, pillow, shapely, pyproj.

## natur/ (Fotostoffe, Bäume, Fahrer; Version 19)

`get` (Bilder von Poly Haven über GitHub-Kopien) → `leaves` (Laubbild) → `specs`, `lab`, `bake` (Bäume mit EZ-Tree wachsen lassen, Netze und Fernbilder) → `man`, `rider`, `bike` (MakeHuman-Körper in Fahrhaltung, Rennvelo) → `assets` (Himmel, Umgebungslicht, Texturstapel, Fernsicht). Arbeitsordner war `/tmp/as`.
