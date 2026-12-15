/* =====================================================================
   WORLD — Pandora's senses and media tools.
   senses  : camera (photo, clip, watch), microphone (record, level), location, every phone sensor
             (accelerometer, gyroscope, magnetometer/EMF, light, pressure, proximity, steps…), battery, Wi-Fi, device facts
   look    : she opens an image (or frames of a video) from the vault and sees it, without you sharing it each time
   litert  : LiteRT.js — load any .tflite model from the vault and run it on the phone
   Hands-free voice: Talk button — she listens, answers aloud, listens again.
   Everything works through the Android bridge when it is there and through the browser APIs otherwise.
   The LiteRT runtime is loaded on first use from the app's assets (or the jsDelivr CDN in a plain browser).
   ===================================================================== */
const WRL = { lrt: null, models: new Map(), ff: null, ffP: null, lrtP: null, log: [] };
const NA = () => window.NetrunnerAndroid;
const naHas = f => typeof NA()?.[f] === 'function';
const naJson = (f, ...a) => { try { return JSON.parse(NA()[f](...a)); } catch (e) { return { error: String(e.message || e) }; } };
const wSleep = ms => new Promise(r => setTimeout(r, ms));
const wStamp = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const wRound = (x, n = 3) => (typeof x === 'number' && isFinite(x) ? +x.toFixed(n) : x);

/* ---------- permissions ---------- */
const W_PERM = { camera: 'android.permission.CAMERA', mic: 'android.permission.RECORD_AUDIO', location: 'android.permission.ACCESS_FINE_LOCATION', activity: 'android.permission.ACTIVITY_RECOGNITION' };
async function worldPerm(kind) {
  const perm = W_PERM[kind]; if (!perm || !naHas('requestPerms')) return true;
  const st = naJson('permStatus', perm); if (st[perm]) return true;
  return await new Promise(res => {
    const t = setTimeout(() => res(false), 90000);
    window.__jadePerms = s => { clearTimeout(t); res(!!s[perm]); };
    try { NA().requestPerms(perm); } catch { clearTimeout(t); res(false); }
  });
}
const sensesAllowed = () => { if (S.sensesOn === false) throw new Error('Senses are turned off in Config → App → Voice & senses'); };

/* ---------- assets: the app's own files on Android, the CDN in a browser ---------- */
const W_CDN = { 'litert/': 'https://cdn.jsdelivr.net/npm/@litertjs/core@2.5.3/wasm/' };
function worldAssetUrl(name) {
  const base = window.__JADE_ASSETS ?? (naHas('notify') ? 'file:///android_asset/' : '');
  if (base) return base + name;
  for (const k of Object.keys(W_CDN)) if (name.startsWith(k)) return W_CDN[k] + name.slice(k.length);
  return name;
}
function wXhr(url, type) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = type;
    x.onload = () => ((x.status === 0 || (x.status >= 200 && x.status < 300)) && x.response ? resolve(x.response) : reject(new Error(`could not read ${url} (${x.status})`)));
    x.onerror = () => reject(new Error(`could not read ${url}`)); x.send();
  });
}
const wBlobUrl = (data, type) => URL.createObjectURL(new Blob([data], { type }));
function wRunScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = src; s.onload = () => resolve(); s.onerror = () => reject(new Error('could not load ' + src.slice(0, 80)));
    document.head.appendChild(s);
  });
}

/* ---------- device facts, battery, Wi-Fi, location ---------- */
async function senseDevice() {
  const n = navigator, c = n.connection || {}; const out = {
    time: new Date().toString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, language: n.language, online: n.onLine,
    platform: n.userAgentData?.platform || n.platform, userAgent: n.userAgent, cpuThreads: n.hardwareConcurrency, memoryGB: n.deviceMemory,
    screen: { width: screen.width, height: screen.height, pixelRatio: window.devicePixelRatio, orientation: screen.orientation?.type },
    network: c.effectiveType ? { type: c.type, effective: c.effectiveType, downlinkMbps: c.downlink, rttMs: c.rtt, saveData: c.saveData } : undefined,
    android: naHas('notify') || undefined,
  };
  try { const e = await navigator.storage?.estimate?.(); if (e) out.storageMB = { used: Math.round(e.usage / 1048576), quota: Math.round(e.quota / 1048576) }; } catch {}
  return out;
}
async function senseBattery() {
  if (naHas('battery')) return naJson('battery');
  try { const b = await navigator.getBattery(); return { percent: Math.round(b.level * 100), status: b.charging ? 'charging' : 'discharging', power: b.charging ? 'plugged in' : 'battery' }; }
  catch { return { error: 'battery information is not available here' }; }
}
async function senseWifi() {
  if (!naHas('wifi')) { const c = navigator.connection; return c ? { note: 'only the browser view of the network is available', type: c.type, effective: c.effectiveType, downlinkMbps: c.downlink, rttMs: c.rtt } : { error: 'Wi-Fi details need the Android app' }; }
  if (!(await worldPerm('location'))) { const r = naJson('wifi'); r.note = 'the network name stays hidden until location access is allowed'; return r; }
  const r = naJson('wifi'); if (typeof r.rssi === 'number') r.signalQuality = r.rssi >= -50 ? 'excellent' : r.rssi >= -60 ? 'good' : r.rssi >= -70 ? 'fair' : 'weak';
  return r;
}
async function senseLocation({ timeout = 20 } = {}) {
  if (!(await worldPerm('location'))) throw new Error('location permission was not given');
  if (!navigator.geolocation) throw new Error('this device has no location service');
  const p = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, e => rej(new Error(e.message || 'location unavailable')), { enableHighAccuracy: true, timeout: timeout * 1000, maximumAge: 5000 }));
  const c = p.coords; return { latitude: wRound(c.latitude, 6), longitude: wRound(c.longitude, 6), accuracyM: wRound(c.accuracy, 1), altitudeM: wRound(c.altitude, 1), speedMps: wRound(c.speed, 2), headingDeg: wRound(c.heading, 1), time: new Date(p.timestamp).toString() };
}

/* ---------- motion and environment sensors ---------- */
const W_WEB_SENSORS = { accelerometer: 'Accelerometer', gyroscope: 'Gyroscope', magnetometer: 'Magnetometer', 'ambient-light': 'AmbientLightSensor', gravity: 'GravitySensor', 'linear-acceleration': 'LinearAccelerationSensor', 'absolute-orientation': 'AbsoluteOrientationSensor' };
const W_NEEDS_ACTIVITY = /step|activity|significant|stationary|motion_detect/i;
async function senseList() {
  const out = { android: [], browser: [] };
  if (naHas('sensorList')) { const l = naJson('sensorList'); if (Array.isArray(l)) out.android = l.map(s => ({ key: s.key, name: s.name, vendor: s.vendor, range: s.range, resolution: s.resolution })); else out.androidError = l.error; }
  for (const [k, cls] of Object.entries(W_WEB_SENSORS)) if (typeof window[cls] === 'function') out.browser.push(k);
  if (window.DeviceMotionEvent) out.browser.push('devicemotion'); if (window.DeviceOrientationEvent) out.browser.push('deviceorientation');
  out.other = ['battery', 'wifi', 'location', 'device', 'camera_snap', 'camera_watch', 'camera_clip', 'mic_record', 'mic_level'];
  out.note = 'EMF is the magnetic_field sensor (µT). read it with sensor:"magnetic_field".';
  return out;
}
function wStats(samples) {
  if (!samples.length) return { samples: 0 };
  const dims = Math.max(...samples.map(s => s.length)); const out = { samples: samples.length, axes: [] };
  for (let i = 0; i < dims; i++) {
    const v = samples.map(s => s[i]).filter(x => typeof x === 'number'); if (!v.length) continue;
    const mean = v.reduce((a, b) => a + b, 0) / v.length; out.axes.push({ axis: 'xyz'[i] || i, last: wRound(v[v.length - 1], 4), mean: wRound(mean, 4), min: wRound(Math.min(...v), 4), max: wRound(Math.max(...v), 4), std: wRound(Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length), 4) });
  }
  return out;
}
async function senseRead({ sensor, seconds = 1, hz = 10, raw = false }) {
  sensor = String(sensor || '').trim(); if (!sensor) throw new Error('sensor is required (see action:"list")');
  seconds = Math.max(0.2, Math.min(60, +seconds || 1)); hz = Math.max(1, Math.min(100, +hz || 10));
  const period = Math.round(1000 / hz); const samples = [];
  const done = (extra = {}) => ({ sensor, durationS: seconds, ...wStats(samples), ...(raw ? { values: samples.slice(0, 200).map(s => s.map(x => wRound(x, 4))) } : {}), ...extra });
  const names = naHas('sensorList') ? (naJson('sensorList') || []).map(s => s.key) : [];
  if (names.includes(sensor)) {
    if (W_NEEDS_ACTIVITY.test(sensor) && !(await worldPerm('activity'))) throw new Error('the activity-recognition permission was not given');
    const st = naJson('sensorStart', sensor, period); if (st.error) throw new Error(st.error);
    let acc = null;
    try { const end = Date.now() + seconds * 1000; while (Date.now() < end) { await wSleep(period); const r = naJson('sensorRead', sensor); if (r.values) { samples.push(r.values); acc = r.accuracy; } } }
    finally { naJson('sensorStop', sensor); }
    return done({ accuracy: acc });
  }
  const cls = W_WEB_SENSORS[sensor];
  if (cls && typeof window[cls] === 'function') {
    const s = new window[cls]({ frequency: hz }); await new Promise((res, rej) => { s.onreading = () => samples.push([s.x ?? s.illuminance, s.y, s.z].filter(v => v !== undefined)); s.onerror = e => rej(new Error(e.error?.message || 'sensor error')); s.start(); setTimeout(res, seconds * 1000); });
    s.stop(); return done();
  }
  if (sensor === 'devicemotion' || sensor === 'deviceorientation') {
    const ev = sensor; const h = e => samples.push(ev === 'devicemotion' ? [e.accelerationIncludingGravity?.x, e.accelerationIncludingGravity?.y, e.accelerationIncludingGravity?.z, e.rotationRate?.alpha, e.rotationRate?.beta, e.rotationRate?.gamma] : [e.alpha, e.beta, e.gamma]);
    window.addEventListener(ev, h); await wSleep(seconds * 1000); window.removeEventListener(ev, h); return done();
  }
  throw new Error(`no sensor called "${sensor}" here. Ask for action:"list". Sensors on this phone: ${names.join(', ') || 'none through the app'}`);
}

