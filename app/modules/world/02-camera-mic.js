/* ---------- camera and microphone ---------- */
async function wSave(bytes, dir, name, reuse = false) {
  let p = `${dir}/${name}`, i = 2; const m = /^(.*?)(\.[^.]+)?$/.exec(name);
  while (vfs.exists(p)) { if (reuse && wSameBytes(p, bytes)) return p; p = `${dir}/${m[1]}-${i++}${m[2] || ''}`; }
  vfs.write(p, bytes, { mkdirs: true }); return p;
}
// a download of a file that is already in the vault, byte for byte, reuses it instead of saving another copy
function wSameBytes(p, bytes) {
  try { const n = vfs.nodes.get(p); if (!n || n.dir || fsize(n) !== bytes.length) return false; const d = n.data; if (!d || d.length !== bytes.length) return false; for (let i = 0; i < d.length; i++) if (d[i] !== bytes[i]) return false; return true; } catch { return false; }
}
/* A model file must be a model: a download that failed quietly (an XML or HTML error page, a JSON error, a git-LFS
   pointer) is caught here, with what it actually is, instead of the runtime's "Failed to load model from buffer". */
function wModelCheck(bytes, kind, where) {
  const n = bytes?.length || 0; const what = (m) => `${where} is not a ${kind === 'tflite' ? '.tflite' : '.onnx'} model: ${m}`;
  if (n < 16) throw new Error(what(n ? `it is only ${n} bytes` : 'it is empty'));
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.min(n, 400)));
  const snip = () => JSON.stringify(head.replace(/\s+/g, ' ').trim().slice(0, 160));
  const t = /[\x00-\x08\x0e-\x1f]/.test(head.slice(0, 64)) ? '' : head.replace(/^\uFEFF/, '').trimStart();   // binary models fail this, text answers pass
  if (/^version https:\/\/git-lfs/i.test(t)) throw new Error(what('it is a git-LFS pointer file, not the model itself (download the file\'s "resolve" or raw link instead) ' + snip()));
  if (/^<\?xml|^<!doctype|^<html|^<error|^<[a-z]/i.test(t)) throw new Error(what(`it is an ${/^<\?xml|^<error/i.test(t) ? 'XML' : 'HTML'} page (${n} bytes), usually a server's error answer: ` + snip()));
  if (/^[{[]\s*["{[\]]/.test(t)) throw new Error(what('it is a JSON text, usually an error answer: ' + snip()));
  if (kind === 'tflite' && String.fromCharCode(...bytes.subarray(4, 8)) !== 'TFL3') throw new Error(what(`bytes 4 to 8 should be "TFL3" and are ${JSON.stringify(String.fromCharCode(...bytes.subarray(4, 8)))} (${n} bytes)`));
}
async function wModelFetch(url, kind) {
  const r = await fetch(url); if (!r.ok) throw new Error(`download failed (${r.status})`);
  const bytes = new Uint8Array(await r.arrayBuffer()); wModelCheck(bytes, kind, 'the download from ' + url.split('?')[0]);
  const fn = decodeURIComponent(url.split('?')[0].split('/').pop() || 'model.' + kind); const ext = new RegExp('\\.' + kind + '$', 'i');
  return { bytes, name: await wSave(bytes, '/models', ext.test(fn) ? fn : fn + '.' + kind, true) };
}
async function openCamera({ facing = 'back', width = 1280, audio = false } = {}) {
  sensesAllowed(); if (!navigator.mediaDevices?.getUserMedia) throw new Error('this view cannot reach the camera');
  if (!(await worldPerm('camera'))) throw new Error('camera permission was not given');
  if (audio && !(await worldPerm('mic'))) throw new Error('microphone permission was not given');
  const mode = /front|user|selfie/i.test(facing) ? 'user' : 'environment';
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: mode }, width: { ideal: width } }, audio });
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream; v.style.cssText = 'position:fixed;left:-9999px;width:2px;height:2px';
  document.body.appendChild(v); await v.play().catch(() => {});
  for (let i = 0; i < 40 && !v.videoWidth; i++) await wSleep(100);
  if (!v.videoWidth) { stream.getTracks().forEach(t => t.stop()); v.remove(); throw new Error('the camera produced no picture'); }
  return { stream, video: v, close() { stream.getTracks().forEach(t => t.stop()); v.remove(); } };
}
async function camFrame(cam, maxPx = 1280, q = 0.85) {
  const v = cam.video; const k = Math.min(1, maxPx / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); return new Uint8Array(await blob.arrayBuffer());
}
async function cameraSnap(a = {}) {
  const cam = await openCamera(a); try { await wSleep(500); const bytes = await camFrame(cam); const p = await wSave(bytes, '/attachments/camera', `photo-${wStamp()}.jpg`); if (a.look !== false) await lookQueuePath(p, 'camera'); return { saved: p, width: cam.video.videoWidth, height: cam.video.videoHeight, shown: a.look !== false }; }
  finally { cam.close(); }
}
async function cameraWatch(a = {}) {
  const seconds = Math.max(1, Math.min(60, +a.seconds || 6)); const every = Math.max(1, Math.min(30, +a.every || 2)); const maxN = Math.max(1, Math.min(8, +a.frames || 4));
  const cam = await openCamera(a); const saved = [];
  try { await wSleep(500); const n = Math.min(maxN, Math.floor(seconds / every) + 1); for (let i = 0; i < n; i++) { if (i) await wSleep(every * 1000); const bytes = await camFrame(cam, 960, 0.8); const p = await wSave(bytes, '/attachments/camera', `watch-${wStamp()}-${i + 1}.jpg`); saved.push(p); if (a.look !== false) await lookQueuePath(p, `camera frame ${i + 1}/${n}`); } }
  finally { cam.close(); }
  return { frames: saved, everyS: every, shown: a.look !== false };
}
async function recordStream(stream, seconds, mime, kind) {
  const types = mime.filter(t => window.MediaRecorder?.isTypeSupported?.(t)); const rec = new MediaRecorder(stream, types[0] ? { mimeType: types[0] } : undefined);
  const chunks = []; rec.ondataavailable = e => e.data?.size && chunks.push(e.data);
  const stopped = new Promise(r => { rec.onstop = r; }); rec.start(1000); await wSleep(seconds * 1000); rec.state !== 'inactive' && rec.stop(); await stopped;
  const type = rec.mimeType || types[0] || ''; const blob = new Blob(chunks, { type }); const ext = /mp4/.test(type) ? 'mp4' : /ogg/.test(type) ? 'ogg' : 'webm';
  return { bytes: new Uint8Array(await blob.arrayBuffer()), ext, type };
}
async function cameraClip(a = {}) {
  const seconds = Math.max(1, Math.min(60, +a.seconds || 5)); const cam = await openCamera({ ...a, audio: a.audio !== false && !!a.audio });
  try { const r = await recordStream(cam.stream, seconds, ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'], 'video'); const p = await wSave(r.bytes, '/attachments/camera', `clip-${wStamp()}.${r.ext}`); return { saved: p, seconds, sizeKB: Math.round(r.bytes.length / 1024), note: 'use look with this path to see frames of it' }; }
  finally { cam.close(); }
}
async function micStream() {
  sensesAllowed(); if (!navigator.mediaDevices?.getUserMedia) throw new Error('this view cannot reach the microphone');
  if (!(await worldPerm('mic'))) throw new Error('microphone permission was not given');
  return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
}
async function micRecord({ seconds = 5 } = {}) {
  seconds = Math.max(1, Math.min(300, +seconds || 5)); const st = await micStream();
  try { const r = await recordStream(st, seconds, ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'], 'audio'); const p = await wSave(r.bytes, '/attachments/audio', `rec-${wStamp()}.${r.ext}`); return { saved: p, seconds, sizeKB: Math.round(r.bytes.length / 1024) }; }
  finally { st.getTracks().forEach(t => t.stop()); }
}
async function micLevel({ seconds = 2 } = {}) {
  seconds = Math.max(0.5, Math.min(30, +seconds || 2)); const st = await micStream(); const ac = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const src = ac.createMediaStreamSource(st); const an = ac.createAnalyser(); an.fftSize = 2048; src.connect(an); const buf = new Float32Array(an.fftSize); const rms = []; const end = Date.now() + seconds * 1000;
    while (Date.now() < end) { await wSleep(50); an.getFloatTimeDomainData(buf); rms.push(Math.sqrt(buf.reduce((a, b) => a + b * b, 0) / buf.length)); }
    const db = x => (x > 0 ? 20 * Math.log10(x) : -120); const avg = rms.reduce((a, b) => a + b, 0) / rms.length; const peak = Math.max(...rms);
    return { averageDbFS: wRound(db(avg), 1), peakDbFS: wRound(db(peak), 1), loudness: db(avg) > -20 ? 'loud' : db(avg) > -40 ? 'moderate' : db(avg) > -60 ? 'quiet' : 'silent' };
  } finally { st.getTracks().forEach(t => t.stop()); ac.close(); }
}

