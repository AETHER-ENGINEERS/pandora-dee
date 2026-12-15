/* ---------- hands-free voice ---------- */
const HF = { on: false, state: 'idle', errs: 0, timer: null, quiet: 0, pending: 0, rec: null, lock: null, lastBusy: 0, awakeUntil: 0 };
/* ---- wake phrase: with phrases set (Config → Voice & senses), hands-free ignores everything until it hears one ---- */
const wkTok = s => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9']/g, '');
function wkDist(a, b) { const m = a.length, n = b.length; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
const WK_HEY = new Set(['hey', 'hay', 'hi', 'hei', 'ok', 'okay', 'a', 'ay']);
function wkWord(heard, want) {   // short words must be exact; longer ones may be misheard by an edit or two
  if (heard === want) return true; if (want === 'hey' && WK_HEY.has(heard)) return true;
  return want.length >= 5 && wkDist(heard, want) <= 2;
}
function wakeParse(text) {
  const phrases = String(S.wakeWords || '').split(/[,;\n]/).map(x => x.trim().split(/\s+/).map(wkTok).filter(Boolean)).filter(x => x.length);
  if (!phrases.length) return null;
  const raw = String(text).trim().split(/\s+/), toks = raw.map(wkTok);
  for (const ph of phrases) for (let i = 0; i + ph.length <= toks.length; i++) if (ph.every((w, j) => wkWord(toks[i + j], w))) return { heard: true, command: raw.slice(i + ph.length).join(' ').replace(/^[\s,.:;!?-]+/, '') };
  return { heard: false };
}
function wakeGate(text) {
  const w = wakeParse(text); if (!w) return { text };
  const now = Date.now(), awake = HF.awakeUntil > now || now - HF.lastBusy < 15000;
  if (w.heard) { try { if (typeof naHas === 'function' && naHas('sentryEmit')) NA().sentryEmit('wake_word', JSON.stringify({ command: w.command.slice(0, 200) })); } catch {} if (w.command.replace(/[^\w]/g, '').length >= 2) { HF.awakeUntil = now + 15000; return { text: w.command }; } HF.awakeUntil = now + 10000; return { chime: true }; }
  return awake ? { text } : { ignore: true };
}
const wakeChime = () => { try { phoneTone({ pattern: [{ hz: 660, ms: 90 }, { hz: 990, ms: 140 }], volume: 0.2 }); } catch {} };
const hfLabel = { idle: 'Talk', listening: '● Listening', thinking: '… Thinking', speaking: '♪ Speaking' };
function hfSet(st) {
  HF.state = st; const b = document.getElementById('btnTalk'); if (!b) return;
  b.textContent = HF.on ? hfLabel[st] || 'Talk' : 'Talk'; b.setAttribute('aria-pressed', String(HF.on));
  b.title = HF.on ? 'Hands-free is on: tap to stop' : 'Talk to Pandora hands-free';
  const inp = document.getElementById('input'); if (inp && HF.on && st === 'listening' && !inp.value) { const wk = String(S.wakeWords || '').split(/[,;\n]/)[0].trim(); inp.placeholder = wk && !(HF.awakeUntil > Date.now() || Date.now() - HF.lastBusy < 15000) ? `Say “${wk}”…` : 'Listening…'; }
}
const hfAvailable = () => sttServer() ? !!navigator.mediaDevices?.getUserMedia : (naHas('sttStart') ? !!NA().sttAvailable() : !!(window.SpeechRecognition || window.webkitSpeechRecognition));
function hfEngine() {   // one small interface over the Android recognizer and the browser one
  if (sttServer()) return hfServerEngine();
  if (naHas('sttStart')) {
    return {
      start(cb) { window.__jadeSTT = (ev, text) => cb(ev, text); NA().sttStart(S.voiceLang || '', true, !!S.sttOffline); },
      stop() { try { NA().sttStop(true); } catch {} window.__jadeSTT = null; },
    };
  }
  const R = window.SpeechRecognition || window.webkitSpeechRecognition; let r = null;
  return {
    start(cb) {
      r = new R(); r.lang = S.voiceLang || navigator.language || 'en-US'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
      r.onstart = () => cb('ready', ''); r.onspeechstart = () => cb('begin', ''); r.onspeechend = () => cb('end', '');
      r.onresult = e => { const res = e.results[e.results.length - 1]; cb(res.isFinal ? 'final' : 'partial', res[0].transcript); };
      r.onerror = e => cb('error', e.error === 'no-speech' ? '6' : e.error === 'not-allowed' ? '9' : String(e.error)); try { r.start(); } catch (e) { cb('error', '8'); }
    },
    stop() { try { r && (r.onresult = r.onerror = r.onend = null, r.abort()); } catch {} r = null; },
  };
}

/* Listening for a transcription model: the microphone feeds a simple voice detector; each spoken phrase goes to the chosen model. */
function hfServerEngine() {
  let st = null, ac = null, node = null, dead = false, timer = null;
  const cleanup = () => { dead = true; clearInterval(timer); try { node && (node.onaudioprocess = null, node.disconnect()); } catch {} try { ac && ac.close(); } catch {} try { st && st.getTracks().forEach(t => t.stop()); } catch {} };
  return {
    stop: cleanup,
    async start(cb) {
      try {
        st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (dead) return cleanup(); ac = new (window.AudioContext || window.webkitAudioContext)(); const rate = ac.sampleRate;
        const src = ac.createMediaStreamSource(st); node = ac.createScriptProcessor(4096, 1, 1); src.connect(node); node.connect(ac.destination);
        const silenceMs = Math.max(400, Math.min(3000, +S.vadMs || 900)); let floor = 0.01, calib = 0, chunks = [], speaking = false, speechMs = 0, lastVoice = 0, startAt = Date.now(); let sent = false;
        cb('ready', '');
        node.onaudioprocess = e => {
          if (dead || sent) return; const f = e.inputBuffer.getChannelData(0); let sum = 0; for (let i = 0; i < f.length; i++) sum += f[i] * f[i]; const rms = Math.sqrt(sum / f.length); const ms = f.length / rate * 1000; const now = Date.now();
          if (calib < 6) { floor = Math.max(0.004, (floor * calib + rms) / (calib + 1)); calib++; return; }
          const thr = Math.max(0.015, floor * 3.5);
          if (rms > thr) { if (!speaking) { speaking = true; speechMs = 0; cb('begin', ''); } speechMs += ms; lastVoice = now; }
          if (speaking) {
            chunks.push(new Float32Array(f));
            if (now - lastVoice > silenceMs || chunks.length * f.length / rate > 30) {
              sent = true; const all = new Float32Array(chunks.reduce((a, c) => a + c.length, 0)); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
              const ok = speechMs >= 350; cb('end', '');
              if (!ok) { cb('error', '7'); return; }
              transcribeWav(wavFromFloat(resampleTo(all, rate, 16000), 16000)).then(t => cb('final', t), err => cb('error', String(err.message || err)));
            }
          } else if (chunks.length < 3) chunks.push(new Float32Array(f)); else { chunks.shift(); chunks.push(new Float32Array(f)); }   // keep a little lead-in before the voice starts
        };
        timer = setInterval(() => { if (!dead && !speaking && !sent && Date.now() - startAt > 20000) { sent = true; cb('error', '6'); } }, 1000);
      } catch (e) { cb('error', /NotAllowed|Permission/i.test(e.name + e.message) ? '9' : String(e.message || e)); }
    },
  };
}
/* ---- hands-free "companion screen": only her avatar on her background, full screen ----
   The avatar stage is lifted out of the chat panel into the page body while hands-free is on, and put back afterwards. */
const HFS = { on: false, home: null, mark: null, restore: null };
(() => {
  if (document.getElementById('hfSoloCss')) return;
  const st = document.createElement('style'); st.id = 'hfSoloCss';
  st.textContent = `body.hf-solo{overflow:hidden}
body.hf-solo > #jadeStage{position:fixed;inset:0;width:100%;height:100% !important;max-height:none;z-index:9500;border:0;margin:0;touch-action:manipulation}
body.hf-solo > #jadeStage .jade-ctrls, body.hf-solo > #jadeStage .jade-label, body.hf-solo > #jadeStage .jade-status{display:none !important}
body.hf-solo > #jadeStage .jade-bubble{left:14px;right:14px;top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 18px);max-height:38%;display:block;-webkit-line-clamp:unset;overflow-y:auto;font-size:15px;line-height:1.5;padding:10px 14px}
body.hf-solo > #jadeStage .jade-bubble[hidden]{display:none}
body.hf-solo > #jadeStage .jade-bubble .who{display:inline}
#hfExit{display:none}
body.hf-solo > #jadeStage #hfExit{display:flex;position:absolute;z-index:5;top:calc(env(safe-area-inset-top,0px) + 10px);right:12px;width:44px;height:44px;border-radius:50%;align-items:center;justify-content:center;border:1px solid rgba(var(--theme-rgb,80,255,180),.35);background:rgba(0,0,0,.25);color:rgba(var(--theme-rgb,80,255,180),.9);font:600 18px/1 system-ui,sans-serif;opacity:.28;transition:opacity .2s}
body.hf-solo > #jadeStage #hfExit:active, body.hf-solo > #jadeStage #hfExit:focus-visible{opacity:.9}`;
  document.head.appendChild(st);
})();
function hfSoloEnter() {
  if (HFS.on || S.hfSolo === false) return;
  const stage = document.getElementById('jadeStage'); if (!stage || (Jade.state?.failed && !window.__hfSoloForce)) return;
  HFS.home = stage.parentNode; HFS.mark = document.createComment('jadeStage'); HFS.home.insertBefore(HFS.mark, stage);
  const app = document.getElementById('app'); HFS.restore = { hidden: app.classList.contains('jade-hidden'), compact: app.classList.contains('jade-compact') };
  app.classList.remove('jade-hidden', 'jade-compact');
  document.body.appendChild(stage); document.body.classList.add('hf-solo'); HFS.on = true;
  let b = document.getElementById('hfExit');
  if (!b) { b = document.createElement('button'); b.id = 'hfExit'; b.type = 'button'; b.textContent = '✕'; b.setAttribute('aria-label', 'Stop hands-free and go back to the chat'); stage.appendChild(b); }
  b.onclick = () => hfStop();
  let last = 0; stage.ondblclick = () => hfStop();   // a double tap anywhere also leaves
  stage.ontouchend = e => { const now = Date.now(); if (e.target.id !== 'hfExit' && now - last < 350) hfStop(); last = now; };
  try { Jade.state.app?.ticker.start(); } catch {}
}
function hfSoloExit() {
  if (!HFS.on) return;
  const stage = document.getElementById('jadeStage');
  document.body.classList.remove('hf-solo');
  if (stage && HFS.mark?.parentNode) { HFS.mark.parentNode.insertBefore(stage, HFS.mark); HFS.mark.remove(); }
  const app = document.getElementById('app'); if (HFS.restore) { app.classList.toggle('jade-hidden', HFS.restore.hidden); app.classList.toggle('jade-compact', HFS.restore.compact); }
  if (stage) { stage.ondblclick = stage.ontouchend = null; }
  HFS.on = false; HFS.mark = HFS.home = null;
  try { if (HFS.restore?.hidden) Jade.state.app?.ticker.stop(); } catch {}
  setTimeout(() => { try { term.fit(); } catch {} }, 80);
}
async function hfStart() {
  sensesAllowed();
  if (HF.on) return;
  if (!hfAvailable()) { toast('This phone has no speech recognizer I can use (install or enable Google speech services).', 'err'); throw new Error('no speech recognizer available'); }
  if (!(await worldPerm('mic'))) { toast('Microphone permission is needed for hands-free talking.', 'err'); throw new Error('microphone permission was not given'); }
  HF.on = true; HF.errs = 0; HF.quiet = 0; HF.pending = 0; if (!S.jadeVoice) setVoice(true);
  hfSoloEnter();
  try { HF.lock = await navigator.wakeLock?.request('screen'); } catch {}
  hfSet('idle'); hfLoop(); toast('Hands-free is on. Just talk; Pandora answers out loud.', 'ok');
}
function hfStop() {
  HF.on = false; hfSoloExit(); clearTimeout(HF.timer); try { HF.rec?.stop(); } catch {} HF.rec = null; try { HF.lock?.release(); } catch {} HF.lock = null;
  const inp = document.getElementById('input'); if (inp) inp.placeholder = 'Message the agent…  (/help for commands)';
  hfSet('idle');
}
function hfBusy() { return !!(running || queue.length || Jade.state?.speaking || (HF.pending && Date.now() < HF.pending)); }
function hfLoop() {
  clearTimeout(HF.timer); if (!HF.on) return;
  if (running) HF.pending = 0;
  if (hfBusy()) { HF.quiet = 0; HF.lastBusy = Date.now(); hfSet(running ? 'thinking' : 'speaking'); HF.timer = setTimeout(hfLoop, 250); return; }
  if (++HF.quiet < 3) { HF.timer = setTimeout(hfLoop, 250); return; }   // let her start talking before the microphone opens (no echo)
  hfListen();
}
function hfListen() {
  hfSet('listening'); const inp = document.getElementById('input'); let settled = false;
  const eng = HF.rec = hfEngine();
  const again = ms => { if (settled) return; settled = true; try { eng.stop(); } catch {} HF.rec = null; HF.quiet = 3; HF.timer = setTimeout(hfLoop, ms); };
  eng.start((ev, text) => {
    if (!HF.on || settled) return;
    if (ev === 'partial' && inp) inp.value = text;
    else if (ev === 'final') {
      text = String(text || '').trim(); if (inp) inp.value = '';
      if (!text) return again(200);
      const wk = wakeGate(text); if (wk.ignore) return again(150); if (wk.chime) { wakeChime(); return again(150); } text = wk.text;
      HF.errs = 0; HF.pending = Date.now() + 5000; HF.quiet = 0; settled = true; try { eng.stop(); } catch {} HF.rec = null; hfSet('thinking');
      send(text).catch(() => {}); HF.timer = setTimeout(hfLoop, 300);
    } else if (ev === 'error') {
      const code = String(text);
      if (code === '6' || code === '7' || code === 'no-speech') return again(250);            // nobody spoke: listen again
      if (code === '9' || code === 'not-allowed') { toast('Microphone permission was taken away: hands-free stopped.', 'err'); hfStop(); return; }
      if (code === '5' || code === '8' || code === '2' || code === '1' || /^(aborted|network)$/.test(code)) { if (++HF.errs > 6) { toast('Speech recognition keeps failing' + (code === '2' || code === '1' || code === 'network' ? ' (it may need internet; try "Prefer offline" in Config)' : '') + ': hands-free stopped.', 'err'); hfStop(); return; } return again(900 * HF.errs); }
      if (++HF.errs > 4) { toast('Speech recognition error (' + code + '): hands-free stopped.', 'err'); hfStop(); return; }
      again(1200);
    }
  });
  // some engines never report back: do not hang
  setTimeout(() => { if (!settled && HF.on && HF.rec === eng && HF.state === 'listening') again(100); }, 40000);
}
(() => {
  const v = document.getElementById('btnVoice'); if (!v || document.getElementById('btnTalk')) return;
  const b = document.createElement('button'); b.className = v.className; b.id = 'btnTalk'; b.type = 'button'; b.textContent = 'Talk'; b.setAttribute('aria-pressed', 'false'); b.title = 'Talk to Pandora hands-free';
  b.onclick = () => (HF.on ? hfStop() : hfStart().catch(e => toast(String(e.message || e), 'err')));
  v.insertAdjacentElement('afterend', b);
})();
