"""Browser-Test im Demo-Modus (Handy-Grösse, headless Chrome).

Start (im Repo-Ordner):  python3 tests/browser_test.py         → Beta
                         python3 tests/browser_test.py haupt   → Hauptversion
Startet selbst einen lokalen Webserver und legt Screenshots in tests/screens/ ab.
"""
import re
import http.server
import pathlib
import socketserver
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
MAIN = 'haupt' in sys.argv[1:]
SHOTS = ROOT / 'tests' / 'screens'
VERSION = (ROOT / ('' if MAIN else 'beta') / 'app.js').read_text(encoding='utf8').split('const APP_VERSION = ')[1].split(';')[0]
RIDES = (ROOT / ('' if MAIN else 'beta') / 'worlds.js').read_text(encoding='utf8').count("id: 'welt-")
SHOTS.mkdir(exist_ok=True)
# Die 3D-Welten brauchen WebGL; ohne Grafikkarte rechnet Chrome sie in Software (langsam, aber richtig)
GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
ZWO = """<workout_file><name>Import-Test</name><description>Aus dem Test</description>
<workout><Warmup Duration="120" PowerLow="0.4" PowerHigh="0.7"/>
<SteadyState Duration="60" Power="0.9"><textevent timeoffset="0" message="Jetzt gilt es"/></SteadyState>
<IntervalsT Repeat="2" OnDuration="30" OffDuration="30" OnPower="1.1" OffPower="0.5"/>
</workout></workout_file>"""


def make_gpx(name, n=260, lat0=46.9, lon0=9.0):
    pts = []
    for i in range(n + 1):
        lat = lat0 + i * 0.00018 + 0.0006 * __import__('math').sin(i / 15)
        lon = lon0 + i * 0.00012
        ele = 800 + i * 20 * (0.06 + 0.03 * __import__('math').sin(i / 40))
        pts.append(f'<trkpt lat="{lat:.6f}" lon="{lon:.6f}"><ele>{ele:.1f}</ele></trkpt>')
    return f'<?xml version="1.0"?><gpx version="1.1"><trk><name>{name}</name><trkseg>{"".join(pts)}</trkseg></trk></gpx>'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = lambda *a, **k: Quiet(*a, directory=str(ROOT), **k)
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    httpd = serve()
    url = f'http://127.0.0.1:{httpd.server_address[1]}/{"" if MAIN else "beta/"}'
    errors = []
    checks = []

    def check(name, ok):
        checks.append((name, bool(ok)))
        print(('✓ ' if ok else '✗ ') + name)

    with sync_playwright() as p:
        browser = p.chromium.launch(args=GL_ARGS)
        ctx = browser.new_context(viewport={'width': 393, 'height': 852}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale='de-CH')
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text} {m.location.get("url", "")}') if m.type == 'error' and 'fonts.g' not in m.text + str(m.location) else None)
        page.goto(url)
        page.wait_for_timeout(800)
        check(f'Version {VERSION} angezeigt', page.inner_text('#appVersion') == VERSION)
        check('keine Cache-Warnung', page.is_hidden('#versionWarning'))
        check('Fahrzeit und Kilometer schon vor der Fahrt sichtbar', page.is_visible('#rideTime') and page.is_visible('#rideKm') and page.inner_text('#rideTime') == '0:00' and page.is_hidden('#rideEndBtn'))
        page.screenshot(path=str(SHOTS / '01_start.png'), full_page=True)

        # Demo starten
        page.click('#demoBtn')
        page.wait_for_timeout(2500)
        check('Demo liefert Leistung', page.inner_text('#power') not in ('--', '0'))
        check('Fahrt läuft', page.is_visible('#rideEndBtn'))
        secs = lambda pg: (lambda t: int(t[0]) * 60 + int(t[1]))(pg.inner_text('#rideTime').split(':'))
        t0 = secs(page)
        page.wait_for_timeout(3000)
        t1 = secs(page)
        check(f'Fahrzeit läuft mit ({t0} → {t1} s)', 2 <= t1 - t0 <= 4)
        page.evaluate('window.__vt.setRest(true)')
        page.wait_for_timeout(4500)
        t2 = secs(page)
        page.wait_for_timeout(2500)
        check(f'Fahrzeit steht still ohne Treten ({t2} s)', secs(page) == t2 and 'Pause' in page.inner_text('#rideTimeLabel'))
        page.evaluate('window.__vt.setRest(false)')
        page.wait_for_timeout(2500)
        check('Fahrzeit läuft nach der Pause weiter', secs(page) > t2 and 'Pause' not in page.inner_text('#rideTimeLabel'))

        # ERG
        page.click('#ergStartBtn')
        page.wait_for_timeout(400)
        page.click('[data-step="50"]')
        page.click('[data-step="50"]')
        page.wait_for_timeout(3500)
        st = page.evaluate('window.__vt.state')
        check('ERG aktiv mit 200 W', st['mode'] == 'erg' and st['targetWatt'] == 200)
        pw = int(page.inner_text('#power'))
        check(f'Demo-Leistung folgt Ziel ({pw} W)', 170 <= pw <= 230)
        page.screenshot(path=str(SHOTS / '02_erg.png'), full_page=True)

        # Steigung
        page.click('.seg-btn[data-mode="sim"]')
        page.click('[data-grade-set="6"]')
        page.click('#simStartBtn')
        page.wait_for_timeout(1500)
        st = page.evaluate('window.__vt.state')
        check('Steigung aktiv mit 6 %', st['mode'] == 'sim' and st['grade'] == 6)
        log = page.evaluate('document.getElementById("log").textContent || ""')
        page.click('.tabbar-btn[data-go="settings"]')
        page.click('.debug summary')
        page.wait_for_timeout(300)
        log = page.inner_text('#log')
        check('Simulationsbefehl gesendet (6.35 % bei 90/85 kg)', 'gesendet 6.35 %' in log)
        check('Trainer bestätigt Simulation', 'Set Indoor Bike Simulation Parameters: Erfolg' in log)
        page.click('.tabbar-btn[data-go="ride"]')
        page.screenshot(path=str(SHOTS / '03_steigung.png'), full_page=True)
        page.click('#panel-sim .js-stop')
        page.wait_for_timeout(500)
        check('Widerstand aus', page.evaluate('window.__vt.state.mode') is None)

        # Kalibrierung (Demo)
        page.click('.tabbar-btn[data-go="settings"]')
        page.click('#calibBtn')
        page.wait_for_timeout(9000)
        txt = page.inner_text('#calibStatus')
        check(f'Kalibrierung läuft/erfolgreich ({txt[:40]})', 'erfolgreich' in txt or 'Aufhören' in txt or 'rollt' in txt)
        page.wait_for_timeout(6000)
        txt = page.inner_text('#calibStatus')
        check('Kalibrierung erfolgreich', 'erfolgreich' in txt)

        # Workout importieren
        page.click('.tabbar-btn[data-go="workouts"]')
        page.set_input_files('#zwoInput', files=[{'name': 'test.zwo', 'mimeType': 'application/xml', 'buffer': ZWO.encode()}])
        page.wait_for_timeout(500)
        check('zwo importiert', 'Import-Test' in page.inner_text('#workoutList') and 'importiert' in page.inner_text('#importMsg'))
        page.screenshot(path=str(SHOTS / '04_workouts.png'), full_page=True)

        # Workout starten (App-Test) und durchspulen
        page.locator('.wo-card', has_text='App-Test').locator('.js-start').click()
        page.wait_for_timeout(3500)
        st = page.evaluate('window.__vt.state')
        check('Workout läuft', st['wo'] and st['mode'] == 'workout')
        page.screenshot(path=str(SHOTS / '05_workout.png'), full_page=True)
        page.evaluate('window.__vt.fastForward(130)')
        page.wait_for_timeout(5000)
        page.screenshot(path=str(SHOTS / '06_workout_ramp.png'), full_page=False)
        # Auto-Pause
        page.evaluate('window.__vt.setRest(true)')
        page.wait_for_timeout(7000)
        check('Auto-Pause bei Stillstand', page.evaluate('window.__vt.state.wo.paused') is True)
        page.evaluate('window.__vt.setRest(false)')
        page.wait_for_timeout(2500)
        check('Workout läuft nach Pause weiter', page.evaluate('window.__vt.state.wo.paused') is False)
        # Zum Ende spulen
        page.evaluate('window.__vt.addRideSeconds(600)')  # Test spult nur die Workout-Zeit vor
        page.evaluate('window.__vt.fastForward(400)')
        page.wait_for_timeout(2500)
        check('Zusammenfassung erscheint', page.is_visible('#summary'))
        sum_text = page.inner_text('#summary')
        check('Abzeichen «Nach Plan» verdient', 'Nach Plan' in sum_text)
        page.screenshot(path=str(SHOTS / '07_summary.png'), full_page=False)
        check('Zusammenfassung bietet Auswertung und FIT an', page.is_visible('#sumDetailBtn') and page.is_visible('#sumFitBtn'))
        rec_n = page.evaluate('window.__vt.lastRecord && window.__vt.lastRecord.track.t.length')
        check(f'Fahrt sekundengenau aufgezeichnet ({rec_n} Messpunkte)', rec_n and rec_n >= 600)
        with page.expect_download() as dl_info:
            page.click('#sumFitBtn')
        dl = dl_info.value
        fit_path = SHOTS / 'test.fit'
        dl.save_as(str(fit_path))
        fit = fit_path.read_bytes()
        check(f'FIT-Datei heruntergeladen ({dl.suggested_filename}, {len(fit)} Byte)', dl.suggested_filename.endswith('.fit') and fit[8:12] == b'.FIT' and len(fit) > 5000)
        page.click('#sumDetailBtn')
        page.wait_for_timeout(600)
        check('Auswertung mit Kurven geöffnet', page.is_visible('#rideDetail') and page.evaluate("document.getElementById('rdChart').height") > 200)
        detail_text = page.inner_text('#rideDetail')
        check('Auswertung zeigt NP, TSS, Bestwerte und Zonen', all(x in detail_text for x in ['NP', 'TSS', '1 Min.', 'Z2 Grundlage']))
        box = page.locator('#rdChart').bounding_box()
        page.mouse.move(box['x'] + box['width'] * 0.5, box['y'] + 60)
        page.wait_for_timeout(200)
        check('Werte unter dem Mauszeiger', page.is_visible('#rdCursor') and 'Watt' in page.inner_text('#rdCursor'))
        page.screenshot(path=str(SHOTS / '07b_auswertung.png'), full_page=False)
        page.click('#rdClose')
        page.wait_for_timeout(300)
        stored = page.evaluate("rideDbKeys().then(k => k.filter(x => x !== 'draft').length)")
        check(f'Fahrt im Gerätespeicher ({stored})', stored == 1)

        # Erfolge
        page.click('.tabbar-btn[data-go="progress"]')
        page.wait_for_timeout(400)
        check('Erfolge zeigen 1 Fahrt', 'Fahrten' in page.inner_text('#totals'))
        page.locator('#historyList li.has-detail').first.click()
        page.wait_for_timeout(600)
        check('Fahrt in «Letzte Fahrten» öffnet die Auswertung', page.is_visible('#rideDetail'))
        page.keyboard.press('Escape')
        page.wait_for_timeout(200)
        page.screenshot(path=str(SHOTS / '08_erfolge.png'), full_page=True)

        # Einstellungen: FTP ändern
        page.click('.tabbar-btn[data-go="settings"]')
        page.fill('#setFtp', '250')
        page.dispatch_event('#setFtp', 'change')
        page.wait_for_timeout(200)
        check('FTP gespeichert', page.evaluate('JSON.parse(localStorage.getItem("vt.settings")).ftp') == 250)
        page.screenshot(path=str(SHOTS / '09_einstellungen.png'), full_page=True)

        # Rampentest mit Aufgeben
        page.click('.tabbar-btn[data-go="workouts"]')
        page.locator('.wo-card', has_text='FTP-Rampentest').locator('.js-start').click()
        page.wait_for_timeout(1500)
        page.evaluate('window.__vt.addRideSeconds(700, 230)')
        page.evaluate('window.__vt.fastForward(300 + 7*60)')
        page.wait_for_timeout(70000)
        page.screenshot(path=str(SHOTS / '10_rampentest.png'), full_page=False)
        page.click('#woGiveUpBtn')
        page.wait_for_timeout(800)
        sum_text = page.inner_text('#summary')
        check('Rampentest liefert FTP', 'FTP' in sum_text and 'Als FTP übernehmen' in sum_text)
        page.screenshot(path=str(SHOTS / '11_ftp.png'), full_page=False)
        page.click('#takeFtpBtn')
        check('FTP übernommen', page.evaluate('JSON.parse(localStorage.getItem("vt.settings")).ftp') != 250)
        page.click('#sumCloseBtn')

        # Pässe
        page.click('.tabbar-btn[data-go="climbs"]')
        page.wait_for_timeout(600)
        n = page.locator('.cl-card').count()
        check(f'Mindestens 10 Pässe in der Liste ({n})', n >= 10)
        page.screenshot(path=str(SHOTS / '14_paesse.png'), full_page=True)
        page.locator('.cl-card', has_text='Klausenpass').click()
        page.wait_for_timeout(1200)
        check('Pass-Startseite mit Medaillen', page.is_visible('#climbIntro') and 'Gold' in page.inner_text('#ciMedals'))
        page.screenshot(path=str(SHOTS / '14b_startseite.png'), full_page=False)
        page.click('#ciRideBtn')
        page.wait_for_timeout(4500)
        cl = page.evaluate('window.__vt.climb')
        # Zuwachs vergleichen: Meter vor dem Pass-Start (Einfahren) zählen zur Fahrt, aber nicht zum Pass
        both = '[window.__vt.state.ride.km * 1000, window.__vt.climb.dist]'
        k0, d0 = page.evaluate(both)
        page.wait_for_timeout(3000)
        k1, d1 = page.evaluate(both)
        check(f'Gefahrene Kilometer folgen der Strecke am Pass (+{k1 - k0:.1f} / +{d1 - d0:.1f} m)', d1 - d0 > 3 and abs((k1 - k0) - (d1 - d0)) < 0.1)
        check('Pass-Fahrt Klausen läuft', cl and cl['id'] == 'klausen-linthal' and cl['dist'] > 0 and page.evaluate('window.__vt.state.mode') == 'climb')
        page.screenshot(path=str(SHOTS / '15_klausen_start.png'), full_page=False)
        page.evaluate('window.__vt.climbJump(10200, 2400)')
        page.wait_for_timeout(2500)
        g = page.evaluate('window.__vt.climb.grade')
        check(f'Urnerboden flach ({g:.1f} %)', g < 3)
        page.screenshot(path=str(SHOTS / '16_urnerboden.png'), full_page=False)
        page.evaluate('window.__vt.climbJump(4200, 1200)')
        page.wait_for_timeout(2500)
        g = page.evaluate('window.__vt.climb.grade')
        check(f'Claridenwand steil ({g:.1f} %)', g > 5.5)
        page.screenshot(path=str(SHOTS / '17_clariden.png'), full_page=False)
        page.click('.tabbar-btn[data-go="settings"]')
        if not page.is_visible('#log'):
            page.click('.debug summary')
        log = page.inner_text('#log')
        check('Steigung der Pass-Fahrt an den Trainer gesendet', 'Set Indoor Bike Simulation Parameters' in log and 'Pass-Fahrt gestartet: Klausenpass' in log)
        page.click('.tabbar-btn[data-go="ride"]')
        page.evaluate('window.__vt.addRideSeconds(3000, 210)')
        page.evaluate('window.__vt.climbJump(30000, 3000)')
        page.wait_for_timeout(2500)
        sum_text = page.inner_text('#summary') if page.is_visible('#summary') else ''
        check('Klausenpass bezwungen mit Zeit', 'Klausenpass bezwungen' in sum_text and 'Deine erste Zeit' in sum_text)
        check('Abzeichen «Passhöhe!»', 'Passhöhe!' in sum_text)
        check('Stempel in der Zusammenfassung', page.is_visible('#sumStamp .stamp'))
        page.screenshot(path=str(SHOTS / '18_pass_geschafft.png'), full_page=False)
        page.click('#sumCloseBtn')

        # GPX: eigene Strecke und echtes Profil für einen Pass
        page.click('.tabbar-btn[data-go="climbs"]')
        page.set_input_files('#gpxNewInput', files=[{'name': 'hausberg.gpx', 'mimeType': 'application/gpx+xml', 'buffer': make_gpx('Hausberg').encode()}])
        page.wait_for_timeout(500)
        check('Eigene GPX-Strecke hinzugefügt', 'hinzugefügt' in page.inner_text('#gpxMsg') and page.locator('.cl-card', has_text='Hausberg').count() == 1)
        page.locator('.cl-card', has_text='Brünigpass').click()
        page.wait_for_timeout(600)
        with page.expect_file_chooser() as fc:
            page.click('#ciGpxBtn')
        fc.value.set_files(files=[{'name': 'bruenig.gpx', 'mimeType': 'application/gpx+xml', 'buffer': make_gpx('Brünig echt', n=300).encode()}])
        page.wait_for_timeout(600)
        check('Echtes Profil beim Brünig', 'GPX' in page.inner_text('#ciData'))
        page.click('#ciClose')
        check('Karte zeigt «Echte Strecke (GPX)»', 'Echte Strecke (GPX)' in page.locator('.cl-card', has_text='Brünigpass').inner_text())
        page.screenshot(path=str(SHOTS / '19_gpx.png'), full_page=False)
        page.locator('.cl-card', has_text='Hausberg').click()
        page.wait_for_timeout(600)
        page.click('#ciRideBtn')
        page.wait_for_timeout(3000)
        check('Karte der GPX-Strecke sichtbar', page.is_visible('#climbMap'))
        page.screenshot(path=str(SHOTS / '20_gpx_fahrt.png'), full_page=True)
        page.click('#clEndBtn'); page.click('#clEndBtn')
        page.wait_for_timeout(800)
        if page.is_visible('#summary'):
            page.click('#sumCloseBtn')

        # Echte Strecke (Nominatim, OSRM, Open-Meteo nachgebildet) und Street View (Google nachgebildet)
        import json, io, math
        from PIL import Image as PImage, ImageDraw
        K0 = (46.9220, 8.9975); K1 = (46.8685, 8.8555)
        def fake(route):
            url = route.request.url
            if 'nominatim' in url:
                q = url.split('q=')[1]
                p = K0 if 'Linthal' in q else K1
                return route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'},
                                     body=json.dumps([{'lat': str(p[0]), 'lon': str(p[1]), 'display_name': q}]))
            if 'routed-bike' in url:
                pts = []
                for i in range(401):
                    f = i / 400
                    pts.append([K0[1] + (K1[1] - K0[1]) * f + math.sin(f * 30) * 0.008, K0[0] + (K1[0] - K0[0]) * f])
                return route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'},
                                     body=json.dumps({'code': 'Ok', 'routes': [{'distance': 22000, 'geometry': {'coordinates': pts}}]}))
            if 'open-meteo' in url:
                lats = [float(x) for x in url.split('latitude=')[1].split('&')[0].split(',')]
                ele = [662 + (K0[0] - la) / (K0[0] - K1[0]) * 1286 + 40 * math.sin(la * 3000) for la in lats]
                return route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'elevation': ele}))
            if 'maps.googleapis.com' in url:
                hd = url.split('heading=')[1].split('&')[0]
                im = PImage.new('RGB', (640, 400), (110, 150, 190))
                d = ImageDraw.Draw(im)
                d.polygon([(0, 260), (200, 120), (360, 200), (520, 90), (640, 220), (640, 400), (0, 400)], fill=(70, 110, 70))
                d.polygon([(250, 400), (310, 210), (330, 210), (390, 400)], fill=(80, 85, 90))
                d.text((20, 20), f'Testbild Street View, Richtung {hd}', fill=(255, 255, 255))
                buf = io.BytesIO(); im.save(buf, 'JPEG')
                return route.fulfill(status=200, content_type='image/jpeg', body=buf.getvalue())
            return route.continue_()
        page.route('**/*', fake)
        page.click('.tabbar-btn[data-go="settings"]')
        page.fill('#setSvKey', 'TEST-KEY')
        page.dispatch_event('#setSvKey', 'change')
        page.click('#svTestBtn')
        page.wait_for_timeout(800)
        check('Schlüsseltest zeigt Bild', 'funktioniert' in page.inner_text('#svTestOut'))
        page.click('.tabbar-btn[data-go="climbs"]')
        page.locator('.cl-card', has_text='Klausenpass').click()
        page.wait_for_timeout(500)
        page.click('#ciRealBtn')
        page.wait_for_timeout(5000)
        msg = page.inner_text('#ciLoadMsg')
        check(f'Echte Strecke geladen ({msg[:50]})', 'Echte Strecke geladen' in msg)
        check('Street View bereit', 'Street View bereit' in page.inner_text('#ciData'))
        page.screenshot(path=str(SHOTS / '21_echte_strecke.png'), full_page=False)
        page.click('#ciRideBtn')
        page.wait_for_timeout(5000)
        page.evaluate('window.__vt.climbJump(400, 120)')
        page.wait_for_timeout(3000)
        n = page.evaluate('window.__vt.svCount')
        check(f'Street-View-Bilder werden geladen ({n})', n >= 2 and page.is_visible('#svLayer .sv-img.is-front'))
        check('Tempo-Anzeige (Bestzeit/Medaille) sichtbar', page.is_visible('#clPace'))
        page.screenshot(path=str(SHOTS / '22_streetview.png'), full_page=False)
        page.click('#clViewBtn')
        page.wait_for_timeout(800)
        check('Umschalten auf gezeichnete Ansicht', page.is_hidden('#svLayer'))
        page.click('#clEndBtn'); page.click('#clEndBtn')
        page.wait_for_timeout(800)
        if page.is_visible('#summary'):
            page.click('#sumCloseBtn')
        page.unroute('**/*')
        page.click('.tabbar-btn[data-go="progress"]')
        page.wait_for_timeout(400)
        check('Stempelheft mit Klausen-Stempel', page.locator('.stamp.is-done').count() >= 1)
        page.screenshot(path=str(SHOTS / '23_stempel.png'), full_page=True)

        # Weltreise: alle Fahrten, Rundflug, Fahrt mit Sammelstück, Stempel im Reisepass
        page.evaluate("window.__vt.state.settings.worldQuality = 'sparsam'")
        page.click('.tabbar-btn[data-go="world"]')
        page.wait_for_timeout(500)
        check(f'Weltreise: {RIDES} Fahrten in der Liste', page.locator('#tab-world .w-card').count() == RIDES)
        check('Weltreise: alle Bilder geladen', page.evaluate('''async () => { const im = [...document.querySelectorAll('#tab-world .w-card img')];
          im.forEach((i) => { i.loading = 'eager'; }); await Promise.all(im.map((i) => i.decode().catch(() => 0))); return im.length >= 9 && im.every((i) => i.naturalWidth > 0); }'''))
        check('Weltreise: kein seitliches Scrollen', page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'))
        page.screenshot(path=str(SHOTS / '30_weltreise.png'), full_page=True)
        page.click('.w-card[data-id="welt-japan"]')
        page.wait_for_timeout(500)
        check('Weltreise: Startseite mit Losfahren und Rundflug', page.is_visible('#wiRideBtn') and page.is_visible('#wiTourBtn'))
        page.screenshot(path=str(SHOTS / '31_welt_startseite.png'))
        page.click('#wiTourBtn')
        page.wait_for_function('window.__vt.world && window.__vt.world.ready', timeout=120000)
        page.wait_for_timeout(2500)
        t = page.evaluate('window.__vt.world')
        check('Weltreise: Rundflug läuft ohne Training', t['tour'] and t['tw'] > 0 and page.evaluate('window.__vt.state.mode') != 'workout')
        page.screenshot(path=str(SHOTS / '32_welt_rundflug.png'))
        page.keyboard.press('Escape')
        page.wait_for_timeout(500)
        check('Weltreise: Escape beendet den Rundflug', page.is_hidden('#world'))
        if not page.is_visible('#worldIntro'):
            page.click('.w-card[data-id="welt-japan"]')
        page.click('#wiRideBtn')
        page.wait_for_function('window.__vt.world && window.__vt.world.ready', timeout=120000)
        page.wait_for_timeout(5000)
        d0 = page.evaluate('window.__vt.world.dist')
        page.wait_for_timeout(2500)
        check('Weltreise: Fahrt läuft im ERG-Workout, das Velo rollt', page.evaluate('window.__vt.state.mode') == 'workout' and page.evaluate('window.__vt.world.dist') > d0)
        check('Weltreise: Steigung in Prozent sichtbar', page.is_visible('#wvGradeBox') and re.fullmatch(r'−?\d+\.\d', page.inner_text('#wvGrade')) is not None)
        check('Weltreise: Ziel und Restzeit angezeigt', 'Ziel' in page.inner_text('#wvTarget') and ':' in page.inner_text('#wvRemain'))
        page.evaluate('window.__vt.fastForward(395)')
        page.wait_for_function('window.__vt.world.items >= 1', timeout=90000)
        page.wait_for_timeout(1500)  # die Anzeige wird nur alle paar Bilder nachgeführt
        shown = page.evaluate("[window.__vt.world.items, Number(document.getElementById('wvItems').textContent)]")
        check(f'Weltreise: Sammelstück bei getroffener Leistung ({shown[1]} angezeigt)', shown[1] >= 1 and shown[0] - shown[1] in (0, 1))
        page.screenshot(path=str(SHOTS / '33_welt_fahrt.png'))
        page.evaluate('window.__vt.setRest(true)')
        page.wait_for_timeout(8000)
        d0 = page.evaluate('window.__vt.world.dist')
        page.wait_for_timeout(2000)
        check('Weltreise: ohne Treten steht das Velo, Pause sichtbar', page.evaluate('window.__vt.world.dist') - d0 < 4 and page.is_visible('#wvPaused'))
        page.evaluate('window.__vt.setRest(false)')
        page.wait_for_timeout(3000)
        page.evaluate('window.__vt.addRideSeconds(1200, 170)')
        page.evaluate('window.__vt.fastForward(5000)')
        page.wait_for_selector('#summary:not([hidden])', timeout=30000)
        check('Weltreise: Zusammenfassung mit Stempel', page.is_visible('#sumWorld') and page.is_hidden('#world'))
        page.screenshot(path=str(SHOTS / '34_welt_zusammenfassung.png'))
        page.click('#sumCloseBtn')
        page.click('.tabbar-btn[data-go="progress"]')
        page.wait_for_timeout(300)
        check('Weltreise: Stempel im Reisepass', page.locator('#passportGrid .is-done').count() == 1)

        # Echte Strecke Gracciano – Montepulciano: der Trainer bekommt die echte Steigung
        if page.locator('.w-card[data-id="welt-gracciano"]').count():
            page.click('.tabbar-btn[data-go="world"]')
            page.click('.w-card[data-id="welt-gracciano"]')
            page.wait_for_timeout(500)
            facts = page.inner_text('#wiFacts')
            check('Echte Strecke: Startseite mit Kilometern, Höhenmetern und Trainerwahl', '7.2' in facts and '332' in facts and page.is_visible('#wiReal') and page.locator('input[name="wiTr"]').count() == 3)
            page.screenshot(path=str(SHOTS / '35_gracciano_start.png'))
            page.click('#wiRideBtn')
            page.wait_for_function('window.__vt.world && window.__vt.world.ready', timeout=120000)
            page.wait_for_timeout(5000)
            q = page.evaluate('window.__vt.state.wo')
            check('Echte Strecke: fährt nach Leistung, nicht nach Uhr', q['real']['slope'] and q['real']['dist'] > 5 and abs(q['real']['length'] - 7218.7) < 1)
            page.evaluate("window.__vt.fastForward(worldTimeAt(worldPlan(worldRideById('welt-gracciano'), window.__vt.state.settings.ftp, (p, g, c) => speedForPower(p, g, window.__vt.state.settings.mass, c || window.__vt.state.settings.crr, window.__vt.state.settings.cw)).route, 3850) - window.__vt.state.wo.t)")
            page.wait_for_timeout(7000)
            q = page.evaluate('window.__vt.state.wo')
            shown = float(page.inner_text('#wvGrade').replace('−', '-'))
            check(f'Echte Strecke: am Berg zeigt die Anzeige die echte Steigung ({shown} %)', 7 < shown < 13 and abs(shown - q['real']['grade']) < 0.8)
            sent = page.evaluate('window.__vt.demoGrade')
            check(f'Echte Strecke: der Trainer bekommt die Steigung ({sent} %)', sent is not None and abs(sent - q['real']['grade'] * 90 / 85) < 1.5)
            check('Echte Strecke: vermessene Landschaft geladen', page.evaluate('window.__vt.world.geo') is True)
            check('Echte Strecke: Richtwert und Restdistanz', 'Richtwert' in page.inner_text('#wvTarget') and page.inner_text('#wvRemain').endswith('m'))
            page.screenshot(path=str(SHOTS / '36_gracciano_berg.png'))
            page.evaluate('window.__vt.addRideSeconds(1200, 170)')
            page.evaluate('window.__vt.fastForward(9000)')
            page.wait_for_selector('#summary:not([hidden])', timeout=60000)
            rec = page.evaluate("window.__vt.state.profile.world['welt-gracciano']")
            check('Echte Strecke: Stempel, aber keine Bestzeit nach Überspringen', rec['count'] == 1 and 'time' not in rec)
            page.click('#sumCloseBtn')

        # Zweite echte Strecke über das Spital, Nottola und Caggiole
        if page.locator('.w-card[data-id="welt-caggiole"]').count():
            page.click('.tabbar-btn[data-go="world"]')
            page.click('.w-card[data-id="welt-caggiole"]')
            page.wait_for_timeout(500)
            facts = page.inner_text('#wiFacts')
            check('Strecke über Caggiole: Startseite mit Kilometern und Höhenmetern', '7.5' in facts and '312' in facts and page.is_visible('#wiReal'))
            page.screenshot(path=str(SHOTS / '37_caggiole_start.png'))
            page.click('#wiRideBtn')
            page.wait_for_function('window.__vt.world && window.__vt.world.ready', timeout=120000)
            page.wait_for_timeout(4000)
            check('Strecke über Caggiole: vermessene Landschaft geladen', page.evaluate('window.__vt.world.geo') is True and abs(page.evaluate('window.__vt.state.wo.real.length') - 7490.7) < 1)
            page.evaluate("window.__vt.fastForward(worldTimeAt(worldPlan(worldRideById('welt-caggiole'), window.__vt.state.settings.ftp, (p, g, c) => speedForPower(p, g, window.__vt.state.settings.mass, c || window.__vt.state.settings.crr, window.__vt.state.settings.cw)).route, 4350) - window.__vt.state.wo.t)")
            page.wait_for_timeout(7000)
            q = page.evaluate('window.__vt.state.wo'); shown = float(page.inner_text('#wvGrade').replace('−', '-'))
            check(f'Strecke über Caggiole: Steigung im Steilstück ({shown} %)', 6 < shown < 11 and abs(shown - q['real']['grade']) < 0.8)
            page.screenshot(path=str(SHOTS / '38_caggiole_berg.png'))
            page.evaluate('window.__vt.addRideSeconds(1200, 170)')
            page.evaluate('window.__vt.fastForward(9000)')
            page.wait_for_selector('#summary:not([hidden])', timeout=60000)
            page.click('#sumCloseBtn')

        # Querformat
        page.set_viewport_size({'width': 852, 'height': 393})
        page.click('.tabbar-btn[data-go="ride"]')
        page.wait_for_timeout(500)
        page.screenshot(path=str(SHOTS / '12_quer.png'), full_page=False)

        page.click('#demoBtn')
        page.wait_for_timeout(500)
        browser.close()

        # Laptop: eigener Browser ohne Handy-Modus
        browser = p.chromium.launch(args=GL_ARGS)
        lap = browser.new_page(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, locale='de-CH')
        lap.on('pageerror', lambda e: errors.append(f'pageerror (Laptop): {e}'))
        lap.goto(url)
        lap.wait_for_timeout(1200)
        side = lap.locator('aside.side').bounding_box()
        main_box = lap.locator('main').bounding_box()
        check('Laptop: zwei Spalten (Werte links, Inhalt rechts)', side and main_box and side['x'] + side['width'] <= main_box['x'] + 5 and abs(side['y'] - main_box['y']) < 120)
        check('Laptop: Tastenhilfe sichtbar', lap.is_visible('.keys'))
        lap.click('#demoBtn')
        lap.wait_for_timeout(1500)
        bx = {k: lap.locator(sel).bounding_box() for k, sel in [('hm', '.ride-hm'), ('cad', '.live-cad'), ('pow', '#powerBox'), ('spd', '.live-spd'), ('km', '.ride-km'), ('time', '.ride-time')]}
        cx = lambda b: b['x'] + b['width'] / 2
        check('Laptop: Watt in der Mitte', abs(cx(bx['pow']) - 720) < 25)
        check('Laptop: Höhenmeter, Kadenz, Watt, Tempo, Distanz in einer Reihe', bx['hm']['x'] < bx['cad']['x'] < bx['pow']['x'] < bx['spd']['x'] < bx['km']['x'] and max(abs(b['y'] - bx['pow']['y']) for b in (bx['hm'], bx['cad'], bx['spd'], bx['km'])) < 5)
        check('Laptop: Fahrzeit über der Leistung', bx['time']['y'] + bx['time']['height'] <= bx['pow']['y'] + 2 and abs(cx(bx['time']) - 720) < 25)
        check('Laptop: Verlauf in der Seitenleiste', lap.is_visible('#trendChart'))
        lap.keyboard.press('ArrowUp'); lap.keyboard.press('Shift+ArrowUp')
        lap.wait_for_timeout(200)
        check('Laptop: Pfeiltasten ändern die Zielwatt (100 → 160)', lap.evaluate('window.__vt.state.targetWatt') == 160)
        lap.keyboard.press(' ')
        lap.wait_for_timeout(1200)
        check('Laptop: Leertaste startet ERG', lap.evaluate('window.__vt.state.mode') == 'erg')
        lap.keyboard.press(' ')
        lap.wait_for_timeout(800)
        check('Laptop: Leertaste stoppt den Widerstand', lap.evaluate('window.__vt.state.mode') is None)
        lap.wait_for_timeout(2500)
        check('Laptop: Zone zur Leistung angezeigt', 'Zone' in lap.inner_text('#powerZone'))
        lap.screenshot(path=str(SHOTS / '24_laptop_fahren.png'))
        lap.keyboard.press('3')
        lap.wait_for_timeout(600)
        lap.screenshot(path=str(SHOTS / '25_laptop_paesse.png'))
        lap.locator('.cl-card', has_text='Klausenpass').click()
        lap.wait_for_timeout(1000)
        lap.screenshot(path=str(SHOTS / '26_laptop_startseite.png'))
        lap.keyboard.press('Escape')
        lap.wait_for_timeout(300)
        check('Laptop: Escape schliesst die Startseite', lap.is_hidden('#climbIntro'))
        lap.locator('.cl-card', has_text='Furkapass').click()
        lap.wait_for_timeout(600)
        lap.click('#ciRideBtn')
        lap.wait_for_timeout(4000)
        lap.screenshot(path=str(SHOTS / '27_laptop_passfahrt.png'))
        lap.set_viewport_size({'width': 1280, 'height': 720})
        lap.wait_for_timeout(500)
        lap.screenshot(path=str(SHOTS / '28_laptop_klein.png'))
        lap.click('.tabbar-btn[data-go="settings"]')
        if not lap.is_visible('#log'):
            lap.click('.debug summary')
        lap.wait_for_timeout(300)
        check('Offline-Modus (Service Worker) registriert', 'Offline-Modus bereit' in lap.inner_text('#log'))
        mf = lap.evaluate("fetch('manifest.webmanifest').then(r => r.json()).then(j => j.name)")
        check('App-Manifest vorhanden', mf == ('Velotrainer' if MAIN else 'Velotrainer Beta'))
        # Abgebrochene Fahrt (Seite geschlossen) wird beim nächsten Start gerettet
        lap.click('#demoBtn')
        lap.wait_for_timeout(500)
        before = lap.evaluate('window.__vt.state.profile.rides')
        lap.evaluate('''() => { const tr = trackNew(Date.now() - 200000); for (let t = 0; t < 180; t++) trackPush(tr, { t, power: 150, cadence: 85, speed: 30, dist: t * 8.3 });
          return rideDbPut({ id: 'draft', rideId: 'r123', start: tr.start, name: 'Freie Fahrt', ftp: 200, mass: 90, track: tr,
            counters: { id: 'r123', seconds: 180, kJ: 27, km: 1.5, maxPower: 150, steepSeconds: 0, cadence95Seconds: 0, startHour: 10, avgPower: 150 } }); }''')
        lap.reload()
        lap.wait_for_timeout(1500)
        after = lap.evaluate('window.__vt.state.profile.rides')
        saved = lap.evaluate("rideDbGet('r123').then(r => Boolean(r && r.recovered))")
        check(f'Abgebrochene Fahrt gerettet ({before} → {after} Fahrten)', after == before + 1 and saved)
        browser.close()
    httpd.shutdown()

    for e in errors:
        print('FEHLER im Browser:', e)
    failed = [n for n, ok in checks if not ok]
    print(f'\n{len(checks) - len(failed)} von {len(checks)} Prüfungen bestanden, {len(errors)} Browser-Fehler.')
    sys.exit(1 if failed or errors else 0)


if __name__ == '__main__':
    main()
