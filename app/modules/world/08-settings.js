// ---- settings wiring ----
function worldFillSettings() {
  const provs = Object.keys(PROVIDERS); const opts = first => `<option value="">${first}</option>` + provs.map(p => `<option value="${p}">${esc(PROVIDERS[p].label)}</option>`).join('');
  const vp = $('#sVisProv'), sp = $('#sSttProv'); if (!vp || !sp) return;
  vp.innerHTML = opts('Same as the chat model (it sees the pictures itself)'); sp.innerHTML = opts('On the phone (Android speech recognizer)');
  vp.value = S.visProv || ''; sp.value = S.sttProv || ''; $('#sVisModel').value = S.visModel || ''; $('#sSttModel').value = S.sttModel || ''; $('#sVadMs').value = S.vadMs || 900;
  $('#sHfSolo').checked = S.hfSolo !== false; $('#sWakeWords').value = S.wakeWords || ''; $('#sBrowserOn').checked = S.browserOn !== false; $('#sScreenOn').checked = S.screenOn !== false; $('#sAskRisky').checked = S.askRisky !== false;
  for (const [id, k] of [['sPhoneOn', 'phoneOn'], ['sSentryPackOn', 'sentryOn'], ['sSshOn', 'sshOn'], ['sThinkOn', 'thinkOn'], ['sDelegateOn', 'delegateOn']]) { const e = document.getElementById(id); if (e) e.checked = S[k] !== false; }
  worldPackCosts(); if (typeof cuFillSettings === 'function') cuFillSettings(); if (typeof abFillSettings === 'function') abFillSettings(); if (typeof sidecarFillSettings === 'function') sidecarFillSettings(); if (typeof hearthFillSettings === 'function') hearthFillSettings(); if (typeof sentryUiRender === 'function') sentryUiRender(); if (typeof sshUiRender === 'function') sshUiRender();
}
/** show roughly how much of the model's context each tool pack costs, so {{PARTNER_NAME}} can remove the ones they do not use */
function worldPackCosts() {
  for (const [id, tool] of [['sBrowserOn', 'browser'], ['sScreenOn', 'screen'], ['sPhoneOn', 'phone'], ['sSentryPackOn', 'sentry'], ['sSshOn', 'ssh'], ['sThinkOn', 'think'], ['sDelegateOn', 'delegate']]) {
    const lab = document.querySelector(`label[for="${id}"]`), def = WORLD_TOOL_DEFS.find(t => t.name === tool); if (!lab || !def) continue;
    let sp = lab.querySelector('.packCost'); if (!sp) { sp = document.createElement('span'); sp.className = 'packCost text-dim'; lab.appendChild(sp); }
    sp.textContent = ' · ≈' + Math.round(JSON.stringify({ name: def.name, description: def.description, parameters: def.parameters }).length / 4) + ' tokens of context';
  }
}
function worldReadSettings() {
  const vp = $('#sVisProv').value, sp = $('#sSttProv').value;
  return { visProv: vp, visModel: vp ? $('#sVisModel').value.trim() : '', sttProv: sp, sttModel: sp ? $('#sSttModel').value.trim() : '', vadMs: Math.max(400, Math.min(3000, parseInt($('#sVadMs').value) || 900)), hfSolo: $('#sHfSolo').checked, wakeWords: $('#sWakeWords').value.trim(), browserOn: $('#sBrowserOn').checked, screenOn: $('#sScreenOn').checked, askRisky: $('#sAskRisky').checked, phoneOn: $('#sPhoneOn') ? $('#sPhoneOn').checked : true, sentryOn: $('#sSentryPackOn') ? $('#sSentryPackOn').checked : true, sentryAllow: $('#syAllow') ? $('#syAllow').value.trim() : (S.sentryAllow || ''), sentryLimit: $('#syLimit') ? Math.max(1, Math.min(60, parseInt($('#syLimit').value) || 6)) : (S.sentryLimit || 6), sshOn: $('#sSshOn') ? $('#sSshOn').checked : true, thinkOn: $('#sThinkOn') ? $('#sThinkOn').checked : true, delegateOn: $('#sDelegateOn') ? $('#sDelegateOn').checked : true, sshHosts: sshHosts(), ...(typeof cuReadSettings === 'function' ? cuReadSettings() : {}), ...(typeof abReadSettings === 'function' ? abReadSettings() : {}), ...(typeof sidecarReadSettings === 'function' ? sidecarReadSettings() : {}), ...(typeof hearthReadSettings === 'function' ? hearthReadSettings() : {}) };
}
async function worldScan(kind) {
  const prov = $(kind === 'vis' ? '#sVisProv' : '#sSttProv').value, dl = $(kind === 'vis' ? '#dlVis' : '#dlStt'), st = $('#senseStatus'); if (!prov) { st.textContent = 'Pick a provider first.'; return; }
  st.textContent = 'Looking for models…';
  try { const l = await sideModels(prov, kind === 'stt'); dl.innerHTML = l.map(m => `<option value="${esc(m)}">`).join(''); st.textContent = `${l.length} models on ${PROVIDERS[prov].label}. Pick one in the box.`; } catch (e) { st.textContent = `Could not list models: ${e.message}`; }
}
for (const [id, k] of [['btnVisScan', 'vis'], ['btnSttScan', 'stt']]) { const b = document.getElementById(id); if (b) b.onclick = () => worldScan(k); }
for (const id of ['sVisProv', 'sSttProv']) { const e = document.getElementById(id); if (e) e.onchange = () => { $(id === 'sVisProv' ? '#sVisModel' : '#sSttModel').value = ''; if (e.value) worldScan(id === 'sVisProv' ? 'vis' : 'stt'); }; }
(() => {
  const st = document.getElementById('senseStatus');
  const t = document.getElementById('btnSenseTest');
  if (t) t.onclick = async () => {
    if (st) st.textContent = 'Asking for permissions…';
    const r = {}; for (const k of ['camera', 'mic', 'location']) r[k] = await worldPerm(k);
    const mark = v => (v ? '✓' : '✗');
    if (st) st.textContent = `Camera ${mark(r.camera)} · Microphone ${mark(r.mic)} · Location ${mark(r.location)}` + (hfAvailable() ? ' · Speech recognition ✓' : ' · Speech recognition ✗ (install Google speech services)');
  };
})();
Object.assign(window, { HFS, jadeBubble, hfSoloEnter, hfSoloExit, wakeParse, wakeGate, tfliteQuant, wImageTensor, wTensorData, send, newSession, buildApiMessages, composeUserMessage, activeTools, openSettings, saveSession, PROVIDERS, queue, Jade, setVoice, visionOn, visionPrepass, visionNote, transcribeWav, transcribeFile, sideOnce, sideModels, worldFillSettings, worldReadSettings, sttServer, wavFromFloat, resampleTo, worldTool, WORLD_TOOL_DEFS, worldFlushViews, hfStart, hfStop, HF, senseRead, senseList, sensesTool, lookTool, litertTool, litertLoad, onnxTool, ortLoad });
