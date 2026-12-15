/* ---------- background mode (Android app: foreground service + wake lock) ---------- */
function nativeBG() { return typeof window.NetrunnerAndroid?.keepAlive === 'function'; }
var bgOn = false, bgText = '';
function bgSync(text) {
  if (!nativeBG()) return;
  const vecOnline = typeof VEC !== 'undefined' && S.vecOn && VEC.connected;
  const apiUp = !!(S.apiOn && apiState?.listening);
  const dcOnline = typeof DC !== 'undefined' && S.dcOn && DC.connected;
  const want = apiUp || S.bgMode === 'always' || (S.bgMode !== 'off' && (running || vecOnline || dcOnline));
  const t = text || (running ? 'Pandora is working…' : vecOnline ? 'Pandora is online on Vector' : dcOnline ? 'Pandora is online on Discord' : apiUp ? `Pandora's API on port ${apiState.port}` : `Standing by${Sched?.list?.filter?.(x => x.enabled !== false).length ? ` · ${Sched.list.filter(x => x.enabled !== false).length} schedules armed` : ''}`);
  try {
    if (want && (!bgOn || t !== bgText)) { window.NetrunnerAndroid.keepAlive(true, t); bgOn = true; bgText = t; }
    else if (!want && bgOn) { window.NetrunnerAndroid.keepAlive(false, ''); bgOn = false; bgText = ''; }
  } catch (e) { console.warn('keepAlive failed', e); }
}
var BG_LABEL = { THINKING: 'Pandora is thinking…', 'RUNNING TOOL': 'Pandora is using a tool…', COMPACTING: 'Compacting the chat…' };
function bgState(s) { if (running && BG_LABEL) bgSync(BG_LABEL[s] || (s && s !== 'IDLE' ? `Pandora: ${String(s).toLowerCase()}` : 'Pandora is working…')); }
function bgFinished() {
  bgSync();
  if (!document.hidden || !S.bgNotify || !cur || cur.vec || cur.dc) return;
  const last = [...cur.messages].reverse().find(m => m.role === 'assistant' && m.content?.trim());
  const body = last ? last.content.replace(/```[\s\S]*?```/g, '[code]').replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a).replace(/[*_#>`$]/g, '').replace(/\s+/g, ' ').trim().slice(0, 180) : 'Done.';
  schedNotify(`Pandora finished: ${cur.title || 'chat'}`.slice(0, 60), body);
}
function nativeKiosk() { return typeof window.NetrunnerAndroid?.setKiosk === 'function'; }
function renderKiosk() {
  const el = $('#kioskNative'); if (!el) return;
  el.hidden = !nativeKiosk(); if (el.hidden) return;
  let st = {}; try { st = JSON.parse(window.NetrunnerAndroid.kioskStatus()); } catch {}
  $('#sKiosk').checked = !!st.on;
  $('#kioskStatus').innerHTML = !st.on ? '<span class="dot"></span>Off.'
    : st.locked ? '<span class="dot ok"></span>On and locked' + (st.owner ? ' (device owner: full kiosk).' : '.')
    : st.pinned ? '<span class="dot ok"></span>On: the screen is pinned to Pandora.'
    : '<span class="dot bad"></span>On, not locked yet. Press Home and pick Pandora, then “Always”.';
}
$('#sKiosk').addEventListener('change', e => { try { window.NetrunnerAndroid.setKiosk(e.target.checked); } catch {} setTimeout(renderKiosk, 800); });
function renderBgSettings() {
  renderKiosk();
  $('#sBgMode').value = S.bgMode || 'agent'; $('#sBgNotify').checked = !!S.bgNotify;
  const native = nativeBG(); $('#bgNative').hidden = !native; $('#bgWeb').hidden = native;
  if (native) { let opt = true; try { opt = window.NetrunnerAndroid.batteryOptimized(); } catch {} $('#bgBattery').innerHTML = opt ? '<span class="dot bad"></span>Battery saver may pause Pandora in the background.' : '<span class="dot ok"></span>Unrestricted battery: Pandora can keep working in the background.'; $('#btnBattery').hidden = !opt; }
}
$('#btnBattery').onclick = () => { try { window.NetrunnerAndroid.openBatterySettings(); } catch {} setTimeout(renderBgSettings, 4000); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#settings').hidden) renderBgSettings(); });

// applied at boot: settings restored from a backup (localStorage writes right before a reload are not always flushed)
