/* Velotrainer – wie die Häuser am Corso von Montepulciano wirklich aussehen: Farbe, Stockwerke, Achsen, Portale, Läden.
   Zusammengestellt nach frei lizenzierten Fotos (Wikimedia Commons, Walter Giannetti, CC BY-SA 4.0) und Beschreibungen der Palazzi.
   Nur angeschaut, keine Bilder übernommen. Ohne Vermerk «frei» = nach Foto; «frei» = typisch für die Strasse, aber geschätzt.

   Abschnitt: [von, bis, Beschreibung] in Metern der Strecke, L = links, R = rechts beim Hinauffahren.
   m Stoff, c Farbe (sRGB), fl Stockwerke, gh Höhe Erdgeschoss, bw Achsabstand, win/top [halbe Breite, Höhe] der Fenster, fr/tf Rahmen
   (0 nur Sims, 1 Stein, 2 mit Gebälk, 3 Dreieck-, 4 Segmentgiebel, 5 abwechselnd), sh Läden, g Erdgeschoss (fuge, bossen, urnen, quader),
   co Gesims auf Geschoss (cc Farbe), pl grauer Sockel, iv Efeu, wood Ladenfronten aus dunklem Holz, bal Balkon an Achse, q Eckquader (1 unten, 2 oben, 3 beide)
   gr Erdgeschoss Achse für Achse von unten nach oben: S Laden, A Laden mit Bogen, D Portal, P Bossenportal, d Tür, G Tor, L Loggia,
   g h c x Gitterfenster (klein, mit Gebälk, vorstehend, Rauten), k Kellerfenster, W Fenster, B vermauerter Bogen, . nichts */
'use strict';

const GEO_TOWN = (() => {
  const TRAV = [198, 183, 154]; const TRG = [186, 174, 150]; const ZIEGEL = [178, 120, 84]; const BORD = [112, 22, 34]; const CREME = [231, 212, 172]; const OCKER = [224, 188, 126]; const PFIRSICH = [226, 180, 136]; const GELB = [232, 204, 134]; const WEISS = [227, 219, 202]; const ROSA = [212, 190, 174];
  const L = [
    [6370, 6384, { c: [233, 209, 150], fl: 3, sh: 'dunkelgruen', g: { m: 'fuge', c: [226, 182, 84] }, gr: 'dg.d', bw: 2.7, win: [0.46, 1.45], lamp: 1 }],
    [6384, 6398, { m: 'backstein', c: ZIEGEL, fl: 3, sh: 'dunkelbraun', g: { m: 'fuge', c: [214, 178, 122] }, gr: 'SgSdS', aw: BORD, sn: ['ENOTECA', 'VINI', 'OSTERIA'], fb: 0.5, bw: 2.8, cl: 0.1 }],
    [6398, 6414, { m: 'altputz', c: [198, 142, 98], fl: 3, sh: 'dunkelbraun', g: { m: 'fuge', c: [220, 186, 128] }, gr: 'SdSgS', aw: BORD, sn: ['CAFFÈ', 'BAR CENTRALE', 'GELATERIA'], fb: 0.45, bw: 3.1, lamp: 1 }],
    [6414, 6432, { c: PFIRSICH, fl: 3, sh: 'braun', gr: 'AgDgA', sn: ['PANIFICIO', 'CERAMICHE'], bw: 3.2, fr: 0, lamp: 1 }],                      // frei
    [6432, 6449, { c: [226, 192, 130], fl: 3, sh: 'braun', fr: 1, co: [1, 2], gr: 'SDgS', bw: 3.3, sn: ['TABACCHI'] }],
    [6449, 6454, { m: 'backstein', c: ZIEGEL, fl: 3, sh: 'braun', gr: 'gd', bw: 2.6 }],
    [6454, 6472, { c: CREME, fl: 3, gh: 4.4, fr: 5, tf: 2, sh: null, win: [0.60, 2.05], top: [0.52, 1.35], gr: 'hhPhh', bw: 3.5, q: 3, co: [1, 2], lamp: 1 }],   // Palazzo Tarugi
    [6472, 6500, { m: 'backstein', c: [182, 128, 92], fl: 3, gh: 4.6, fr: 2, tf: 1, sh: null, win: [0.62, 2.1], top: [0.5, 1.25], g: { m: 'bossen', c: TRAV }, gr: 'hhhPhhh', bw: 3.9, co: [1, 2], q: 3, lamp: 1 }],   // Palazzo Cocconi
    [6500, 6514, { c: PFIRSICH, fl: 3, sh: 'gruen', gr: 'SgAd', sn: ['CUOIO', 'MODA'], bw: 3.1, lamp: 1 }],                                       // frei
    [6514, 6529, { c: WEISS, fl: 3, sh: 'grau', gr: 'SDgS', sn: ['FARMACIA', 'LIBRI'], bw: 3.2, fr: 1 }],                                         // frei
    [6529, 6547, { c: OCKER, fl: 3, sh: 'gruen', gr: 'gSDgA', sn: ['FORMAGGI', 'VINO NOBILE'], bw: 3.1, lamp: 1 }],                               // frei
    [6547, 6570, { m: 'misch', c: [188, 146, 106], fl: 3, sh: 'dunkelgruen', gr: 'AgDkS', sn: ['TRATTORIA', 'ALIMENTARI'], fr: 1, bw: 3.3 }],     // frei
    [6570, 6586, { c: CREME, fl: 4, sh: null, fr: 2, tf: 1, gr: 'hPh', bw: 3.6, co: [1, 2], q: 3 }],
    [6586, 6613, { m: 'misch', c: [150, 108, 76], fl: 4, sh: 'dunkelbraun', fr: 1, gr: 'gGkDgA', bw: 3.6, sk: 0.15, lamp: 2, gh: 4 }],
    [6613, 6627, { m: 'backstein', c: [176, 118, 80], fl: 4, sh: 'gruen', g: { m: 'putz', c: [148, 84, 58], h: 2.9 }, gr: 'gSS.', aw: BORD, awp: 1, sn: ['SOUVENIR', 'PELLETTERIA'], win: [0.44, 1.25], top: [0.42, 1.0], bw: 3.0, gh: 3.2, fb: 0.3, lamp: 1 }],   // schmales Eckhaus
    [6627, 6637.5, { c: [232, 226, 208], fl: 3, sh: 'grau', fr: 0, gr: 'SgS', sn: ['ARTIGIANATO'], bw: 3.0 }],
    [6637.5, 6674, { c: [230, 212, 172], fl: 3, gh: 4.5, fr: 5, tf: 4, sh: null, win: [0.60, 2.1], top: [0.54, 1.55], tr: 0.95, gr: 'xhhhPhhhh', gf: 2, bw: 4.05, co: [1, 2], lamp: 1, nopipe: 1, tc: [168, 146, 108] }],   // Palazzo Venturi
    [6674, 6684.5, { c: [222, 184, 142], fl: 3, sh: 'petrol', fr: 0, gr: 'SSg', sn: ['RICORDI', 'CERAMICHE'], bw: 3.3, win: [0.5, 1.5], lamp: 1 }],
    [6684.5, 6698, { c: [228, 190, 128], fl: 2, gh: 6.0, sh: null, fr: 2, win: [0.56, 1.7], gr: 'BgBg', bw: 3.3, co: [1, 2], lamp: 1, tc: [176, 156, 122] }],   // Eckhaus an der Piazza delle Erbe: vermauerte Bögen
    [6698, 6706.5, { c: [228, 190, 128], fl: 2, gh: 6.0, sh: null, fr: 2, win: [0.56, 1.7], gr: 'hD', bw: 4.0, co: [1, 2], tc: [176, 156, 122], big: 1 }],   // Portal mit Treppe
    [6706.5, 6712, { c: [212, 192, 172], fl: 4, gh: 3.9, sh: 'gruen', cl: 0.5, fr: 2, tf: 2, g: { m: 'quader', c: [172, 164, 150] }, gr: 'SA', sn: ['PELLETTERIA'], bw: 2.9, win: [0.48, 1.6], nopipe: 1 }],
    [6712, 6722, { c: [226, 196, 122], fl: 3, gh: 4.0, sh: 'dunkelgruen', cl: 0.5, gr: 'SDS', sn: ['ERBE E VINO', 'OLIO'], bw: 3.2, iv: 1, win: [0.5, 1.6] }],
    [6722, 6729, { c: [226, 188, 122], fl: 3, sh: 'grau', gr: 'dk', bw: 3.2, pl: 1, nopipe: 1 }],
    [6729, 6736, { c: [228, 184, 126], fl: 3, sh: 'schilf', fr: 0, gr: 'Sg', sn: ['ERBORISTERIA'], bw: 3.2, pl: 1, lamp: 1 }],
    [6736, 6765, { m: 'quader', c: TRG, fl: 3, gh: 5.2, fr: 5, tf: 1, sh: null, win: [0.60, 2.0], top: [0.46, 1.0], tr: 0.72, g: { m: 'bossen', c: [186, 168, 132] }, gr: 'hhPhh', gf: 5, bw: 3.7, co: [1, 2], nopipe: 1 }],   // Palazzo Cervini
    [6765, 6777, { c: CREME, fl: 4, sh: 'dunkelgruen', gr: 'SgDS', sn: ['GIOIELLI', 'PIZZERIA'], bw: 3.0, lamp: 1, pl: 1 }],                                 // frei
    [6777, 6797, { c: [234, 206, 160], fl: 3, sh: 'dunkelgruen', fr: 2, tf: 1, g: { m: 'putz', c: [228, 186, 130] }, gr: 'SSSDSS', wood: 1, sn: ['ANTICO CAFFÈ', 'RISTORANTE', 'PASTICCERIA'], bw: 3.3, co: [1], gh: 4.4, pl: 1, lamp: 1, win: [0.52, 1.7], fb: 0.15 }],   // historisches Caffè
    [6797, 6808, { c: [228, 188, 110], fl: 4, sh: 'braun', gr: 'gSdA', sn: ['LIBRERIA', 'FIORI'], bw: 3.1, lamp: 1 }],
    [6808, 6818, { c: [214, 148, 104], fl: 3, sh: 'dunkelbraun', cl: 0.1, g: { m: 'fuge', c: [176, 160, 142] }, gr: 'SSDS', sn: ['ORO', 'SETA'], bw: 3.0, fb: 0.8, lamp: 1 }],
    [6818, 6830, { c: [232, 224, 202], fl: 4, sh: null, fr: 1, tc: [176, 160, 130], gr: 'AgDg', sn: ['VINO NOBILE'], bw: 3.1 }],
    [6830, 6863, { c: [224, 207, 174], fl: 3, gh: 4.6, sh: 'dunkelbraun', cl: 0.8, fr: 1, tf: 1, win: [0.56, 1.95], top: [0.54, 1.6], gr: 'PWWWWWW', bw: 4.0, tc: [190, 168, 126], lamp: 1, nopipe: 1 }],   // langes Haus an der Piazzetta San Bartolomeo
    [6863, 6878, { m: 'backstein', c: [184, 130, 92], fl: 3, fr: 2, tf: 1, sh: 'braun', gr: 'gDgA', sn: ['LEGATORIA'], bw: 3.6, co: [1], lamp: 1 }],  // frei
    [6878, 6896, { c: PFIRSICH, fl: 3, sh: 'gruen', gr: 'SgdA', sn: ['TESSUTI', 'MIELE'], bw: 3.1 }],                                              // frei
    [6896, 6934, { c: [226, 208, 172], fl: 3, gh: 4.2, fr: 2, tf: 1, sh: null, win: [0.55, 1.8], gr: 'hhhPhhhh', bw: 3.9, co: [1, 2], q: 3, lamp: 1 }],   // ehemaliges Jesuitenkolleg, frei
    [6934, 6956.5, { m: 'backstein', c: [168, 126, 94], fl: 2, gh: 8.6, fr: 1, tf: 1, sh: null, win: [0.75, 2.8], gr: '.xPx.', bw: 4.5, sk: 0.4, nopipe: 1 }],   // Chiesa del Gesù: rohe Backsteinfront
    [6956.5, 6971, { c: [236, 220, 176], fl: 3, gh: 5, fr: 5, tf: 2, sh: null, win: [0.62, 2.1], top: [0.5, 1.3], gr: 'cPSg', bal: [1], bw: 3.6, sn: ['PANE E OLIO'], co: [1], lamp: 1 }],   // Palazzo Carletti
    [6971, 6980, { c: OCKER, fl: 3, sh: 'braun', cl: 0.5, gr: 'SgD', g: { m: 'fuge', c: [214, 178, 128] }, sn: ['FRUTTA'], bw: 3.0, lamp: 1 }],
    [6980, 6990, { c: [236, 230, 214], fl: 4, sh: 'dunkelbraun', cl: 0.5, gr: 'gDg', bw: 3.1 }],
    [6990, 7019, { m: 'backstein', c: ZIEGEL, fl: 3, sh: 'braun', fr: 1, gr: 'gDgA.g', sn: ['CANTINA'], bw: 3.3, lamp: 1 }],                      // frei
    [7019, 7041, { c: PFIRSICH, fl: 3, sh: 'gruen', gr: 'gdgGgd', bw: 3.2, lamp: 1, fb: 0.3 }],                                                    // frei
    [7041, 7055, { c: CREME, fl: 3, fr: 2, tf: 1, sh: null, gr: 'hPh', bw: 3.6, co: [1] }],                                                        // frei
    [7055, 7064, { m: 'bruch', c: [186, 158, 120], fl: 3, sh: 'braun', gr: 'gDg', bw: 3.0 }],                                                       // frei
    [7064, 7073, { m: 'misch', c: [186, 134, 94], fl: 3, fr: 1, sh: null, gr: 'xDg', bw: 3.0, gh: 4.4, lamp: 1, win: [0.44, 1.4] }],               // Haus des Poliziano
    [7073, 7082, { m: 'backstein', c: ZIEGEL, fl: 3, sh: 'braun', gr: 'gd', bw: 3.2 }],                                                            // frei
    [7082, 7092, { m: 'bruch', c: [188, 160, 122], fl: 4, sh: 'gruen', gr: 'gD', bw: 3.2 }],                                                       // frei
    [7092, 7117, { m: 'backstein', c: [176, 126, 92], fl: 4, sh: 'braun', fr: 1, gr: 'gDg.gG', bw: 3.4, lamp: 1 }],                               // frei
    [7117, 7158, { c: [228, 204, 150], fl: 3, sh: 'braun', fr: 1, gr: 'gDg.gdgSg', bw: 3.5, co: [1], lamp: 1 }],                                   // frei
  ];
  const R = [
    [6370, 6391.5, { c: ROSA, fl: 3, sh: 'dunkelbraun', fr: 1, g: { m: 'fuge', c: [216, 200, 186] }, gr: 'SPS', sn: ['BANCA', 'NOTAIO'], bw: 3.3, q: 3, co: [1, 2], gh: 4.2 }],
    [6391.5, 6401.5, { m: 'misch', c: [172, 132, 98], fl: 3, sh: 'grau', gr: 'SdS', sn: ['ALIMENTARI'], bw: 3.0, fr: 0, lamp: 1 }],
    [6401.5, 6412, { c: [230, 216, 190], fl: 3, sh: 'grau', gr: 'SgS', sn: ['CALZOLERIA', 'MODA'], bw: 3.2, lamp: 1 }],
    [6412, 6422.5, { c: PFIRSICH, fl: 3, sh: 'gruen', gr: 'AdA', sn: ['VINO NOBILE', 'ENOTECA'], bw: 3.3, lamp: 1 }],
    [6422.5, 6426, { m: 'bruch', c: [186, 158, 120], win: null, gr: null }],
    [6426, 6439.7, { m: 'quader', c: [194, 176, 142], fl: 2, gh: 4.3, fr: 3, sh: null, win: [0.58, 2.3], gr: 'SSgS', sn: ['ENOTECA', 'CANTINA'], aw: BORD, awp: 0.4, bw: 3.6, co: [1], bal: [1, 2] }],
    [6439.7, 6466, { m: 'quader', c: TRAV, fl: 3, gh: 5.0, fr: 5, tf: 5, sh: 'hell', cl: 0.35, win: [0.60, 2.0], top: [0.50, 1.35], tr: 0.86, g: { m: 'quader', c: [190, 170, 132] }, gr: 'hhPhh', gf: 3, bw: 4.3, co: [1, 2], q: 3, nopipe: 1 }],   // Palazzo Avignonesi
    [6466, 6476, { c: OCKER, fl: 3, sh: 'gruen', gr: 'SgA', sn: ['PIZZICHERIA'], bw: 3.1, lamp: 1 }],                                               // frei
    [6476, 6486, { c: CREME, fl: 3, sh: 'braun', gr: 'gDS', sn: ['TARTUFI'], bw: 3.1 }],                                                            // frei
    [6486, 6496.5, { m: 'backstein', c: [180, 124, 88], fl: 3, fr: 2, tf: 1, sh: null, g: { m: 'putz', c: [222, 194, 128] }, gr: 'SgS', sn: ['ARGENTI'], bw: 3.3, lamp: 1 }],
    [6496.5, 6520.5, { c: [222, 208, 180], fl: 3, gh: 4.9, fr: 2, tf: 2, sh: null, win: [0.58, 2.0], top: [0.50, 1.25], tr: 0.86, g: { m: 'urnen', c: [196, 180, 146], h: 2.35 }, gr: 'SxxxPxx', sn: ['FACTORY'], bw: 3.42, co: [1], tc: [160, 144, 112], nopipe: 1 }],   // Palazzo Bucelli
    [6520.5, 6532.5, { m: 'backstein', c: [190, 128, 84], fl: 3, fr: 2, tf: 1, sh: 'bordeaux', gr: 'dSS.', aw: BORD, awp: 1, sn: ['RISTORANTE'], bw: 3.0, win: [0.5, 1.7] }],
    [6532.5, 6555, { c: [230, 220, 200], fl: 3, sh: 'bordeaux', fr: 0, gr: 'SgSDS', aw: BORD, awp: 0.8, sn: ['BAR', 'GELATI', 'SAPONI'], bw: 3.1, q: 2, lamp: 1 }],
    [6576, 6583, { m: 'backstein', c: [168, 116, 82], fl: 4, sh: 'dunkelbraun', fr: 1, g: { m: 'bossen', c: TRAV }, gr: 'gA', sn: ['ETRURIA'], bw: 3.3, q: 1, gh: 4.2 }],
    [6583, 6600.5, { c: [232, 210, 160], fl: 4, sh: 'braun', gr: 'SgDSg', sn: ['VETRI', 'PROFUMI'], bw: 3.1, lamp: 1 }],                            // frei
    [6600.5, 6606, { c: OCKER, fl: 3, sh: 'gruen', gr: 'dg', bw: 2.6 }],                                                                            // frei
    [6606, 6626, { c: [232, 184, 140], fl: 3, sh: 'dunkelgruen', gr: 'gSDgSd', sn: ['MACELLERIA', 'ORO'], bw: 3.1, lamp: 1, win: [0.48, 1.5] }],
    [6626, 6645.5, { c: [226, 220, 206], fl: 3, sh: 'gruen', gr: 'SgSdDg', sn: ['ABBIGLIAMENTO', 'DOLCI'], bw: 3.1, lamp: 1 }],
    [6645.5, 6660, { c: [214, 200, 172], m: 'altputz', fl: 4, sh: 'braun', gr: 'gSgS', sn: ['CARTOLERIA', 'CASALINGHI'], bw: 3.2, lamp: 2 }],
    [6660, 6684.5, { c: [216, 206, 184], m: 'altputz', fl: 4, sh: 'dunkelbraun', gr: 'SSdSSgS', aw: BORD, awp: 0.9, sn: ['OSTERIA DEL BORGO', 'VINI E OLIO', 'PIZZICHERIA'], bw: 3.1, fb: 0.5, lamp: 2 }],
    [6684.5, 6697, { c: [230, 200, 156], fl: 4, sh: 'dunkelbraun', cl: 0.45, fr: 0, gr: 'SSgS', aw: [124, 40, 36], awp: 0.5, sn: ['PELLETTERIA', 'STAMPE'], bw: 3.0, tr: 0.7, lamp: 2, pl: 1 }],
    [6697, 6709.5, { c: [222, 184, 150], fl: 3, gh: 5.3, fr: 2, tf: 1, sh: 'bordeaux', cl: 0.7, win: [0.56, 1.85], top: [0.48, 1.1], gr: 'LLL', bw: 4.5, co: [1, 2], tc: TRAV, nopipe: 1 }],   // Logge del Grano
    [6709.5, 6721.5, { c: [214, 198, 178], fl: 4, gh: 4.0, sh: 'bordeaux', cl: 0.55, fr: 0, gr: 'SSAg', aw: BORD, awp: 1, sn: ['OSTERIA', 'ENOTECA'], bw: 3.0, win: [0.48, 1.65], lamp: 1 }],
    [6721.5, 6727, { c: [220, 210, 192], fl: 4, sh: 'dunkelgruen', cl: 0.3, gr: 'AD', sn: ['MOSAICI'], bw: 2.7 }],
    [6727, 6735.5, { c: [238, 218, 170], fl: 4, gh: 4.0, sh: 'hell', cl: 0.5, g: { m: 'fuge', c: [176, 164, 146] }, gr: 'DSg', sn: ['COLTELLI'], bw: 2.9, co: [1, 2, 3], cc: [148, 96, 78], lamp: 1 }],
    [6735.5, 6750, { c: [230, 200, 124], fl: 3, gh: 4.2, fr: 2, tf: 2, sh: 'blau', cl: 0.2, g: { m: 'fuge', c: [178, 172, 158] }, gr: 'SDgS', sn: ['ENOTECA', 'CERAMICHE'], bw: 3.5, co: [1, 2], bal: [1], tc: [176, 168, 150], lamp: 1 }],
    [6750, 6760.5, { c: [234, 226, 206], fl: 3, sh: 'grau', gr: 'SgS', sn: ['GASTRONOMIA'], bw: 3.2 }],
    [6760.5, 6770, { c: [230, 206, 158], fl: 3, sh: 'gruen', gr: 'gDA', sn: ['CANTINE'], bw: 3.0, lamp: 1 }],
    [6770, 6796, { c: [236, 228, 208], fl: 3, sh: 'dunkelbraun', cl: 0.1, fr: 1, gr: 'SgDSgSAd', sn: ['MODA', 'CAPPELLI', 'SPEZIE'], bw: 3.1, lamp: 1, pl: 1 }],
    [6796, 6804.5, { c: [224, 200, 160], fl: 3, sh: 'gruen', gr: 'SdS', wood: 1, sn: ['CERAMICHE'], bw: 2.9, lamp: 1 }],
    [6804.5, 6813, { c: [214, 206, 192], fl: 3, sh: 'dunkelgruen', gr: 'SDg', wood: 1, sn: ['SOLE E LUNA'], bw: 2.8 }],
    [6813, 6829, { m: 'misch', c: [178, 134, 96], fl: 3, sh: 'gruen', gr: 'ADgA', sn: ['QUADRI', 'FERRO'], bw: 3.3, lamp: 1 }],
    [6829, 6845.5, { m: 'bruch', c: [182, 164, 136], fl: 3, gh: 4.4, fr: 0, sh: null, gr: 'SggS', sn: ['RISTORANTE', 'CANTINA'], bw: 3.9, co: [1, 2], bal: [0], lamp: 1, win: [0.5, 1.7] }],   // rohes Mauerwerk mit Putzresten
    [6845.5, 6852, { m: 'backstein', c: [186, 140, 100], fl: 3, gh: 4.4, sh: 'gruen', cl: 0.3, fr: 0, gr: 'dg', bw: 3.0, win: [0.46, 1.4], top: [0.46, 1.35], nopipe: 1 }],   // vorspringendes Backsteinhaus
    [6852, 6874, { m: 'misch', c: [204, 172, 130], fl: 3, gh: 4.6, sh: 'gruen', cl: 0.25, fr: 0, gr: 'DgDg.g', bw: 3.4, win: [0.46, 1.4], top: [0.46, 1.4], tr: 0.95, lamp: 2 }],   // Bruchsteinhaus mit grünen Läden
    [6874, 6890, { m: 'misch', c: [176, 132, 96], fl: 3, sh: 'dunkelgruen', gr: 'gDgA', sn: ['CANTINA'], bw: 3.3, lamp: 1 }],                       // frei
    [6890, 6905, { c: [230, 206, 158], fl: 3, sh: 'gruen', gr: 'gdSg', sn: ['ALIMENTARI'], bw: 3.2 }],                                               // frei
    [6905, 6921, { m: 'bruch', c: [188, 160, 122], fl: 3, sh: 'braun', fr: 1, gr: 'gDgG', bw: 3.3, lamp: 1 }],                                       // frei
    [6921, 6932, { c: CREME, fl: 3, fr: 2, tf: 1, sh: 'grau', gr: 'gPg', bw: 3.5, co: [1] }],                                                         // frei
    [6932, 6944, { m: 'misch', c: [180, 134, 98], fl: 3, sh: 'braun', gr: 'gDA', sn: ['OLIO'], bw: 3.3, lamp: 1 }],                                  // frei
    [6944, 6953, { c: OCKER, fl: 3, sh: 'gruen', gr: 'dg', bw: 3.0 }],                                                                               // frei
    [6953, 6970, { c: [228, 186, 118], fl: 3, sh: 'braun', fr: 0, gr: 'gDAA', sn: ['ENOTECA', 'TERRECOTTE'], bw: 3.3, lamp: 1, co: [1] }],
    [6970, 6985, { c: [216, 134, 88], fl: 3, sh: 'dunkelgruen', fr: 2, tf: 1, g: { m: 'quader', c: [196, 186, 166] }, gr: 'gdgS', sn: ['BOTTEGA'], bw: 3.3, bal: [1], lamp: 1 }],
    [6985, 7011, { c: PFIRSICH, fl: 3, sh: 'gruen', gr: 'gDg.AgdS', sn: ['TRATTORIA', 'VINO'], bw: 3.2, lamp: 1, fb: 0.3 }],                        // frei
    [7011, 7056, { m: 'misch', c: [178, 142, 106], fl: 4, sh: null, fr: 1, tf: 1, gr: 'k.GkDk', bw: 4.2, gh: 6.5, sk: 0.15, win: [0.46, 1.3], lamp: 1 }],   // Rückseite Palazzo Contucci: hohe Mauer
    [7056, 7094, { m: 'misch', c: [182, 138, 100], fl: 3, sh: 'braun', gr: 'gDgkG', bw: 3.4, lamp: 1 }],                                             // frei
    [7094, 7126, { m: 'backstein', c: ZIEGEL, fl: 3, sh: 'braun', fr: 1, gr: 'gDg.g', bw: 3.4, lamp: 1 }],                                           // frei
    [7126, 7146, { c: [230, 206, 158], fl: 3, sh: 'gruen', gr: 'gDgd', bw: 3.2 }],                                                                   // frei
  ];
  // Häuser rund um die Piazza Grande und einzelne Ausnahmen, nach Nummer in data.json
  const contucci = { m: 'quader', c: [204, 190, 162], fl: 3, gh: 6.0, tr: 0.78, fr: 3, tf: 4, sh: null, win: [0.62, 2.3], top: [0.50, 1.15], gr: 'hhhPhhh', gf: 2, bw: 4.1, co: [1, 2], q: 3, nopipe: 1, lamp: 1 };
  const tarugi = { m: 'quader', c: [192, 180, 154], fl: 3, gh: 5.0, fr: 4, tf: 1, sh: null, win: [0.62, 2.2], top: [0.46, 0.9], gr: 'LLLL', bw: 3.8, co: [1, 2], pil: 1, nopipe: 1 };
  const b = {
    393: { m: 'bruch', c: [206, 194, 166], win: null, gr: null, nopipe: 1 },                                                                     // Palazzo Comunale, Front in geomarks.js
    400: contucci, 387: tarugi, 391: tarugi,
    351: { m: 'misch', c: [196, 160, 118], fl: 3, gh: 4.6, fr: 1, tf: 1, sh: null, win: [0.52, 1.5], top: [0.48, 1.0], gr: 'hhPhh', gf: 1, bw: 5.4, co: [1, 2], nopipe: 1, lamp: 1 },   // Palazzo del Capitano
    380: { c: [230, 200, 140], fl: 3, sh: 'gruen', gr: 'SgS', sn: ['CAFFÈ', 'BAR'], aw: [220, 212, 196], awp: 1, bw: 3.2, lamp: 1 },
    372: { c: PFIRSICH, fl: 3, sh: 'gruen', gr: 'gS', sn: ['CANTINA'], bw: 3.0 },
    407: { c: [232, 206, 146], fl: 3, sh: 'braun', fr: 1, gr: 'gDg', bw: 3.4, co: [1] },
    411: { m: 'backstein', c: ZIEGEL, fl: 3, sh: 'braun', gr: 'gDg', bw: 3.3 },
    414: { c: CREME, fl: 3, fr: 2, tf: 1, sh: null, gr: 'hPhh', bw: 3.7, co: [1, 2] },
    428: { c: [232, 208, 150], fl: 3, sh: 'braun', fr: 1, gr: 'gDg.gdgSg', bw: 3.5, co: [1], lamp: 1 },
  };
  // Seitenwände, die anders aussehen als die Strassenfront
  const side = { 278: { c: [224, 207, 174], fl: 3, sh: 'dunkelbraun', cl: 0.8, fr: 1, bw: 3.8, win: [0.54, 1.8] }, 148: { c: [228, 190, 142], fl: 4, sh: 'gruen', cl: 0.3, bw: 3.0, win: [0.42, 1.2] } };
  // Höhen bis zur Traufe (m), wo die Fotos etwas anderes zeigen als die Schätzung nach Haustyp
  const h = { 953: 8.5, 167: 13.0, 44: 9.8, 48: 15.0, 53: 15.0, 26: 10.6, 136: 13.2, 148: 14.6, 72: 13.6, 70: 13.6, 75: 13.2, 80: 12.4, 79: 12.4, 217: 14.8, 393: 15.2, 278: 14.2, 400: 16.5, 387: 15.6, 391: 15.6, 351: 13.4 };
  return { from: 6300, L, R, b, side, h, skip: [97] };   // 97 = Treppe vor Sant'Agostino, auf der Karte wie ein Haus gezeichnet
})();
const GEO_TOWNS = { montepulciano: GEO_TOWN };
