"""Browser-Test der Beta im Demo-Modus (Handy-Grösse, headless Chrome).

Start (im Repo-Ordner):  python3 tests/browser_test.py
Startet selbst einen lokalen Webserver und legt Screenshots in tests/screens/ ab.
"""
import http.server
import pathlib
import socketserver
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'tests' / 'screens'
SHOTS.mkdir(exist_ok=True)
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
    url = f'http://127.0.0.1:{httpd.server_address[1]}/beta/'
    errors = []
    checks = []

    def check(name, ok):
        checks.append((name, bool(ok)))
        print(('✓ ' if ok else '✗ ') + name)

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 393, 'height': 852}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale='de-CH')
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' and 'fonts.g' not in m.text else None)
        page.goto(url)
        page.wait_for_timeout(800)
        check('Version 8 angezeigt', page.inner_text('#appVersion') == '8')
        check('keine Cache-Warnung', page.is_hidden('#versionWarning'))
        page.screenshot(path=str(SHOTS / '01_start.png'), full_page=True)

        # Demo starten
        page.click('#demoBtn')
        page.wait_for_timeout(2500)
        check('Demo liefert Leistung', page.inner_text('#power') not in ('--', '0'))
        check('Fahrt läuft', page.is_visible('#rideBar'))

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
        page.click('#sumCloseBtn')

        # Erfolge
        page.click('.tabbar-btn[data-go="progress"]')
        page.wait_for_timeout(400)
        check('Erfolge zeigen 1 Fahrt', 'Fahrten' in page.inner_text('#totals'))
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
        page.locator('.cl-card', has_text='Klausenpass').locator('.js-ride').click()
        page.wait_for_timeout(4500)
        cl = page.evaluate('window.__vt.climb')
        check('Pass-Fahrt Klausen läuft', cl and cl['id'] == 'klausen-linthal' and cl['dist'] > 0 and page.evaluate('window.__vt.state.mode') == 'climb')
        page.screenshot(path=str(SHOTS / '15_klausen_start.png'), full_page=False)
        page.evaluate('window.__vt.climbJump(10200)')
        page.wait_for_timeout(2500)
        g = page.evaluate('window.__vt.climb.grade')
        check(f'Urnerboden flach ({g:.1f} %)', g < 3)
        page.screenshot(path=str(SHOTS / '16_urnerboden.png'), full_page=False)
        page.evaluate('window.__vt.climbJump(4200)')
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
        page.evaluate('window.__vt.climbJump(30000)')
        page.wait_for_timeout(2500)
        sum_text = page.inner_text('#summary') if page.is_visible('#summary') else ''
        check('Klausenpass bezwungen mit Zeit', 'Klausenpass bezwungen' in sum_text and 'Deine erste Zeit' in sum_text)
        check('Abzeichen «Passhöhe!»', 'Passhöhe!' in sum_text)
        page.screenshot(path=str(SHOTS / '18_pass_geschafft.png'), full_page=False)
        page.click('#sumCloseBtn')

        # GPX: eigene Strecke und echtes Profil für einen Pass
        page.click('.tabbar-btn[data-go="climbs"]')
        page.set_input_files('#gpxNewInput', files=[{'name': 'hausberg.gpx', 'mimeType': 'application/gpx+xml', 'buffer': make_gpx('Hausberg').encode()}])
        page.wait_for_timeout(500)
        check('Eigene GPX-Strecke hinzugefügt', 'hinzugefügt' in page.inner_text('#gpxMsg') and page.locator('.cl-card', has_text='Hausberg').count() == 1)
        with page.expect_file_chooser() as fc:
            page.locator('.cl-card', has_text='Brünigpass').locator('.js-gpx').click()
        fc.value.set_files(files=[{'name': 'bruenig.gpx', 'mimeType': 'application/gpx+xml', 'buffer': make_gpx('Brünig echt', n=300).encode()}])
        page.wait_for_timeout(500)
        check('Echtes Profil beim Brünig', 'Echtes Profil' in page.locator('.cl-card', has_text='Brünigpass').inner_text())
        page.screenshot(path=str(SHOTS / '19_gpx.png'), full_page=False)
        page.locator('.cl-card', has_text='Hausberg').locator('.js-ride').click()
        page.wait_for_timeout(3000)
        check('Karte der GPX-Strecke sichtbar', page.is_visible('#climbMap'))
        page.screenshot(path=str(SHOTS / '20_gpx_fahrt.png'), full_page=True)
        page.click('#clEndBtn'); page.click('#clEndBtn')
        page.wait_for_timeout(800)
        if page.is_visible('#summary'):
            page.click('#sumCloseBtn')

        # Querformat
        page.set_viewport_size({'width': 852, 'height': 393})
        page.click('.tabbar-btn[data-go="ride"]')
        page.wait_for_timeout(500)
        page.screenshot(path=str(SHOTS / '12_quer.png'), full_page=False)

        # Desktop
        page.set_viewport_size({'width': 1280, 'height': 900})
        page.wait_for_timeout(300)
        page.screenshot(path=str(SHOTS / '13_desktop.png'), full_page=False)
        page.click('#demoBtn')
        page.wait_for_timeout(500)
        browser.close()
    httpd.shutdown()

    for e in errors:
        print('FEHLER im Browser:', e)
    failed = [n for n, ok in checks if not ok]
    print(f'\n{len(checks) - len(failed)} von {len(checks)} Prüfungen bestanden, {len(errors)} Browser-Fehler.')
    sys.exit(1 if failed or errors else 0)


if __name__ == '__main__':
    main()
