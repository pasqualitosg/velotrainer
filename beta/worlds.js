'use strict';
// ---------------------------------------------------------------------------
// worlds.js – «Weltreise»: zwölf geführte Fahrten in neun Ländern (4 × 30, 3 × 45, 3 × 60 Min.
// und eine echte Strecke: Gracciano – Montepulciano).
// Hier stehen Training, Geschichte und Streckenrechnung. Die Landschaften dazu
// sind in worldscenes.js, gezeichnet wird in worldview.js.
// Reine Funktionen und Daten, unter Node per require() testbar.
//
// Abschnitt = Workout-Segment (siehe workouts.js) mit zusätzlich:
//   grade    sichtbare Steigung in % (der Trainer bleibt im ERG-Modus)
//   cadence  empfohlene Kadenz
// Echte Strecken (real = Name in worldroutes.js) sind nach Kilometern beschrieben: sections, stops,
// talk, photoKm, tourKm. Daraus rechnet worldPlan() Abschnitte und Minuten für die eigene FTP.
// photo = Minute für die Postkarte, tour = Stationen im Rundflug, alt = Höhe am Start (m ü. M.)
// ---------------------------------------------------------------------------

const WORLD_LEVELS = ['', 'leicht', 'mittel', 'schwer'];

// min Minuten, p = Anteil FTP oder [von, bis], grade in %, Beschriftung, Kadenz
function wSeg(min, p, grade, label, cadence) {
  const isRamp = Array.isArray(p);
  return {
    kind: isRamp ? 'ramp' : 'steady', duration: Math.round(min * 60),
    from: isRamp ? p[0] : p, to: isRamp ? p[1] : p, unit: 'ftp', grade, label, cadence,
  };
}
// Block mehrfach wiederholen: fn(i) liefert eine Liste von Segmenten
function wRepeat(n, fn) { const out = []; for (let i = 0; i < n; i++) out.push(...fn(i)); return out; }

const WORLD_RIDES = [
  // ======================= 30 Minuten =======================
  {
    id: 'welt-toskana', country: 'Italien', code: 'IT', name: 'Goldene Hügel', region: 'Toskana', minutes: 30, level: 1,
    focus: 'Grundlage mit zwei kleinen Hügeln',
    text: 'Abendsonne über den Weinbergen, Heissluftballone am Himmel und am Ende ein Dorf voller Türme. Locker rollen und schauen.',
    companion: { name: 'Giulia', jersey: '#2f8f5b', trim: '#f4f1e6' },
    item: { kind: 'grapes', one: 'Traube', many: 'Trauben' },
    scale: [0, 2, 4, 7, 9], root: 392,
    segments: [
      wSeg(5, [0.45, 0.62], 0.4, 'Einrollen', 85),
      wSeg(4, 0.66, 1.2, 'Zwischen den Reben', 88),
      wSeg(2, 0.74, 3.2, 'Erster Hügel', 82),
      wSeg(3, 0.60, -1.4, 'Bergab ausruhen', 90),
      wSeg(4, 0.68, 0.8, 'Durch den Mohn', 90),
      wSeg(2, 0.76, 3.6, 'Zweiter Hügel', 82),
      wSeg(3, 0.60, -1.6, 'Bergab ausruhen', 90),
      wSeg(3, 0.70, 2.4, 'Hinauf zum Dorf', 85),
      wSeg(4, [0.62, 0.42], 0.2, 'Ausrollen zur Piazza', 85),
    ],
    chapters: [
      { at: 0, name: 'Weingut Casa Rossa', biome: 'reben', say: 'Buonasera! Ich bin Giulia. Wir rollen ganz gemütlich los.' },
      { at: 6, name: 'Zypressenallee', biome: 'zypressen', say: 'Riechst du das? Rosmarin und warmer Stein.' },
      { at: 13.5, name: 'Mohnfelder', biome: 'mohn', say: 'Schau nach oben, die Ballone sind gestartet.' },
      { at: 20, name: 'Olivenhain', biome: 'oliven', say: 'Hier steht mancher Baum länger als das Dorf.' },
      { at: 24.5, name: 'Dorf der Türme', biome: 'dorf', say: 'In San Gimignano standen einst rund 70 solcher Türme.' },
    ],
    says: [[9, 'Kleiner Hügel. Bleib locker im Oberkörper.'], [18, 'Noch ein Hügel, dann sehen wir das Dorf.'], [27.5, 'Gleich gibt es Gelato. Schön war das!']],
    photo: 15.2, alt: 280, tour: [1, 8, 14.6, 22, 26],
  },
  {
    id: 'welt-japan', country: 'Japan', code: 'JP', name: 'Kirschblüten am Fuji', region: 'Fünf-Seen-Gebiet', minutes: 30, level: 2,
    focus: 'Vier Blöcke im Tempobereich, 85 bis 92 %',
    text: 'Morgenröte am See, tausend rote Tore im Wald und ein Wettrennen gegen den Schnellzug. Vier Blöcke, die Spass machen.',
    companion: { name: 'Yuki', jersey: '#e8e4ef', trim: '#d6336c' }, left: true,
    item: { kind: 'sakura', one: 'Kirschblüte', many: 'Kirschblüten' },
    scale: [0, 2, 3, 7, 8], root: 440,
    segments: [
      wSeg(5, [0.45, 0.72], 0.2, 'Einrollen am See', 88),
      wSeg(4, 0.85, 1.8, 'Kirschblütenallee', 88),
      wSeg(2, 0.55, -1.2, 'Durchatmen', 90),
      wSeg(4, 0.88, 2.8, 'Weg der tausend Tore', 85),
      wSeg(2, 0.55, -0.8, 'Bambuswald', 90),
      wSeg(4, 0.90, 3.6, 'Anstieg zur Pagode', 80),
      wSeg(2, 0.55, -2.4, 'Bergab durch die Teefelder', 92),
      wSeg(3, 0.92, 0.2, 'Rennen gegen den Shinkansen', 95),
      wSeg(4, [0.62, 0.42], 0, 'Ausrollen im Tempelgarten', 85),
    ],
    chapters: [
      { at: 0, name: 'Morgen am See', biome: 'see', say: 'Ohayo! Ich bin Yuki. Dort vorne steht der Fuji, 3776 Meter hoch.' },
      { at: 4.6, name: 'Kirschblütenallee', biome: 'sakura', say: 'Die Blüte dauert nur etwa eine Woche. Heute haben wir Glück.' },
      { at: 10.8, name: 'Weg der tausend Tore', biome: 'torii', say: 'Jedes Tor hat jemand gestiftet, der einen Wunsch hatte.' },
      { at: 15, name: 'Bambuswald', biome: 'bambus', say: 'Hör mal, wie der Bambus knarrt.' },
      { at: 17.2, name: 'Pagoden-Anstieg', biome: 'pagode', say: 'Bis zur Pagode bleiben wir gleichmässig.' },
      { at: 21.2, name: 'Teefelder', biome: 'tee', say: 'Gleich kommt der Shinkansen. Den schnappen wir uns!' },
      { at: 26.2, name: 'Tempelgarten', biome: 'garten', say: 'Geschafft. Jetzt wartet ein Grüntee auf uns.' },
    ],
    says: [[8, 'Noch eine Minute unter den Blüten.'], [14, 'Letztes Stück im Tor-Tunnel.'], [24.6, 'Er zieht vorbei! Bleib dran!']],
    photo: 7, alt: 830, tour: [1.2, 7, 12.4, 15.6, 19, 23.9, 27.4],
  },
  {
    id: 'welt-montepulciano', country: 'Italien', code: 'IT', name: 'Montepulciano', region: 'Toskana', stamp: 'Montepulciano', minutes: 30, level: 2,
    focus: 'Hügeltempo: 4, 2, 4 und 4 Minuten, dann die Schlussrampe',
    text: 'Durch die Reben hinauf zum Stadttor und über den gepflasterten Corso. Dann San Biagio, die weissen Strassen im Val d’Orcia und am Abend die Schlussrampe zur Piazza Grande.',
    companion: { name: 'Lorenzo', jersey: '#8c1d3f', trim: '#f3e3c3' },
    item: { kind: 'barrel', one: 'Weinfass', many: 'Weinfässer', gold: 'Goldenes Weinfass' },
    scale: [0, 2, 4, 5, 9], root: 349,
    segments: [
      wSeg(5, [0.45, 0.74], 0.6, 'Einrollen durch die Reben', 88),
      wSeg(4, 0.85, 3.2, 'Anstieg zum Stadttor', 84),
      wSeg(2, 0.90, 4.2, 'Über den Corso', 80),
      wSeg(2, 0.55, -3.0, 'Hinunter nach San Biagio', 90),
      wSeg(4, 0.86, 1.6, 'Zypressen und weisse Strassen', 88),
      wSeg(2, 0.55, -2.4, 'Bergab durch den Weizen', 92),
      wSeg(4, 0.88, 3.0, 'Durch die Reben des Vino Nobile', 84),
      wSeg(1.5, 0.55, -0.6, 'Kurz durchatmen', 90),
      wSeg(2, 0.96, 5.4, 'Schlussrampe zur Piazza Grande', 78),
      wSeg(3.5, [0.6, 0.42], -0.4, 'Ausrollen durch die Laternengassen', 85),
    ],
    chapters: [
      { at: 0, name: 'Reben unter der Stadt', biome: 'reben', say: 'Ciao! Ich bin Lorenzo. Siehst du die Stadt da oben? Dort wollen wir hin.' },
      { at: 5.6, name: 'Unter der Stadtmauer', biome: 'mauer', say: 'Montepulciano liegt auf rund 600 Metern, auf einem Rücken aus Kalkstein.' },
      { at: 8.7, name: 'Porta al Prato und Corso', biome: 'gasse', say: 'Durch die Porta al Prato und dann immer bergauf. Der Corso ist rund anderthalb Kilometer lang.' },
      { at: 11.2, name: 'San Biagio', biome: 'biagio', say: 'Die Kirche San Biagio, gebaut ab 1518 aus Travertin. In der Sonne leuchtet sie golden.' },
      { at: 13.0, name: 'Zypressenallee', biome: 'allee', say: 'Hier riecht es nach Harz und Sommer.' },
      { at: 14.5, name: 'Val d’Orcia', biome: 'crete', say: 'Strade bianche, die weissen Strassen. Hier staubt es ein bisschen.' },
      { at: 19.0, name: 'Weinberge des Vino Nobile', biome: 'nobile', say: 'Hier wächst der Vino Nobile. Trinken dürfen wir ihn erst im Ziel.' },
      { at: 24.8, name: 'Gassen im Abendlicht', biome: 'gasse', say: 'Zurück in der Stadt. Die Lampen gehen an, jetzt kommt die Rampe!' },
      { at: 26.12, name: 'Piazza Grande', biome: 'piazza', say: 'Piazza Grande! Links das Rathaus, rechts der Dom. Bravissimo!' },
      { at: 26.8, name: 'Laternengassen', biome: 'gasse', say: 'Ab hier rollen wir nur noch. Buonasera, Signora!' },
      { at: 28.3, name: 'Aussichtsterrasse', biome: 'belvedere', say: 'Unten im Tal gehen die Lichter an. Salute!' },
    ],
    says: [[7.4, 'Schau nach links, die Mauer. Gleich sind wir beim Tor.'], [9.6, 'Die Fässer! Beim Bravìo rollen Zweierteams 80 Kilo den Corso hinauf. Die überholen wir.'], [10.5, 'Oben auf dem Turm schlägt Pulcinella die Stunde.'], [16.2, 'Dort hinten steht der Monte Amiata.'], [21.6, 'Halbzeit im Block. Die Stadt kommt wieder näher.'], [25.6, 'Noch eine Minute. Hörst du die Leute?']],
    photo: 12.25, alt: 522, tour: [1.2, 7.2, 9.9, 12.0, 13.6, 16.4, 21.2, 26.2, 29],
  },
  {
    id: 'welt-island', country: 'Island', code: 'IS', name: 'Feuer und Eis', region: 'Süden und Hochland', minutes: 30, level: 3,
    focus: 'VO2max: 5 × 2 Minuten bei 115 %',
    text: 'Jedes Intervall startet mit einem Geysir. Danach geht es am speienden Vulkan vorbei, durch die Eishöhle und unter das Nordlicht.',
    companion: { name: 'Einar', jersey: '#1f6fb2', trim: '#ff5a36' },
    item: { kind: 'ember', one: 'Lavafunke', many: 'Lavafunken' },
    scale: [0, 3, 5, 7, 10], root: 330,
    segments: [
      wSeg(5, [0.45, 0.78], 0.3, 'Einrollen am schwarzen Strand', 88),
      wSeg(1, 0.95, 0.8, 'Vorbelastung', 92),
      wSeg(2, 1.15, 0.8, 'Geysir 1 von 5', 95), wSeg(2, 0.5, 0, 'Durchatmen', 88),
      wSeg(2, 1.15, 1.0, 'Geysir 2 von 5', 95), wSeg(2, 0.5, 0, 'Durchatmen', 88),
      wSeg(2, 1.15, 1.6, 'Vulkan 3 von 5', 92), wSeg(2, 0.5, -0.6, 'Durchatmen', 88),
      wSeg(2, 1.15, 1.2, 'Lavafeld 4 von 5', 95), wSeg(2, 0.5, 0, 'Durchatmen', 88),
      wSeg(2, 1.15, 0.8, 'Eishöhle 5 von 5', 98), wSeg(2, 0.5, 0, 'Durchatmen', 88),
      wSeg(4, [0.55, 0.4], 0, 'Ausrollen unter dem Nordlicht', 85),
    ],
    chapters: [
      { at: 0, name: 'Schwarzer Strand', biome: 'strand', say: 'Ich bin Einar. Roll dich gut ein, danach wird es heiss.' },
      { at: 5.4, name: 'Geysirfeld', biome: 'geysir', say: 'Wenn das Wasser hochschiesst, fahren wir los!' },
      { at: 13, name: 'Am Vulkan', biome: 'lava', say: 'Keine Angst, die Lava fliesst auf die andere Seite.' },
      { at: 21, name: 'Eishöhle', biome: 'eis', say: 'Der Gletscher Vatnajökull bedeckt rund 8 Prozent von Island.' },
      { at: 24.6, name: 'Gletschersee', biome: 'nordlicht', say: 'Schau nach oben. Dafür hat es sich gelohnt.' },
    ],
    says: [[7.2, 'Halbzeit! Atme tief aus.'], [11.2, 'Stark. Schultern locker.'], [15.2, 'Mitte geschafft, jetzt nur noch zwei.'], [19.2, 'Noch eine Minute. Du hast das im Griff.'], [23.2, 'Letztes Intervall. Alles, was noch da ist!']],
    photo: 27, alt: 12, tour: [1.4, 6.05, 10, 14.5, 22.4, 27],
  },
  // ======================= 45 Minuten =======================
  {
    id: 'welt-norwegen', country: 'Norwegen', code: 'NO', name: 'Mitternachtssonne', region: 'Lofoten', minutes: 45, level: 1,
    focus: 'Ruhige Grundlage mit zwei Brücken',
    text: 'Rote Fischerhütten, steile Berge und ein Wal, der neben dir auftaucht. Die Sonne geht hier im Sommer gar nicht unter.',
    companion: { name: 'Ingrid', jersey: '#c8372d', trim: '#f5f3ee' },
    item: { kind: 'shell', one: 'Muschel', many: 'Muscheln' },
    scale: [0, 2, 4, 5, 7], root: 349,
    segments: [
      wSeg(7, [0.45, 0.64], 0, 'Einrollen am Hafen', 85),
      wSeg(8, 0.67, 0.1, 'Am Fjord entlang', 88),
      wSeg(3, 0.75, 2.2, 'Über die Brücke', 84),
      wSeg(5, 0.62, -0.7, 'Hinunter zu den Inseln', 90),
      wSeg(8, 0.69, 0, 'Inselhüpfen', 90),
      wSeg(3, 0.77, 2.4, 'Zweite Brücke', 84),
      wSeg(5, 0.62, -1.1, 'Birkenwiesen', 90),
      wSeg(6, [0.62, 0.42], 0, 'Ausrollen am Strand', 85),
    ],
    chapters: [
      { at: 0, name: 'Fischerdorf', biome: 'hafen', say: 'Hei! Ich bin Ingrid. Es ist fast Mitternacht und trotzdem hell.' },
      { at: 6.5, name: 'Fjordstrasse', biome: 'fjord', say: 'Links das Meer, rechts die Wände. So mag ich es.' },
      { at: 14.6, name: 'Bogenbrücke', biome: 'bruecke', say: 'Von oben sieht man bis zum offenen Meer.' },
      { at: 18.4, name: 'Schäreninseln', biome: 'schaeren', say: 'Halt die Augen offen. Hier ziehen Buckelwale durch.' },
      { at: 30.6, name: 'Zweite Brücke', biome: 'bruecke', say: 'Noch einmal hoch über das Wasser.' },
      { at: 34.4, name: 'Birkenwiesen', biome: 'birken', say: 'Die Schafe haben hier Vortritt.' },
      { at: 39.4, name: 'Weisser Strand', biome: 'sandstrand', say: 'Sieht aus wie die Karibik, hat aber zwölf Grad.' },
    ],
    says: [[11, 'An den Holzgestellen trocknet im Frühling der Stockfisch.'], [22.5, 'Da! Direkt neben uns!'], [27, 'Der Leuchtturm zeigt uns den Weg.'], [43, 'Takk for turen. Danke für die Fahrt.']],
    photo: 23, alt: 5, tour: [0.9, 9, 16.6, 22.5, 33, 37, 41.5],
  },
  {
    id: 'welt-marokko', country: 'Marokko', code: 'MA', name: 'Karawane der Sterne', region: 'Atlas und Sahara', minutes: 45, level: 2,
    focus: 'Sweet Spot: 3 × 8 Minuten mit Dünenkuppen',
    text: 'Von der Palmenoase durch die rote Schlucht in die Dünen. Mit jedem Block sinkt die Sonne, bis nur noch Laternen und Sterne leuchten.',
    companion: { name: 'Amina', jersey: '#e2902f', trim: '#1d4f73' },
    item: { kind: 'lantern', one: 'Laterne', many: 'Laternen' },
    scale: [0, 1, 4, 5, 7], root: 294,
    segments: [
      wSeg(7, [0.45, 0.74], 0.4, 'Einrollen in der Oase', 86),
      ...wRepeat(2, (i) => [wSeg(3, i ? 0.88 : 0.86, 1.4, i ? 'Kasbah-Tal, zweiter Teil' : 'Kasbah-Tal', 86), wSeg(1, i ? 0.98 : 0.96, 4.0, 'Kuppe hinauf', 80)]),
      wSeg(3, 0.55, -2.0, 'Schatten geniessen', 90),
      ...wRepeat(2, (i) => [wSeg(3, 0.88, 1.2, i ? 'Mit der Karawane' : 'Hinein in die Dünen', 86), wSeg(1, i ? 1.0 : 0.98, 4.4, 'Düne hinauf', 78)]),
      wSeg(3, 0.55, -2.2, 'Sonnenuntergang', 90),
      ...wRepeat(2, (i) => [wSeg(3, i ? 0.91 : 0.89, 1.0, i ? 'Unter den Sternen' : 'Blaue Stunde', 88), wSeg(1, i ? 1.02 : 1.0, 4.0, 'Düne hinauf', 80)]),
      wSeg(3, 0.55, -1.6, 'Am Lagerfeuer vorbei', 90),
      wSeg(5, [0.6, 0.4], 0, 'Ausrollen in der Medina', 85),
    ],
    chapters: [
      { at: 0, name: 'Palmenoase', biome: 'oase', say: 'Salam! Ich bin Amina. Trink einen Schluck, es wird warm.' },
      { at: 6.6, name: 'Tal der Kasbahs', biome: 'kasbah', say: 'Diese Burgen sind aus Lehm und Stroh gebaut.' },
      { at: 16.4, name: 'Grosse Dünen', biome: 'duenen', say: 'Die Dünen hier werden bis zu 150 Meter hoch.' },
      { at: 28, name: 'Nachtlager', biome: 'nacht', say: 'Jetzt wird es kühl und der Himmel geht auf.' },
      { at: 39.6, name: 'Medina der Laternen', biome: 'medina', say: 'Willkommen im Lichtermeer. Der Minztee ist schon heiss.' },
    ],
    says: [[10.2, 'Kurze Kuppe. Gang drinlassen, ruhig treten.'], [22.2, 'Die Kamele nicken uns zu.'], [31, 'Siehst du die Milchstrasse?'], [36.2, 'Letzter Block. Gleich sind wir beim Feuer.']],
    photo: 24, alt: 1100, tour: [2, 8.2, 20.2, 26, 31, 42.2],
  },
  {
    id: 'welt-peru', country: 'Peru', code: 'PE', name: 'Strasse der Inka', region: 'Anden bei Cusco', minutes: 45, level: 3,
    focus: 'Über und unter der Schwelle: 92 % und 108 % im Wechsel',
    text: 'Aus dem heiligen Tal hinauf zu den Regenbogenbergen. Über dir kreisen Kondore, neben dir gucken Lamas. Das wird zäh und schön.',
    companion: { name: 'Mateo', jersey: '#b5267b', trim: '#f2c200' },
    item: { kind: 'sun', one: 'Inkasonne', many: 'Inkasonnen' },
    scale: [0, 3, 5, 7, 10], root: 392,
    segments: [
      wSeg(8, [0.45, 0.8], 0.8, 'Einrollen im heiligen Tal', 86),
      ...wRepeat(3, (i) => [wSeg(2, 0.92, 3.4, `Terrassen ${i + 1} von 3`, 82), wSeg(1, 1.08, 5.6, 'Steile Rampe', 78)]),
      wSeg(4, 0.5, -1.8, 'Durchatmen', 90),
      ...wRepeat(3, (i) => [wSeg(2, 0.92, 3.8, `Regenbogenberge ${i + 1} von 3`, 82), wSeg(1, 1.08, 6.0, 'Steile Rampe', 78)]),
      wSeg(4, 0.5, -1.4, 'Durchatmen', 90),
      ...wRepeat(2, (i) => [wSeg(2, 0.94, 4.0, `Kondorpass ${i + 1} von 2`, 82), wSeg(1, 1.1, 6.4, i ? 'Letzte Rampe!' : 'Steile Rampe', 78)]),
      wSeg(5, [0.6, 0.4], -1.2, 'Ausrollen zur Ruinenstadt', 86),
    ],
    chapters: [
      { at: 0, name: 'Heiliges Tal', biome: 'tal', say: 'Hola! Ich bin Mateo. Wir starten beim Fluss, danach geht es nur noch hoch.' },
      { at: 7.4, name: 'Inka-Terrassen', biome: 'terrassen', say: 'Die Mauern halten seit über 500 Jahren, ganz ohne Mörtel.' },
      { at: 17.2, name: 'Wolkenwald', biome: 'wolken', say: 'Wir fahren jetzt durch die Wolken.' },
      { at: 20.6, name: 'Regenbogenberge', biome: 'regenbogen', say: 'Die Farben kommen von Mineralien im Gestein.' },
      { at: 33.6, name: 'Kondorpass', biome: 'pass', say: 'Ein Kondor hat über drei Meter Spannweite. Da oben!' },
      { at: 40, name: 'Ruinenstadt', biome: 'ruinen', say: 'Siehst du die Mauern im Nebel? Angekommen.' },
    ],
    says: [[10.2, 'Rampe! Eine Minute, dann wird es wieder flacher.'], [16.1, 'Letzte Rampe in diesem Block.'], [23.1, 'Kurz beissen. Die Lamas schauen zu.'], [38.1, 'Das ist die letzte. Hol alles raus!']],
    photo: 27, alt: 2900, tour: [2, 11, 17.6, 27, 36.6, 43],
  },
  // ======================= 60 Minuten =======================
  {
    id: 'welt-kanada', country: 'Kanada', code: 'CA', name: 'Indian Summer', region: 'Rocky Mountains', minutes: 60, level: 1,
    focus: 'Lange Grundlage mit Kadenzspielen',
    text: 'Eine Stunde durch rotes und goldenes Laub, vorbei an türkisen Seen, Elchen und einem Güterzug, der nicht enden will.',
    companion: { name: 'Claire', jersey: '#d8472b', trim: '#fff4e0' },
    item: { kind: 'maple', one: 'Ahornblatt', many: 'Ahornblätter' },
    scale: [0, 2, 4, 7, 9], root: 349,
    segments: [
      wSeg(8, [0.45, 0.62], 0.2, 'Einrollen im Ahornwald', 85),
      wSeg(10, 0.66, 0.1, 'Am Türkissee', 88),
      wSeg(2, 0.72, 0, 'Flinke Beine', 100),
      wSeg(8, 0.66, 0.3, 'Goldener Wald', 88),
      wSeg(3, 0.78, 3.0, 'Hügel zum Aussichtspunkt', 82),
      wSeg(9, 0.64, -0.7, 'Neben dem Güterzug', 88),
      wSeg(2, 0.72, 0, 'Flinke Beine', 100),
      wSeg(8, 0.68, 0.1, 'Seenplatte', 88),
      wSeg(3, 0.78, 2.6, 'Letzter Hügel', 82),
      wSeg(7, [0.62, 0.42], -0.6, 'Ausrollen zu den Blockhütten', 85),
    ],
    chapters: [
      { at: 0, name: 'Ahornwald', biome: 'ahorn', say: 'Salut! Ich bin Claire. Eine Stunde Herbst, ganz ohne Stress.' },
      { at: 8.4, name: 'Türkissee', biome: 'tuerkis', say: 'Feiner Gesteinsstaub vom Gletscher macht das Wasser so türkis.' },
      { at: 20.4, name: 'Goldener Wald', biome: 'gold', say: 'Pst, da vorne steht ein Elch.' },
      { at: 31, name: 'Am Bahngleis', biome: 'bahn', say: 'Zähl mal die Wagen. Ich komme immer durcheinander.' },
      { at: 42, name: 'Seenplatte', biome: 'seen', say: 'Morgens sitzen hier die Biber am Ufer.' },
      { at: 53, name: 'Blockhüttendorf', biome: 'huetten', say: 'Riechst du den Kamin? Es gibt Pancakes mit Ahornsirup.' },
    ],
    says: [[18.2, 'Jetzt schnelle Beine, der Widerstand bleibt klein.'], [28.2, 'Hügel. Setz dich hin und kurble ruhig.'], [40.2, 'Nochmals schnelle Beine, zwei Minuten.'], [50.2, 'Letzter Hügel für heute.']],
    photo: 13, alt: 1500, tour: [2, 13, 22.6, 32.6, 41.3, 46, 57],
  },
  {
    id: 'welt-tansania', country: 'Tansania', code: 'TZ', name: 'Safari am Kilimandscharo', region: 'Serengeti', minutes: 60, level: 2,
    focus: 'Tempo mit Antritten: 3 × 12 Minuten',
    text: 'Vom Sonnenaufgang bis ins Abendrot durch die Savanne. In den Antritten rennst du mit Zebras, Giraffen und Gnus um die Wette.',
    companion: { name: 'Juma', jersey: '#1a8f8a', trim: '#f2c200' }, left: true,
    item: { kind: 'elephant', one: 'Holzelefant', many: 'Holzelefanten' },
    scale: [0, 2, 4, 7, 9], root: 294,
    segments: [
      wSeg(8, [0.45, 0.74], 0.2, 'Einrollen bei Sonnenaufgang', 86),
      wSeg(4, 0.80, 0.6, 'Durch die Savanne', 88), wSeg(1, 1.02, 0, 'Mit den Zebras!', 98), wSeg(4, 0.82, 0.6, 'Weites Land', 88), wSeg(1, 1.05, 0, 'Mit den Gnus!', 98), wSeg(2, 0.84, 1.2, 'Tempo halten', 88),
      wSeg(4, 0.55, -0.6, 'Durchatmen am Flamingosee', 90),
      wSeg(4, 0.80, 0.6, 'Akazienwald', 88), wSeg(1, 1.02, 0, 'Mit den Giraffen!', 98), wSeg(4, 0.82, 0.8, 'Unter den Akazien', 88), wSeg(1, 1.05, 0, 'Mit den Straussen!', 98), wSeg(2, 0.84, 1.2, 'Tempo halten', 88),
      wSeg(4, 0.55, -0.6, 'Durchatmen am Wasserloch', 90),
      wSeg(4, 0.82, 0.6, 'Im Land der Affenbrotbäume', 88), wSeg(1, 1.04, 0, 'Mit den Zebras!', 98), wSeg(4, 0.84, 0.8, 'Abendlicht', 88), wSeg(1, 1.08, 0, 'Letzter Antritt!', 100), wSeg(2, 0.84, 1.0, 'Tempo halten', 88),
      wSeg(8, [0.6, 0.4], -0.2, 'Ausrollen ins Abendrot', 85),
    ],
    chapters: [
      { at: 0, name: 'Sonnenaufgang', biome: 'morgen', say: 'Jambo! Ich bin Juma. Dort steht der Kilimandscharo, 5895 Meter.' },
      { at: 8.4, name: 'Grosse Ebene', biome: 'ebene', say: 'Über eine Million Gnus ziehen jedes Jahr durch dieses Land.' },
      { at: 19.8, name: 'Flamingosee', biome: 'flamingo', say: 'Pole pole. Langsam, langsam. Schau, wie rosa der See ist.' },
      { at: 24.4, name: 'Akazienwald', biome: 'akazien', say: 'Giraffen laufen schneller, als man denkt.' },
      { at: 35.8, name: 'Wasserloch', biome: 'wasserloch', say: 'Die Elefanten haben Vortritt. Immer.' },
      { at: 40.4, name: 'Affenbrotbäume', biome: 'baobab', say: 'Manche dieser Bäume sind über tausend Jahre alt.' },
      { at: 52, name: 'Abendrot', biome: 'abend', say: 'Asante, das war gross. Jetzt lassen wir es ausrollen.' },
    ],
    says: [[11.8, 'Hörst du die Hufe? Gleich geht es los!'], [16.8, 'Die Gnus kommen von links. Antritt!'], [27.8, 'Bereit? Mit den Giraffen!'], [32.8, 'Strausse! Die schaffen 70 km/h.'], [43.8, 'Nochmals Zebras. Du kennst das Spiel.'], [48.8, 'Letzter Antritt, alles geben!']],
    photo: 45.4, alt: 1300, tour: [1, 12.1, 21, 28.1, 37, 45.4, 57],
  },
  {
    id: 'welt-nepal', country: 'Nepal', code: 'NP', name: 'Dach der Welt', region: 'Himalaya', minutes: 60, level: 3,
    focus: 'Schwelle: 3 × 8 Minuten und ein Finale zum Pass',
    text: 'Die Königsetappe. Von den Reisterrassen über die Hängebrücke in den Schneesturm und hinauf zum Pass, wo der Himmel aufreisst.',
    companion: { name: 'Pemba', jersey: '#2456a6', trim: '#ffcf3a' }, left: true,
    item: { kind: 'bell', one: 'Glocke', many: 'Glocken' },
    scale: [0, 2, 5, 7, 9], root: 262,
    segments: [
      wSeg(10, [0.45, 0.82], 1.4, 'Einrollen durch die Reisterrassen', 86),
      wSeg(8, 0.96, 4.6, 'Rhododendronwald', 82),
      wSeg(4, 0.5, -1.6, 'Durchatmen beim Stupa', 90),
      wSeg(8, 0.97, 5.0, 'Über die Schlucht', 82),
      wSeg(4, 0.5, -1.2, 'Durchatmen bei den Yaks', 90),
      wSeg(8, 0.98, 5.4, 'In den Schneesturm', 80),
      wSeg(4, 0.5, -0.8, 'Windschatten suchen', 90),
      wSeg(3, 0.95, 4.8, 'Gipfelgrat', 82), wSeg(2, 1.02, 6.0, 'Der Pass ist in Sicht', 80), wSeg(1, 1.12, 7.4, 'Zu den Gebetsfahnen!', 78),
      wSeg(8, [0.58, 0.4], -0.6, 'Ausrollen auf dem Dach der Welt', 85),
    ],
    chapters: [
      { at: 0, name: 'Reisterrassen', biome: 'reis', say: 'Namaste! Ich bin Pemba. Bistari, bistari. Schön langsam starten.' },
      { at: 9.6, name: 'Rhododendronwald', biome: 'rhodo', say: 'Der Rhododendron ist die Blume von Nepal. Im Frühling brennt der Wald.' },
      { at: 17.8, name: 'Weisser Stupa', biome: 'stupa', say: 'Wir fahren links am Stupa vorbei. Das bringt Glück.' },
      { at: 22.4, name: 'Schlucht', biome: 'schlucht', say: 'Hängebrücke voraus. Schau nach vorne, nicht nach unten.' },
      { at: 30, name: 'Yakweiden', biome: 'yak', say: 'Blau, Weiss, Rot, Grün, Gelb: Himmel, Luft, Feuer, Wasser, Erde.' },
      { at: 34.6, name: 'Schneesturm', biome: 'sturm', say: 'Jetzt kommt das Wetter. Bleib an meinem Hinterrad.' },
      { at: 45.6, name: 'Gipfelgrat', biome: 'grat', say: 'Der Himmel reisst auf! Nur noch sechs Minuten.' },
      { at: 52, name: 'Dach der Welt', biome: 'gipfel', say: 'Der Everest, 8849 Meter. Du hast es geschafft.' },
    ],
    says: [[14, 'Halbzeit im ersten Block. Du atmest gut.'], [26, 'Gleichmässig. Der Berg hat Zeit, wir auch.'], [38.2, 'Vier Minuten noch. Ein Tritt nach dem anderen.'], [51.1, 'Eine Minute. Für die Fahnen da oben!']],
    photo: 54, alt: 3400, tour: [3, 13, 18.8, 25.6, 32, 38, 49, 51.7, 54],
  },
  // ======================= Echte Strecke =======================
  {
    id: 'welt-gracciano', real: 'gracciano-montepulciano', geo: 'montepulciano', country: 'Italien', code: 'IT', name: 'Gracciano – Montepulciano', region: 'Toskana', stamp: 'Gracciano', minutes: 35, level: 2,
    focus: 'Echte Strasse, echte Häuser, echte Steigung: 332 Hm auf 7.2 km',
    text: 'Die echte Strasse von Gracciano hinauf nach Montepulciano, mit allen Kurven und der echten Steigung. Häuser, Bäume und Rebzeilen stehen dort, wo sie in Wirklichkeit stehen. Zuerst flach den Reben entlang, dann knapp zwei Kilometer mit rund 9 %, über den Rücken zur Porta al Prato und durch den Corso bis zur Piazza Grande.',
    companion: { name: 'Lorenzo', jersey: '#8c1d3f', trim: '#f3e3c3' },
    item: { kind: 'grapes', one: 'Traube', many: 'Trauben', gold: 'Goldene Traube' }, scale: [0, 2, 4, 5, 9], root: 349,
    // bis km, Anteil FTP (oder [von, bis]), Beschriftung
    sections: [
      [0.55, [0.48, 0.62], 'Durch Gracciano'], [1.65, [0.62, 0.72], 'Via di Graccianello'], [2.78, 0.75, 'Den Reben entlang'],
      [3.44, 0.92, 'Via di Torrita, erste Rampe'], [4.06, 0.9, 'Via di Torrita, Mitte'], [4.78, 0.96, 'Via di Torrita, steilstes Stück'],
      [5.9, 0.7, 'Über den Rücken, erholen'], [6.24, 0.92, 'Rampe nach Sant’Agnese'], [6.38, 0.8, 'Zur Porta al Prato'],
      [6.985, 0.95, 'Über den Corso'], [7.2187, 0.86, 'Schlussstück zur Piazza Grande'],
    ],
    stops: [
      [0, 'Gracciano', 'dorf', 'Ciao! Wir starten in Gracciano, auf 300 Metern. Links vorne siehst du Montepulciano.'],
      [0.6, 'Via di Graccianello', 'ebene', 'Links die Reben, rechts die Ebene mit dem Bach Salarco. Fahr dich schön warm.'],
      [2.09, 'Am Waldrand', 'wald', 'Noch 700 Meter flach. Trink etwas, gleich geht es links hinauf.'],
      [2.79, 'Via di Torrita', 'hang', 'Jetzt beginnt der Anstieg: zwei Kilometer, im Schnitt 9 %. Such dir einen Rhythmus.'],
      [3.66, 'Oliven und Höfe', 'oliven', 'Die Reben sind durch, jetzt kommen Felder und Olivenbäume. Schau nach rechts ins Tal.'],
      [4.8, 'Viale Calamandrei', 'viale', 'Geschafft, das Steilste liegt hinter uns! Auf dem Rücken erholen wir uns.'],
      [5.86, 'Sant’Agnese', 'vorstadt', 'Noch eine kurze Rampe bis zur Kirche Sant’Agnese.'],
      [6.355, 'Porta al Prato und Corso', 'gasse', 'Durch das Stadttor! Ab hier Pflaster und immer bergauf.'],
      [7.17, 'Piazza Grande', 'piazza', 'Piazza Grande, 602 Meter! Bravissimo!'],
    ],
    talk: [[1.5, 'Siehst du die Stadt? Dort oben ist unser Ziel.'], [3.2, 'Das ist eine der steilen Stellen. Klein schalten, ruhig bleiben.'], [4.0, 'Jetzt kommt das steilste Stück, gut 12 %. Halte 200 Meter durch!'], [4.48, 'Noch eine Rampe mit 12 %, dann ist das Gröbste geschafft.'],
      [5.4, 'Hier geht es sogar ein Stück bergab. Locker weitertreten.'], [6.53, 'Oben auf dem Turm schlägt Pulcinella die Stunde.'], [6.85, 'Noch 400 Meter. Gleich sind wir oben!']],
    photoKm: 5.03, tourKm: [0.15, 1.45, 2.35, 3.25, 4.3, 5.1, 6.12, 6.33, 6.52, 7.14],
  },
  {
    id: 'welt-caggiole', real: 'caggiole-montepulciano', geo: 'caggiole', country: 'Italien', code: 'IT', name: 'Montepulciano über Caggiole', region: 'Toskana', stamp: 'Caggiole', minutes: 35, level: 2,
    focus: 'Echte Strasse über Spital, Nottola und Caggiole: 312 Hm auf 7.5 km',
    text: 'Die zweite echte Strasse von Gracciano nach Montepulciano. Zuerst flach auf der SP326 zur Kreuzung beim Spital (Ospedali Riuniti della Valdichiana), dann auf der SP17 durch Nottola und zwischen Reben und Oliven an Caggiole vorbei. Die Steigung kommt nach und nach, das steilste Stück wartet kurz vor der Stadt. Zum Schluss durch die Porta al Prato und den Corso zur Piazza Grande.',
    companion: { name: 'Matteo', jersey: '#1f5f8b', trim: '#f3e3c3' },
    item: { kind: 'barrel', one: 'Fässchen', many: 'Fässchen', gold: 'Goldenes Fässchen' }, scale: [0, 2, 4, 7, 9], root: 330,
    sections: [
      [0.4, [0.48, 0.6], 'Durch Gracciano'], [1.33, [0.62, 0.7], 'Auf der SP326 zum Spital'], [1.78, 0.85, 'Hinauf nach Nottola'], [2.2, 0.66, 'Nottola, locker rollen'],
      [3.25, 0.84, 'Zwischen den Reben hinauf'], [3.82, 0.78, 'An Caggiole vorbei'], [4.15, 0.86, 'Durch die Olivenhaine'], [5.056, 0.95, 'Steilstück hinauf zum Rücken'],
      [6.172, 0.7, 'Über den Rücken, erholen'], [6.512, 0.92, 'Rampe nach Sant’Agnese'], [6.652, 0.8, 'Zur Porta al Prato'], [7.257, 0.95, 'Über den Corso'], [7.4907, 0.86, 'Schlussstück zur Piazza Grande'],
    ],
    stops: [
      [0, 'Gracciano', 'dorf', 'Ciao! Wir starten wieder in Gracciano, fahren heute aber aussen herum, am Spital vorbei.'],
      [0.45, 'SP326 Richtung Spital', 'ebene', 'Jetzt auf der SP326 nach Süden. Noch ist es flach, fahr dich schön warm.'],
      [1.24, 'Kreuzung beim Spital', 'ospedale', 'Die grosse Kreuzung: Links oben liegt das Spital, wir bleiben rechts auf der SP17.'],
      [1.72, 'Nottola', 'nottola', 'Das ist Nottola. Hier geht es kurz bergab, lass rollen.'],
      [2.3, 'Reben von Nottola', 'hang', 'Ab jetzt steigt die Strasse stetig, rund 5 %. Such dir einen Rhythmus.'],
      [3.35, 'Caggiole', 'caggiole', 'Rechts unten liegt Caggiole. Hier wachsen die Trauben für den Vino Nobile.'],
      [4.12, 'Olivenhaine', 'oliven', 'Jetzt wird es ernst: rund 8 %, fast einen Kilometer lang. Klein schalten, ruhig bleiben.'],
      [5.072, 'Viale Calamandrei', 'viale', 'Geschafft, das Steilste liegt hinter uns! Auf dem Rücken erholen wir uns.'],
      [6.132, 'Sant’Agnese', 'vorstadt', 'Noch eine kurze Rampe bis zur Kirche Sant’Agnese.'],
      [6.627, 'Porta al Prato und Corso', 'gasse', 'Durch das Stadttor! Ab hier Pflaster und immer bergauf.'],
      [7.442, 'Piazza Grande', 'piazza', 'Piazza Grande, 602 Meter! Bravissimo!'],
    ],
    talk: [[0.85, 'Auf dem Hügel vorne siehst du schon Montepulciano.'], [2.95, 'Eine schöne Kehre durch die Reben. Gleichmässig weitertreten.'], [4.45, 'Das ist das steilste Stück der Landstrasse, gut 9 %. Noch 400 Meter!'], [5.672, 'Hier geht es sogar ein Stück bergab. Locker weitertreten.'], [6.802, 'Oben auf dem Turm schlägt Pulcinella die Stunde.'], [7.122, 'Noch 400 Meter. Gleich sind wir oben!']],
    photoKm: 3.1, tourKm: [0.2, 1.2, 1.9, 2.7, 3.1, 3.9, 4.6, 5.372, 6.392, 6.792, 7.412],
  },
];

// Workout-Objekt für den Workout-Player (gleiches Format wie LIBRARY)
function worldWorkout(ride) {
  return {
    id: ride.id, name: `${ride.country}: ${ride.name}`, description: ride.text, builtIn: true, world: true, segments: ride.segments,
  };
}

function worldRideById(id) { return WORLD_RIDES.find((r) => r.id === id) || null; }

// --- Strecke aus dem Training rechnen ----------------------------------------
// Die Strecke ist an die Trainingszeit gebunden: Bei Minute t bist du immer am
// gleichen Ort. So stehen Hügel, Tore und Wahrzeichen genau am richtigen Intervall.
// speedFn(watt, steigung%) → m/s (Physik aus ftms.js)
function buildWorldRoute(ride, ftp, speedFn) {
  if (ride.real) return worldPlan(ride, ftp, speedFn).route;
  const T = ride.segments.reduce((s, x) => s + x.duration, 0);
  const rawP = new Float32Array(T + 1);
  const rawG = new Float32Array(T + 1);
  const seg = new Uint8Array(T + 1);
  let t = 0;
  ride.segments.forEach((s, k) => {
    for (let i = 0; i < s.duration; i++, t++) {
      rawP[t] = (s.from + (s.to - s.from) * (i / s.duration)) * ftp;
      rawG[t] = s.grade || 0;
      seg[t] = k;
    }
  });
  rawP[T] = rawP[T - 1]; rawG[T] = rawG[T - 1]; seg[T] = seg[T - 1];
  // Steigung über 24 s glätten, damit Hügel rund werden
  const g = smoothSeries(rawG, 12);
  const v = new Float32Array(T + 1);
  const d = new Float64Array(T + 1);
  const h = new Float64Array(T + 1);
  let cur = 3;
  for (let i = 0; i <= T; i++) {
    const want = Math.min(12.5, speedFn(rawP[i], g[i]));   // bergab höchstens 45 km/h
    cur += (want - cur) * 0.2;
    v[i] = cur;
    if (i > 0) {
      d[i] = d[i - 1] + v[i - 1];
      h[i] = h[i - 1] + (v[i - 1] * g[i - 1]) / 100;
    }
  }
  let ascent = 0;
  for (let i = 1; i <= T; i++) ascent += Math.max(0, h[i] - h[i - 1]);
  return { T, power: rawP, grade: g, v, d, h, seg, length: d[T], ascent };
}

function smoothSeries(a, r) {
  const n = a.length;
  const out = new Float32Array(n);
  const sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + a[i];
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - r); const hi = Math.min(n - 1, i + r);
    out[i] = (sum[hi + 1] - sum[lo]) / (hi - lo + 1);
  }
  return out;
}

function seriesAt(arr, x) {
  if (x <= 0) return arr[0];
  const n = arr.length - 1;
  if (x >= n) return arr[n];
  const i = Math.floor(x);
  return arr[i] + (arr[i + 1] - arr[i]) * (x - i);
}

// Zeit, zu der die Strecke d erreicht wird (Umkehrung von route.d)
function worldTimeAt(route, dist) {
  if (dist <= 0) return 0;
  if (dist >= route.length) return route.T;
  let lo = 0; let hi = route.T;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (route.d[m] <= dist) lo = m; else hi = m; }
  return lo + (dist - route.d[lo]) / Math.max(1e-6, route.d[hi] - route.d[lo]);
}

function worldChapterIndex(ride, t) {
  let k = 0;
  for (let i = 0; i < ride.chapters.length; i++) if (t >= ride.chapters[i].at * 60) k = i;
  return k;
}

// --- Sammelstücke --------------------------------------------------------------
// Etwa alle 36 s eines, nie in den ersten 40 s, nie direkt nach einem Zielwechsel
// (der Trainer braucht ein paar Sekunden, bis er das neue Ziel hält).
const ITEM_GAP_S = 36;
function worldItems(ride) {
  const starts = [];
  let s = 0;
  for (const seg of ride.segments) { starts.push(s); s += seg.duration; }
  const total = s;
  const out = [];
  for (let t = 40; t < total - 20; t += ITEM_GAP_S) {
    let x = t;
    for (const st of starts) if (x >= st - 1 && x < st + 12) x = st + 12;
    if (!out.length || x - out[out.length - 1].t >= 12) out.push({ i: out.length, t: x });
  }
  return out;
}

// Trifft die Leistung das Ziel? (gleiche Toleranz wie bei den Sternen, etwas grosszügiger)
function worldHit(power, target) {
  if (target === null || target === undefined) return true;
  return Math.abs(power - target) <= Math.max(12, target * 0.12);
}
function worldCadenceHit(cadence, wanted) { return !wanted || Math.abs(cadence - wanted) <= 6; }

// Vorschlag: kürzeste und leichteste Fahrt, die im Pass noch fehlt
function nextWorldRide(store) {
  const open = WORLD_RIDES.filter((r) => !(store && store[r.id]));
  return open.sort((a, b) => a.level - b.level || a.minutes - b.minutes)[0] || null;
}

// --- Echte Strecken ------------------------------------------------------------
// Hier steht der Ort fest und die Zeit ergibt sich: Aus Höhenprofil, eigener FTP und Gewicht
// wird gerechnet, wie lange jeder Abschnitt dauert. Das Ergebnis hat das gleiche Format wie
// die anderen Fahrten (Abschnitte in Sekunden, Stationen in Minuten).
const COBBLE_WORLD_CRR = 0.006;               // Steinplatten in der Stadt rollen etwas schwerer
function worldRealData(ride) { return (typeof WORLD_ROUTES !== 'undefined' ? WORLD_ROUTES : require('./worldroutes.js').WORLD_ROUTES)[ride.real]; }
function realAt(R, arr, x) {                  // Wert bei x Metern (letztes Stück ist kürzer als step)
  const n = arr.length - 1; const i = Math.min(n - 1, Math.max(0, Math.floor(x / R.step)));
  const a = i * R.step; const b = i === n - 1 ? R.len : a + R.step;
  return arr[i] + (arr[i + 1] - arr[i]) * Math.min(1, Math.max(0, (x - a) / (b - a)));
}
function realAlt(R, x) { return realAt(R, R.alt, x) / 10; }
// Steigung in %, über 30 m gemittelt
function realGrade(R, x) { const a = Math.max(0, x - 15); const b = Math.min(R.len, x + 15); return ((realAlt(R, b) - realAlt(R, a)) / (b - a)) * 100; }

// Liefert { ride, route } für die eigene FTP; bei den übrigen Fahrten bleibt ride unverändert.
function worldPlan(ride, ftp, speedFn) {
  if (!ride.real) return { ride, route: buildWorldRoute(ride, ftp, speedFn) };
  const R = worldRealData(ride);
  const ends = ride.sections.map((q) => Math.min(R.len, q[0] * 1000));
  const cobble = (ride.stops.find((q) => q[2] === 'gasse') || [1e6])[0] * 1000;
  const P = []; const G = []; const V = []; const D = [0]; const S = [];
  let x = 0; let cur = 3; let k = 0;
  while (x < R.len - 0.5 && P.length < 20000) {
    while (k < ends.length - 1 && x >= ends[k]) k++;
    const from = k ? ends[k - 1] : 0; const p = ride.sections[k][1];
    const rel = Array.isArray(p) ? p[0] + ((p[1] - p[0]) * (x - from)) / (ends[k] - from) : p;
    const g = realGrade(R, x);
    const want = Math.min(12.5, Math.max(0.9, speedFn(rel * ftp, g, x >= cobble ? COBBLE_WORLD_CRR : undefined)));
    cur += (want - cur) * 0.2;
    P.push(rel * ftp); G.push(g); V.push(cur); S.push(k);
    x = Math.min(R.len, x + cur); D.push(x);
  }
  D[D.length - 1] = R.len;
  const T = P.length;
  P.push(P[T - 1]); G.push(G[T - 1]); V.push(V[T - 1]); S.push(S[T - 1]);
  const base = realAlt(R, 0);
  const h = Float64Array.from(D, (d) => realAlt(R, d) - base);
  const up = new Float32Array(T + 1); for (let i = 1; i <= T; i++) up[i] = up[i - 1] + Math.max(0, h[i] - h[i - 1]);   // Höhenmeter bis hierher
  const ascent = up[T];
  const route = { T, up, power: Float32Array.from(P), grade: Float32Array.from(G), v: Float32Array.from(V), d: Float64Array.from(D), h, seg: Uint8Array.from(S), length: R.len, ascent, real: R };
  const min = (km) => worldTimeAt(route, km * 1000) / 60;
  const segments = ride.sections.map(([, p, label], i) => {
    const a = i ? ends[i - 1] : 0; const ramp = Array.isArray(p);
    return {
      kind: ramp ? 'ramp' : 'steady', duration: S.slice(0, T).filter((q) => q === i).length, from: ramp ? p[0] : p, to: ramp ? p[1] : p, unit: 'ftp', label, cadence: 0,
      grade: Math.round(((realAlt(R, ends[i]) - realAlt(R, a)) / (ends[i] - a)) * 1000) / 10, end: ends[i],
    };
  });
  return {
    route,
    ride: {
      ...ride, segments, alt: base, estimate: T / 60, photo: min(ride.photoKm), tour: ride.tourKm.map(min),
      chapters: ride.stops.map(([km, name, biome, say]) => ({ at: min(km), km, name, biome, say })), says: ride.talk.map(([km, text]) => [min(km), text]),
    },
  };
}

// Landschaft einer echten Strecke: Kilometerangaben in Minuten umrechnen
function worldSceneFor(scene, route) {
  if (!scene.km) return scene;
  const M = (km) => worldTimeAt(route, km * 1000) / 60;
  const at = (list) => (list || []).map((q) => ({ ...q, at: M(q.at) }));
  const span = (list) => (list || []).map((q) => ({ ...q, from: M(q.from), to: M(q.to) }));
  return { ...scene, sky: at(scene.sky), marks: at(scene.marks), actors: at(scene.actors), weather: span(scene.weather), tunnels: span(scene.tunnels), bridges: span(scene.bridges) };
}

// Höhenprofil im Format der Pässe (climbs.js): Punkte alle 100 m
function worldProfile(ride) {
  const R = worldRealData(ride); const pts = []; const grades = [];
  for (let d = 0; d < R.len; d += 100) pts.push({ d, alt: realAlt(R, d) });
  pts.push({ d: R.len, alt: realAlt(R, R.len) });
  for (let i = 1; i < pts.length; i++) grades.push(((pts[i].alt - pts[i - 1].alt) / (pts[i].d - pts[i - 1].d)) * 100);
  return { length: R.len, pts, grades };
}

// Im Steigungsmodus gibst du die Leistung selbst vor: genug Druck zählt, mehr ist auch gut
const WORLD_SLOPE_MIN = 0.85;
function worldSlopeHit(power, target) { return !target || power >= target * WORLD_SLOPE_MIN; }

// Damit Liste, Karten und Tests auch die echten Strecken lesen können: einmal mit FTP 200 W und 90 kg rechnen
for (let i = 0; i < WORLD_RIDES.length; i++) {
  if (!WORLD_RIDES[i].real) continue;
  const sp = typeof speedForPower === 'function' ? speedForPower : require('./ftms.js').speedForPower;
  WORLD_RIDES[i] = worldPlan(WORLD_RIDES[i], 200, (p, g, crr) => sp(p, g, 90, crr)).ride;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    WORLD_RIDES, WORLD_LEVELS, worldWorkout, worldRideById, buildWorldRoute, smoothSeries, seriesAt, worldTimeAt,
    worldChapterIndex, worldItems, worldHit, worldCadenceHit, nextWorldRide, ITEM_GAP_S,
    worldPlan, worldSceneFor, worldProfile, worldRealData, realAlt, realGrade, worldSlopeHit, COBBLE_WORLD_CRR,
  };
}
