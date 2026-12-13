'use strict';

// Muss bei jeder Änderung erhöht werden – gleiche Nummer wie ?v= in index.html
const APP_VERSION = 4;

// ---------------------------------------------------------------------------
// FTMS-Konstanten
// ---------------------------------------------------------------------------
const FTMS_SERVICE = 0x1826;           // Fitness Machine Service
const CYCLING_POWER_SERVICE = 0x1818;  // Cycling Power Service (für später)
const INDOOR_BIKE_DATA = 0x2ad2;       // Indoor Bike Data (notify)

const LOG_MAX_LINES = 200;

// ---------------------------------------------------------------------------
// Parser: Indoor Bike Data (FTMS-Spezifikation, Kap. 4.9)
//
// Gibt nur die Felder zurück, die in DIESEM Paket enthalten sind. Der Trainer
// kann die Daten auf mehrere Pakete verteilen (More-Data-Bit); jedes Paket
// wird einzeln ausgewertet, fehlende Felder bleiben undefined.
// ---------------------------------------------------------------------------
function parseIndoorBikeData(dataView) {
  const result = {};
  let offset = 0;

  const need = (n) => {
    if (offset + n > dataView.byteLength) {
      throw new Error(`Paket zu kurz: brauche ${n} Byte ab Offset ${offset}, Länge ${dataView.byteLength}`);
    }
  };
  const u8  = () => { need(1); const v = dataView.getUint8(offset); offset += 1; return v; };
  const u16 = () => { need(2); const v = dataView.getUint16(offset, true); offset += 2; return v; };
  const s16 = () => { need(2); const v = dataView.getInt16(offset, true); offset += 2; return v; };
  const u24 = () => { need(3); const v = dataView.getUint16(offset, true) | (dataView.getUint8(offset + 2) << 16); offset += 3; return v; };

  const flags = u16();
  result.flags = flags;

  // Bit 0 "More Data" ist invertiert: 0 => Instantaneous Speed vorhanden
  if ((flags & 0x0001) === 0) result.speed = u16() * 0.01;          // km/h
  if (flags & 0x0002) result.avgSpeed = u16() * 0.01;               // km/h
  if (flags & 0x0004) result.cadence = u16() * 0.5;                 // 1/min
  if (flags & 0x0008) result.avgCadence = u16() * 0.5;              // 1/min
  if (flags & 0x0010) result.totalDistance = u24();                 // m
  if (flags & 0x0020) result.resistanceLevel = s16();               // einheitslos
  if (flags & 0x0040) result.power = s16();                         // W
  if (flags & 0x0080) result.avgPower = s16();                      // W
  if (flags & 0x0100) {                                             // Expended Energy
    result.totalEnergy = u16();                                     // kcal
    result.energyPerHour = u16();                                   // kcal/h
    result.energyPerMinute = u8();                                  // kcal/min
  }
  if (flags & 0x0200) result.heartRate = u8();                      // bpm
  if (flags & 0x0400) result.metabolicEquivalent = u8() * 0.1;      // MET
  if (flags & 0x0800) result.elapsedTime = u16();                   // s
  if (flags & 0x1000) result.remainingTime = u16();                 // s

  if (offset !== dataView.byteLength) {
    result.trailingBytes = dataView.byteLength - offset;
  }
  return result;
}

// Feste Nachkommastellen je Feld (nach Auflösung laut FTMS), damit das Log
// einheitlich ist: speed=19.00 statt speed=19, cadence=46.0 statt cadence=46.
const LOG_DECIMALS = {
  speed: 2, avgSpeed: 2,          // 0.01 km/h
  cadence: 1, avgCadence: 1,      // 0.5 1/min
  metabolicEquivalent: 1,         // 0.1 MET
};

function formatLogValue(key, value) {
  const decimals = LOG_DECIMALS[key];
  return decimals !== undefined && typeof value === 'number' ? value.toFixed(decimals) : String(value);
}

function toHex(dataView) {
  const parts = [];
  for (let i = 0; i < dataView.byteLength; i++) {
    parts.push(dataView.getUint8(i).toString(16).padStart(2, '0'));
  }
  return parts.join(' ');
}

// Für Tests unter Node (im Browser ohne Wirkung)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseIndoorBikeData, toHex, formatLogValue };
}

// ---------------------------------------------------------------------------
// UI und Bluetooth (nur im Browser)
// ---------------------------------------------------------------------------
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const ui = {
    status: $('status'),
    connectBtn: $('connectBtn'),
    disconnectBtn: $('disconnectBtn'),
    power: $('power'),
    cadence: $('cadence'),
    speed: $('speed'),
    log: $('log'),
    deviceInfo: $('deviceInfo'),
    clearLogBtn: $('clearLogBtn'),
    copyLogBtn: $('copyLogBtn'),
    shareLogBtn: $('shareLogBtn'),
    unsupported: $('unsupported'),
  };

  let device = null;
  let characteristic = null;
  let userDisconnect = false;

  function setStatus(text, kind) {
    ui.status.textContent = text;
    ui.status.className = `status status-${kind}`;
  }

  function setButtons(connected) {
    ui.connectBtn.disabled = connected;
    ui.disconnectBtn.disabled = !connected;
  }

  function resetMetrics() {
    ui.power.textContent = '--';
    ui.cadence.textContent = '--';
    ui.speed.textContent = '--';
  }

  // Uhrzeit mit Millisekunden, damit man aufgeteilte Pakete zeitlich zuordnen kann
  function timestamp() {
    const d = new Date();
    const pad = (n, l = 2) => String(n).padStart(l, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  }

  function log(msg) {
    const time = timestamp();
    const lines = ui.log.textContent ? ui.log.textContent.split('\n') : [];
    lines.push(`${time}  ${msg}`);
    if (lines.length > LOG_MAX_LINES) lines.splice(0, lines.length - LOG_MAX_LINES);
    ui.log.textContent = lines.join('\n');
    ui.log.scrollTop = ui.log.scrollHeight;
  }

  function onIndoorBikeData(event) {
    const dv = event.target.value;
    const hex = toHex(dv);
    try {
      const d = parseIndoorBikeData(dv);
      // Nur Felder aktualisieren, die in diesem Paket enthalten sind
      if (d.power !== undefined) ui.power.textContent = String(d.power);
      if (d.cadence !== undefined) ui.cadence.textContent = String(Math.round(d.cadence));
      if (d.speed !== undefined) ui.speed.textContent = d.speed.toFixed(1);

      const fields = Object.entries(d)
        .filter(([k]) => k !== 'flags')
        .map(([k, v]) => `${k}=${formatLogValue(k, v)}`)
        .join(' ');
      log(`${hex}  | flags=0x${d.flags.toString(16).padStart(4, '0')} ${fields}`);
    } catch (err) {
      log(`${hex}  | FEHLER: ${err.message}`);
    }
  }

  function onDisconnected() {
    log(userDisconnect ? 'Verbindung getrennt.' : 'Verbindung abgebrochen!');
    if (characteristic) {
      characteristic.removeEventListener('characteristicvaluechanged', onIndoorBikeData);
      characteristic = null;
    }
    setStatus(userDisconnect ? 'Nicht verbunden' : 'Verbindung abgebrochen', userDisconnect ? 'disconnected' : 'error');
    setButtons(false);
    resetMetrics();
    userDisconnect = false;
  }

  async function connect() {
    if (device) {
      device.removeEventListener('gattserverdisconnected', onDisconnected);
    }
    try {
      setStatus('Suche Gerät …', 'connecting');
      ui.connectBtn.disabled = true;

      device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [FTMS_SERVICE] }],
        optionalServices: [CYCLING_POWER_SERVICE],
      });
      device.addEventListener('gattserverdisconnected', onDisconnected);
      ui.deviceInfo.textContent = `Gerät: ${device.name || '(ohne Namen)'}  ·  ID: ${device.id}`;
      log(`Gerät gewählt: ${device.name}`);

      setStatus('Verbinde …', 'connecting');
      const server = await device.gatt.connect();
      log('GATT verbunden.');

      const service = await server.getPrimaryService(FTMS_SERVICE);
      characteristic = await service.getCharacteristic(INDOOR_BIKE_DATA);
      characteristic.addEventListener('characteristicvaluechanged', onIndoorBikeData);
      await characteristic.startNotifications();
      log('Indoor Bike Data: Notifications aktiv.');

      setStatus(`Verbunden: ${device.name || 'Trainer'}`, 'connected');
      setButtons(true);
    } catch (err) {
      if (err.name === 'NotFoundError') {
        // Benutzer hat den Auswahldialog abgebrochen
        log('Geräteauswahl abgebrochen.');
        setStatus('Nicht verbunden', 'disconnected');
      } else {
        log(`FEHLER beim Verbinden: ${err.name}: ${err.message}`);
        setStatus('Fehler', 'error');
      }
      if (device && device.gatt.connected) {
        userDisconnect = true;
        device.gatt.disconnect();
      }
      setButtons(false);
    }
  }

  async function disconnect() {
    if (!device || !device.gatt.connected) return;
    userDisconnect = true;
    try {
      if (characteristic) await characteristic.stopNotifications();
    } catch (err) {
      log(`stopNotifications fehlgeschlagen: ${err.message}`);
    }
    device.gatt.disconnect(); // löst gattserverdisconnected -> onDisconnected aus
  }

  // --- Log kopieren / teilen ----------------------------------------------

  function logText() {
    const header = [
      `Velotrainer Debug-Log (Version ${APP_VERSION})`,
      `Erstellt: ${new Date().toLocaleString('de-DE')}`,
      `Gerät: ${device ? (device.name || '(ohne Namen)') : '-'}`,
      `Browser: ${navigator.userAgent}`,
      '',
    ];
    return header.join('\n') + (ui.log.textContent || '(Log ist leer)');
  }

  // Kurze Rückmeldung direkt auf dem Knopf
  function flashButton(btn, text) {
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = text;
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1500);
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    // Fallback für ältere Browser
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (!ok) throw new Error('Kopieren nicht möglich');
  }

  async function copyLog() {
    try {
      await copyToClipboard(logText());
      flashButton(ui.copyLogBtn, 'Kopiert ✓');
    } catch (err) {
      flashButton(ui.copyLogBtn, 'Fehler');
      log(`Kopieren fehlgeschlagen: ${err.message}`);
    }
  }

  async function shareLog() {
    const text = logText();
    const data = { title: 'Velotrainer Debug-Log', text };
    if (!navigator.share || (navigator.canShare && !navigator.canShare(data))) {
      // Kein Teilen-Menü (z. B. Desktop-Chrome): ersatzweise kopieren
      try {
        await copyToClipboard(text);
        flashButton(ui.shareLogBtn, 'Kein Teilen – kopiert');
      } catch (err) {
        flashButton(ui.shareLogBtn, 'Nicht möglich');
      }
      return;
    }
    try {
      await navigator.share(data);
    } catch (err) {
      if (err.name !== 'AbortError') { // AbortError = Benutzer hat abgebrochen
        log(`Teilen fehlgeschlagen: ${err.name}: ${err.message}`);
        flashButton(ui.shareLogBtn, 'Fehler');
      }
    }
  }

  // Version anzeigen. Die Nummer kommt aus der geladenen app.js; weicht sie von
  // ?v= in index.html ab, ist noch eine alte Datei im Cache.
  function showVersion() {
    $('appVersion').textContent = String(APP_VERSION);
    const script = document.querySelector('script[src*="app.js"]');
    const htmlVersion = script && new URL(script.src).searchParams.get('v');
    if (htmlVersion && htmlVersion !== String(APP_VERSION)) {
      const warn = $('versionWarning');
      warn.textContent = `Achtung: Seite erwartet Version ${htmlVersion}, geladen ist app.js Version ${APP_VERSION}. Seite neu laden.`;
      warn.hidden = false;
    }
  }

  // Init
  showVersion();
  log(`Velotrainer Version ${APP_VERSION} gestartet.`);
  if (!navigator.bluetooth) {
    ui.unsupported.hidden = false;
    ui.connectBtn.disabled = true;
    setStatus('Kein Web Bluetooth', 'error');
  }
  ui.connectBtn.addEventListener('click', connect);
  ui.disconnectBtn.addEventListener('click', disconnect);
  ui.clearLogBtn.addEventListener('click', () => { ui.log.textContent = ''; });
  ui.copyLogBtn.addEventListener('click', copyLog);
  ui.shareLogBtn.addEventListener('click', shareLog);
  window.addEventListener('beforeunload', () => {
    if (device && device.gatt.connected) {
      userDisconnect = true;
      device.gatt.disconnect();
    }
  });
}
