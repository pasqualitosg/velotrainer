'use strict';
// Beta zur Hauptversion machen. Start im Repo-Ordner:  node tools/release.js
// Kopiert alle Dateien aus beta/ in den Root und ersetzt dabei nur Name, Beta-Schild, Link und Offline-Speicher.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BETA = path.join(ROOT, 'beta');

// Datei → Ersetzungen [suchen, ersetzen]; jede muss mindestens einmal vorkommen
const CHANGES = {
  'index.html': [
    [/\n *<span class="brand-beta">Beta<\/span>/g, ''],
    [/Velotrainer Beta/g, 'Velotrainer'],
    [/<a href="\.\.\/">Zur Hauptversion<\/a>/g, '<a href="v6/">Zur alten Version 6</a>'],
  ],
  'app.js': [[/Velotrainer Beta/g, 'Velotrainer']],
  'style.css': [[/Velotrainer Beta/g, 'Velotrainer']],
  'manifest.webmanifest': [[/Velotrainer Beta/g, 'Velotrainer'], [/Velo Beta/g, 'Velotrainer']],
  'sw.js': [[/velotrainer-beta-/g, 'velotrainer-main-']],
};

function files(dir, base = '') {
  return fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((e) => {
    const rel = path.posix.join(base, e.name);
    return e.isDirectory() ? files(dir, rel) : [rel];
  });
}

// Zuerst alles prüfen, dann schreiben: bei einem Fehler bleibt die Hauptversion unverändert
const out = files(BETA).map((rel) => {
  const raw = fs.readFileSync(path.join(BETA, rel));
  if (!CHANGES[rel]) return [rel, raw];
  let text = raw.toString('utf8');
  for (const [find, put] of CHANGES[rel]) {
    if (text.search(find) < 0) throw new Error(`${rel}: ${find} nicht gefunden, Hauptversion nicht geändert.`);
    text = text.replace(find, put);
  }
  return [rel, text];
});
for (const [rel, data] of out) {
  fs.mkdirSync(path.dirname(path.join(ROOT, rel)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, rel), data);
}
const version = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').match(/const APP_VERSION = (\d+)/)[1];
console.log(`Hauptversion ist jetzt Version ${version} (${out.length} Dateien). Danach: Tests, dann Commit und Push.`);
