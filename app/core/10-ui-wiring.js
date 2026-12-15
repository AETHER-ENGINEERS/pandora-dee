/* =====================================================================
   UI WIRING
   ===================================================================== */
function setTab(name) {
  if (name !== 'file') flushSave();
  const navFor = { file: 'files', graph: 'files' }[name] || name;
  for (const t of $$('.tab')) t.setAttribute('aria-selected', String(t.dataset.tab === navFor));
  for (const p of $$('[data-panel]')) p.hidden = p.dataset.panel !== name;
  document.body.dataset.screen = name; if (typeof layoutPanes === 'function') layoutPanes();
  if (name === 'term') setTimeout(() => term.fit(), 30);
  if (name !== 'graph') cancelAnimationFrame(Graph.raf);
  if (name === 'files') renderTree();
  if (name === 'apps') xdcRefresh().catch(() => {});
  if (name === 'flows') flowsRender();
  if (name === 'playbooks') { pbMigrate(); pbRender(); }
  const ticker = Jade.state.app?.ticker; if (ticker) (name === 'chat' && S.jadeShow) ? ticker.start() : ticker.stop();
}
$$('.tab').forEach(t => t.onclick = () => setTab(t.dataset.tab));
function flashTab(name) { const t = $(`.tab[data-tab="${name}"]`); t.animate([{ background: 'rgba(31,229,165,.25)' }, { background: 'transparent' }], { duration: 900 }); }
function setView(v) { if (v === 'chat') { setTab('chat'); closeDrawer(); } else if (v === 'side') setTab('files'); }
const openDrawer = () => { document.body.classList.add('drawer-open'); };
const closeDrawer = () => { document.body.classList.remove('drawer-open'); };
$('#btnDrawer').onclick = openDrawer; $('#btnBrand').onclick = openDrawer; $('#drawerBg').onclick = closeDrawer;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
// swipe the drawer closed
(() => { let x0 = null; const d = $('#drawer'); d.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true }); d.addEventListener('touchend', e => { if (x0 != null && x0 - e.changedTouches[0].clientX > 60) closeDrawer(); x0 = null; }, { passive: true }); })();

const input = $('#input');
$('#queueNote').addEventListener('click', e => { const b = e.target.closest('[data-qact]'); if (!b) return; const i = +b.closest('[data-q]').dataset.q; if (b.dataset.qact === 'edit') editQueued(i); else dropQueued(i); });
// Up arrow in an empty box takes back the last queued message
input.addEventListener('keydown', e => { if (e.key === 'ArrowUp' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !input.value && queue.length) { e.preventDefault(); editQueued(queue.length - 1); } });
function autosize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; sendLabel(); }
input.addEventListener('input', () => { autosize(); ls.set('draft', input.value); });
const coarse = matchMedia('(pointer: coarse)').matches;
input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !coarse) { e.preventDefault(); const v = input.value; if (!v.trim() && !ATT.pending.length) return; input.value = ''; autosize(); ls.set('draft', ''); send(v); } if (e.key === 'Escape' && running) abort(); });
$('#btnAbort').onclick = () => { if (running) abort(); };
$('#btnSend').onclick = () => { const v = input.value; if (!v.trim() && !ATT.pending.length) return; input.value = ''; autosize(); ls.set('draft', ''); send(v); };
$('#btnNew').onclick = () => { if (running) return toast('The agent is still working. Abort it first.', 'err'); newSession(); setView('chat'); };
$('#btnNewTop').onclick = () => $('#btnNew').click();
$('#btnClearTasks').onclick = () => { tasks.items = []; renderTasks(); persistTasks(); };
$('#modelSel').onchange = e => { S.model = e.target.value; saveSettings(); fillModelSelects(); };
$('#provSel').value = S.provider || 'local';
$('#provSel').onchange = async e => { const p = e.target.value; const miss = providerMissing(p); if (miss) { toast(esc(miss.replace(/ \(.*\)$/, '')) + '. Add it in Config.', 'err'); e.target.value = S.provider || 'local'; openSettings(); showSettingsSection('#sProvider'); $('#sProvider').value = p; showProvFields(); return; } S.provider = p; saveSettings(); await connect(); };

function updateShellChip() {
  const on = !!bb.module && !!bb.applets.size && S.engine !== 'js';
  $('#dotShell').className = 'dot ' + (on ? 'ok' : 'busy'); $('#txtShell').textContent = on ? `BUSYBOX.WASM ${bb.applets.size}${bb.host === 'main' ? ' · MAIN' : ''}` : 'JS APPLETS';
  $('#chipShell').title = on ? `BusyBox WASM running in ${bb.host === 'main' ? 'the main thread' : 'a worker'}` : 'Using built-in JS applets';
  const st = $('#bbStatus'); st.innerHTML = bb.module && bb.applets.size ? `<span class="dot ok"></span>${esc(bb.name)} · ${bb.applets.size} applets · ${bb.host === 'main' ? 'main thread' : 'worker'}` : '<span class="dot"></span>Not running';
}

/* ---------------- Jade glue ---------------- */
let jadeBubbleT = 0;
function jadeBubble(text, who = 'Pandora', ms = 0) {
  const b = $('#jadeBubble'); clearTimeout(jadeBubbleT);
  if (!text) { b.hidden = true; return; }
  b.innerHTML = `<span class="who disp">${esc(who)}</span>${esc(String(text).slice(0, 320))}`; b.hidden = false;
  if (ms) jadeBubbleT = setTimeout(() => { b.hidden = true; }, ms);
}
function jadeMood(m, ms = 0, then = 'idle') { if (!Jade.ready) return; Jade.setMood(m, ms, then); $('#jadeMood').textContent = Jade.label(); }
function toolCaption(name, a = {}) {
  if (/^mcp__/.test(name)) { const [, srv, tool] = name.split('__'); return `${srv} › ${tool}`; }
  if (name === 'codemode') return 'Running a codemode script'; if (name === 'tool_search') return `Searching MCP tools: ${String(a.query || '').slice(0, 60)}`;
  const short = (x, n = 70) => { x = String(x ?? '').split('\n')[0]; return x.length > n ? x.slice(0, n) + '…' : x; };
  return ({ read: () => `Reading ${short(a.path)}`, write: () => `Writing ${short(a.path)}`, edit: () => `Editing ${short(a.path)}`,
    bash: () => `$ ${short(a.command)}`, tasks: () => 'Updating the task list', web_search: () => `Searching the web: ${short(a.query)}`,
    web_fetch: () => `Fetching ${short(a.url)}`, http_request: () => `${(a.method || 'GET').toUpperCase()} ${short(a.url)}`, ritual: () => `Ritual: ${a.action || 'list'}${a.name ? ' ' + short(a.name) : ''}`, flow: () => `Ritual: ${a.action || 'list'}${a.name ? ' ' + short(a.name) : ''}`, vector: () => `Vector: ${a.action || ''}`, notify_partner: () => 'Passing a message on', letters: () => ({ write: `Writing to ${short(a.to || 'a sister')}`, read: 'Reading her letters', to_partner: `Writing to ${typeof relFill === 'function' ? relFill('{{PARTNER_NAME}}') : 'you'}`, list: 'Looking in on her sisters' }[a.action] || 'Letters'), discord: () => `Discord: ${a.action || ''}`, apps: () => `Apps: ${a.action || 'list'}${a.app ? ' ' + short(a.app) : ''}`, decide: () => `Asking Ollaya: ${short(a.question)}`, schedule: () => `Scheduling: ${short(a.name || a.action)}`, skill: () => `Loading skill: ${short(a.name)}`, embeddings: () => ({ search: 'Searching by meaning', add: 'Storing for later', index: 'Embedding the vault', remove: 'Removing embeddings', compare: 'Comparing meanings', status: 'Checking embeddings' }[a.action] || 'Embeddings') + (a.query || a.text ? ': ' + short(a.query || a.text, 50) : ''), memory: () => ({ save: 'Remembering', search: 'Recalling', forget: 'Forgetting', list: 'Reading her memory' }[a.action] || 'Memory') + (a.text ? ': ' + short(a.text, 50) : ''), notes_search: () => a.query ? `Searching notes: ${short(a.query)}` : 'Surveying the vault', note_links: () => `Tracing links: ${short(a.note || a.path)}`, open_note: () => `Opening ${short(a.note || a.path)}` }[name] || (() => `Using ${name}`))();
}
function jadeReply(text) {
  if (!text) { jadeBubble('Done.', 'Pandora', 3000); return; }
  const plain = String(text).replace(/```[\s\S]*?```/g, ' ').replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a).replace(/[`*_#>]/g, '').replace(/\s+/g, ' ').trim();
  jadeBubble(plain.slice(0, 220) + (plain.length > 220 ? '…' : ''), 'Pandora', S.jadeVoice ? 0 : 7000);
  if (S.jadeVoice && Jade.ready) { if (!Jade.speak(text, { voice: S.voiceName, pitch: +S.voicePitch, rate: +S.voiceRate })) jadeBubble(plain.slice(0, 220), 'Pandora', 7000); }
}
function setVoice(on) {
  S.jadeVoice = !!on; saveSettings();
  const b = $('#btnVoice'); b.setAttribute('aria-pressed', String(S.jadeVoice)); b.textContent = 'Voice'; b.title = S.jadeVoice ? 'Voice is on: tap to mute' : 'Voice is off: tap to read replies aloud';
  if (!S.jadeVoice) Jade.stop();
  if (!(!!window.speechSynthesis) && !window.NetrunnerAndroid && S.jadeVoice) toast('This browser has no speech synthesis, so Pandora can only show captions.', 'err');
}
function applyJadeVisibility() {
  $('#app').classList.toggle('jade-hidden', !S.jadeShow); $('#app').classList.toggle('jade-compact', !!S.jadeCompact); $('#btnShowJade').hidden = !!S.jadeShow;
  $('#btnCompact').textContent = S.jadeCompact ? 'Expand' : 'Shrink';
  const app = Jade.state.app; if (app) S.jadeShow ? app.ticker.start() : app.ticker.stop();
  if (!S.jadeShow) Jade.stop();
  setTimeout(() => term.fit(), 50);
}
async function initJade() {
  applyJadeVisibility(); setVoice(S.jadeVoice);
  $('#btnFrame').textContent = S.jadeFrame === 'full' ? 'Portrait' : 'Full';
  try {
    await Jade.init({ host: $('#jadeStage'),
      onStatus: m => { $('#jadeStatus').textContent = m; $('#jadeStatus').hidden = !m; },
      onSpeak: t => { if (t) jadeBubble(t, 'Pandora'); else jadeBubbleT = setTimeout(() => { $('#jadeBubble').hidden = true; }, 1500); } });
    Jade.setFrame(S.jadeFrame); $('#jadeDot').className = 'dot ok'; $('#jadeMood').textContent = Jade.label();
    setInterval(() => { $('#jadeMood').textContent = Jade.label(); }, 600);
    if (!S.jadeShow) Jade.state.app?.ticker.stop();
  } catch (e) {
    console.warn('her figure failed to start', e);
    $('#jadeDot').className = 'dot bad'; $('#jadeMood').textContent = 'offline'; $('#jadeStatus').hidden = false;
    $('#jadeStatus').textContent = `Pandora couldn't start here (${e.message}). The agent still works without her.`;
  }
}
$('#btnVoice').onclick = () => setVoice(!S.jadeVoice);
$('#btnFrame').onclick = () => { S.jadeFrame = S.jadeFrame === 'full' ? 'portrait' : 'full'; saveSettings(); Jade.setFrame(S.jadeFrame); $('#btnFrame').textContent = S.jadeFrame === 'full' ? 'Portrait' : 'Full'; };
$('#btnTheme').onclick = () => { openSettings(); setTimeout(() => showSettingsSection('#jadeThemePicker'), 60); };
$('#btnHideJade').onclick = () => { S.jadeShow = false; saveSettings(); applyJadeVisibility(); };
$('#btnShowJade').onclick = () => { S.jadeShow = true; saveSettings(); applyJadeVisibility(); };
let listenT = 0;
input.addEventListener('input', () => { if (running || !Jade.ready) return; if (Jade.mood === 'idle' || Jade.mood === 'listening') { jadeMood('listening'); clearTimeout(listenT); listenT = setTimeout(() => { if (!running && Jade.mood === 'listening') jadeMood('idle'); }, 3500); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !running) Jade.stop(); });

/* chat bar */
function startRename() {
  const t = $('#chatTitle'), i = $('#chatTitleInput'); i.value = cur?.title || ''; t.hidden = true; i.hidden = false; i.focus(); i.select();
}
function endRename(commit) {
  const t = $('#chatTitle'), i = $('#chatTitleInput'); if (i.hidden) return;
  if (commit) renameSession(i.value); i.hidden = true; t.hidden = false; renderChatBar();
}
$('#chatTitle').onclick = startRename;
$('#chatTitleInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); endRename(true); } if (e.key === 'Escape') { e.stopPropagation(); endRename(false); } });
$('#chatTitleInput').addEventListener('blur', () => endRename(true));
$('#btnCompactChat').onclick = () => { if (running) return toast('Wait for the agent to finish first.'); if (!cur?.messages.length) return toast('Nothing to compact yet.'); compactHistory({ reason: 'manual' }); };
$('#btnCopyChat').onclick = e => { if (!cur?.messages.length) return toast('Nothing to copy yet.'); copyText(chatMarkdown(), e.currentTarget); };
$('#btnDelChat').onclick = () => {
  if (!cur) return;
  if (!cur.messages.length && !sessions.find(s => s.id === cur.id)) return toast('This branch is already empty.');
  const d = $('#btnDelChat');
  if (!delChatArmed) { delChatArmed = true; d.classList.add('armed'); d.textContent = 'Confirm delete'; setTimeout(() => { if (delChatArmed) renderChatBar(); }, 3500); return; }
  deleteSession(cur.id);
};

/* settings modal */
function fillVoices() {
  const sel = $('#sVoice');
  if (window.NetrunnerAndroid) {
    let ok = true; try { ok = window.NetrunnerAndroid.ttsAvailable(); } catch {}
    sel.innerHTML = `<option value="">${ok ? 'Phone voice (Android text-to-speech)' : 'Phone voice (no speech engine ready yet)'}</option>`; return;
  }
  const vs = Jade.voices();
  sel.innerHTML = `<option value="">Auto (best match)</option>` + vs.map(v => `<option value="${esc(v.name)}" ${v.name === S.voiceName ? 'selected' : ''}>${esc(v.name)} · ${esc(v.lang)}</option>`).join('');
  if (!vs.length) sel.innerHTML = `<option value="">${!!window.speechSynthesis ? 'Auto (voices still loading)' : 'Speech is not available in this browser'}</option>`;
}
if (!!window.speechSynthesis) speechSynthesis.addEventListener?.('voiceschanged', () => { if (!$('#settings').hidden) fillVoices(); });
const showRange = () => { $('#sPitchVal').textContent = (+$('#sPitch').value).toFixed(2); $('#sRateVal').textContent = (+$('#sRate').value).toFixed(2); };
$('#sPitch').oninput = showRange; $('#sRate').oninput = showRange;
$('#btnTestVoice').onclick = () => {
  if (!Jade.ready) return toast('Pandora is not running.', 'err');
  if (window.NetrunnerAndroid) {
    let ok = false; try { ok = window.NetrunnerAndroid.ttsAvailable(); } catch {}
    if (!ok) {
      toast('Android text-to-speech is not ready. Opening its settings: pick or install a speech engine (for example Speech Services by Google).', 'err');
      try { window.NetrunnerAndroid.openTtsSettings(); } catch {}
      return;
    }
  } jadeMood('happy', 3000); if (!Jade.speak('Hey choom. Pandora online. Ready to jack in whenever you are.', { voice: $('#sVoice').value, pitch: +$('#sPitch').value, rate: +$('#sRate').value })) toast('Speech is not available in this browser.', 'err'); };
function fillOllayaModels() {
  const sel = $('#sOllayaModel'); const list = [...new Set([...(S.ollayaModel ? [S.ollayaModel] : []), ...ollayaModels])];
  sel.innerHTML = list.length ? list.map(m => `<option ${m === S.ollayaModel ? 'selected' : ''}>${esc(m)}</option>`).join('') : '<option value="">press Scan</option>';
}
// the Address field shows the chosen decision server's address; switching servers keeps each one's draft
const decDraft = { ollaya: '', ollama: '' };
const decAddr = (p, v) => ({ [p === 'ollama' ? 'decideOllamaHost' : 'ollayaHost']: v || (p === 'ollama' ? '' : DEFAULTS.ollayaHost) });
function decFill() {
  const p = $('#sDecideProv').value; $('#sOllayaHost').value = decDraft[p];
  $('#sOllayaHost').placeholder = p === 'ollama' ? (S.host || DEFAULTS.host) + '  (blank: the Ollama address above)' : DEFAULTS.ollayaHost;
}
$('#sDecideProv').onchange = () => { const other = $('#sDecideProv').value === 'ollama' ? 'ollaya' : 'ollama'; decDraft[other] = $('#sOllayaHost').value.trim(); decFill(); };
const decTry = () => ({ decideProv: $('#sDecideProv').value, ...decAddr($('#sDecideProv').value, $('#sOllayaHost').value.trim()) });
$('#btnOllayaScan').onclick = async () => {
  const keepD = { decideProv: S.decideProv, ollayaHost: S.ollayaHost, decideOllamaHost: S.decideOllamaHost };
  const prev = S.ollayaHost, prevKey = S.ollayaKey; Object.assign(S, decTry()); S.ollayaKey = $('#sOllayaKey').value.trim();
  $('#ollayaNote').textContent = 'Scanning…';
  try { const m = await ollayaScan(); fillOllayaModels(); $('#ollayaNote').textContent = m.length ? `Found ${m.length} model${m.length > 1 ? 's' : ''}.` : 'Connected, but no models are pulled yet. Run: ollaya pull winnow:e4b'; }
  catch (e) { $('#ollayaNote').textContent = e.message; }
  finally { Object.assign(S, keepD); S.ollayaHost = prev; S.ollayaKey = prevKey; }
};
$('#btnOllayaTest').onclick = async () => {
  const keep = { ollayaOn: S.ollayaOn, ollayaHost: S.ollayaHost, ollayaModel: S.ollayaModel, ollayaKey: S.ollayaKey, decideProv: S.decideProv, decideOllamaHost: S.decideOllamaHost };
  Object.assign(S, { ollayaOn: true, ...decTry(), ollayaModel: $('#sOllayaModel').value, ollayaKey: $('#sOllayaKey').value.trim() });
  const out = $('#ollayaResult'); out.hidden = false; out.textContent = `Asking ${decName()}…`;
  try { out.textContent = await ollayaDecide({ state: "TypeError: Cannot read properties of undefined (reading 'map')\n    at renderList (src/ui/list.js:42:18)", question: 'What kind of problem is this?', type: 'choice', options: ['bug in our code', 'missing dependency', 'network problem', 'bad user input'] }); }
  catch (e) { out.textContent = 'Error: ' + e.message; }
  finally { Object.assign(S, keep); }
};
let delAllArmed = false;
$('#btnDelAllChats').onclick = async () => {
  const b = $('#btnDelAllChats');
  if (!sessions.length) { $('#resetNote').textContent = 'There are no saved branches.'; return; }
  if (!delAllArmed) { delAllArmed = true; b.textContent = `Click again to delete ${sessions.length} chat${sessions.length > 1 ? 's' : ''}`; $('#resetNote').textContent = 'This cannot be undone.'; return; }
  delAllArmed = false; b.textContent = 'Delete all chats'; await deleteAllSessions(); $('#resetNote').textContent = 'All chats deleted.';
};
function openSettings() {
  renderSkillsSettings(); renderBgSettings(); renderApiSettings(); renderTplSettings(); initSettingsTabs(); renderTrajSettings(); window.__trajSync?.(); window.__vecSync?.(); window.__dcSync?.(); window.__diskSync?.();
  $('#sMemoryOn').checked = !!S.memoryOn; $('#sJournalOn').checked = !!S.journalOn; $('#sStoryOn').checked = !!S.storyOn; $('#sSisOn').checked = S.sisOn !== false; $('#sSisWakeMin').value = S.sisWakeMin || 20; $('#sSisRound').checked = S.sisRound !== false; $('#sChronicleOn').checked = S.chronicleOn !== false; $('#sLibraryOn').checked = S.libraryOn !== false; $('#sLibraryDir').value = S.libraryDir || 'Atelier'; try { libStatus(); } catch {} $('#sJournalRecall').checked = S.journalRecall !== false; $('#sJournalQuietMin').value = S.journalQuietMin ?? 20; $('#sWatchOn').checked = S.watchOn !== false; $('#sWatchUrl').value = S.watchUrl || 'http://localhost:15693'; $('#sMemoryRag').checked = !!S.memoryRag; $('#sMemoryRagK').value = S.memoryRagK || 8;
  $('#sEmbedOn').checked = S.embedOn !== false; $('#sEmbedModel').value = S.embedModel || ''; $('#sEmbedHost').value = S.embedHost || ''; $('#sEmbedKey').value = S.embedKey || ''; $('#sEmbedNotes').checked = !!S.embedNotes; $('#sEmbedBatch').value = S.embedBatch || ''; $('#sEmbedParallel').value = S.embedParallel || ''; $('#sEmbedSaveSecs').value = S.embedSaveSecs || '';
  $('#sSensesOn').checked = S.sensesOn !== false; $('#sVoiceLang').value = S.voiceLang || ''; $('#sSttOffline').checked = !!S.sttOffline; worldFillSettings();
  enhFillSettings();
  $('#sCompactAuto').checked = !!S.compactAuto; $('#sCompactAfter').value = S.compactAfter; $('#sCompactKeep').value = S.compactKeep; $('#sCompactPct').value = S.compactPct;
  $('#sJadeShow').checked = S.jadeShow; $('#sJadeFollow').checked = !!S.jadeFollow; $('#sScanlines').checked = !!S.scanlines; $('#sCyberGrid').checked = !!S.cyberGrid; $('#sJadeVoice').checked = S.jadeVoice; fillVoices(); $('#sPitch').value = S.voicePitch; $('#sRate').value = S.voiceRate; showRange();
  $('#sOllayaOn').checked = S.ollayaOn; $('#sDecideProv').value = S.decideProv || 'ollaya'; decDraft.ollaya = S.ollayaHost || ''; decDraft.ollama = S.decideOllamaHost || ''; decFill(); $('#sOllayaKey').value = S.ollayaKey; fillOllayaModels(); $('#ollayaNote').textContent = ''; $('#ollayaResult').hidden = true;
  delAllArmed = false; $('#btnDelAllChats').textContent = 'Delete all chats';
  $('#sProvider').value = S.provider || 'local'; loadFbDraft(); $('#sCloudKey').value = $('#sCloudKey').dataset.orig = S.ollamaKey || ''; $('#sGroqKey').value = S.groqKey || ''; $('#sOaiHost').value = S.oaiHost || ''; $('#sOaiKey').value = S.oaiKey || ''; $('#sHost2').value = S.host2 || ''; $('#sModelFb').value = (S.modelFallbacks?.[S.provider || 'local'] || []).join(', '); $('#sLcppHost').value = S.lcppHost || 'http://localhost:8080'; $('#sLcppKey').value = S.lcppKey || ''; $('#sAicKey').value = S.aicKey || ''; renderFbList(); showProvFields();
  $('#sHost').value = S.host; $('#sTemp').value = S.temperature; $('#sCtx').value = S.numCtx; $('#sTurns').value = S.maxTurns; $('#sThink').checked = S.think;
  $('#sEngine').value = S.engine; $('#sSearch').value = S.search; $('#sKey').value = S.ollamaKey; $('#sSearx').value = S.searx;
  fillModelSelects(); updateShellChip(); $('#resetNote').textContent = ''; resetArmed = false; $('#btnResetFs').textContent = 'Reset filesystem';
  $('#settings').hidden = false; $('#sHost').focus(); renderMcpSettings();
  renderHbSettings(); $('#sAuxProv').value = S.auxProv || ''; $('#sAuxModel').dataset.want = S.auxModel || ''; fillAuxModels(false);
}
const closeSettings = () => $('#settings').hidden = true;
const PROV_HINT = {
  cloud: 'Runs on ollama.com with your account, no computer needed. The key also powers Ollama web search. Keys stay on this device.',
  groq: 'Very fast hosted models. Pick one that supports tool calling (for example a gpt-oss, Kimi K2 or Llama 3.3 70B model). The free tier has rate limits. Keys stay on this device.',
  local2: 'Another Ollama, at its own address: for example the one on this computer, when the main Ollama is on another machine (and reaches Ollama Cloud for you). As a fallback it answers with its own local models when the first one is out of reach or out of its limit. Start it with OLLAMA_ORIGINS="*" too.',
  llamacpp: 'Your own llama-server. Start it with --jinja so tool calling works (for example: llama-server -m model.gguf --jinja --host 0.0.0.0 --port 8080). It lists the model it was started with.',
  aicord: 'Chat with your AICord characters (pick one under Model). AICord answers as the character: there is no tool calling, so Pandora Dee cannot read or edit the vault through it. Best as a chat model or a fallback. Replies arrive whole, not streamed. Uses your AICord credits. The key stays on this device.',
  openai: 'Any server that speaks the OpenAI chat completions API with tools (OpenRouter, Together, LM Studio, vLLM, OpenAI…). Keys stay on this device.',
};
function showProvFields() {
  const p = $('#sProvider').value;
  for (const el of $$('[data-prov]')) el.hidden = !(el.dataset.prov === p || fbDraft.on.has(el.dataset.prov));
  $('#corsHint').hidden = p !== 'local' && !fbDraft.on.has('local');
  $('#provHint').hidden = p === 'local'; $('#provHint').textContent = PROV_HINT[p] || '';
}
function readProvFields() {
  S.provider = $('#sProvider').value; S.fallbackOrder = [...fbDraft.order]; S.fallbacks = fbDraft.order.filter(q => fbDraft.on.has(q) && q !== S.provider);
  S.groqKey = $('#sGroqKey').value.trim(); S.oaiHost = $('#sOaiHost').value.trim().replace(/\/+$/, ''); S.oaiKey = $('#sOaiKey').value.trim(); S.host2 = $('#sHost2').value.trim().replace(/\/+$/, ''); (S.modelFallbacks ||= {})[S.provider] = $('#sModelFb').value.split(',').map(x => x.trim()).filter(Boolean); S.lcppHost = $('#sLcppHost').value.trim().replace(/\/+$/, '') || 'http://localhost:8080'; S.lcppKey = $('#sLcppKey').value.trim(); S.aicKey = $('#sAicKey').value.trim();
  const ck = $('#sCloudKey').value.trim(); if (ck !== ($('#sCloudKey').dataset.orig || '')) { S.ollamaKey = ck; $('#sKey').value = ck; $('#sCloudKey').dataset.orig = ck; }
}
// provider settings as currently typed in the form, without touching the live settings
function formCfg() {
  const c = { ...S }; if ($('#settings').hidden) return c;
  return Object.assign(c, { host: $('#sHost').value.trim() || c.host, groqKey: $('#sGroqKey').value.trim(), oaiHost: $('#sOaiHost').value.trim().replace(/\/+$/, ''), oaiKey: $('#sOaiKey').value.trim(),
    host2: ($('#sHost2')?.value.trim() || '').replace(/\/+$/, ''), lcppHost: ($('#sLcppHost')?.value.trim() || 'http://localhost:8080').replace(/\/+$/, ''), lcppKey: $('#sLcppKey')?.value.trim() || '', aicKey: $('#sAicKey')?.value.trim() || '', ollamaKey: $('#sCloudKey').value.trim() || $('#sKey').value.trim() || c.ollamaKey });
}
$('#sProvider').onchange = () => { renderFbList(); showProvFields(); $('#sModelFb').value = (S.modelFallbacks?.[$('#sProvider').value] || []).join(', '); };
$('#btnOpenMemory').onclick = () => { closeSettings(); ensureMemory(); openFile(MEM_PATH, { mode: 'read' }); };
$('#btnEmbedRebuild').onclick = async () => {
  const st = $('#embedStatus'); st.textContent = 'Working…';
  Object.assign(S, { embedOn: $('#sEmbedOn').checked, embedModel: $('#sEmbedModel').value.trim() || 'nomic-embed-text', embedHost: $('#sEmbedHost').value.trim(), embedKey: $('#sEmbedKey').value.trim(), embedNotes: $('#sEmbedNotes').checked, ...embedTuningForm() });
  try {
    const r = await vmemRebuild((n, total, eta) => { st.textContent = embedProgressText({ done: n, total: total || n, eta }); }); const x = await vmemStatus();
    st.textContent = (r.error ? 'Problem: ' + r.error + '. ' : 'Works. ') + `sqlite-vec ${x.vec} · ${x.model}${x.dim ? ' (' + x.dim + ')' : ''} · ` + (x.collections.map(c => `${c.name} ${c.embedded}/${c.chunks}`).join(', ') || 'nothing to index yet');
  } catch (e) { st.textContent = 'Failed: ' + e.message; }
};
$('#btnSettings').onclick = openSettings; $('#btnCloseSettings').onclick = closeSettings; $('#btnCancel').onclick = closeSettings;
$('#settings').addEventListener('click', e => { if (e.target.id === 'settings') closeSettings(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#settings').hidden) closeSettings(); });
$('#btnRefresh').onclick = async () => { S.host = $('#sHost').value.trim() || DEFAULTS.host; readProvFields(); await connect(); toast(models.length ? `Found ${models.length} models` : 'No models found at that address', models.length ? 'ok' : 'err'); };
$('#sModel').onchange = e => { S.model = e.target.value; };
$('#btnSave').onclick = async () => {
  { const after = Math.min(200, Math.max(2, Math.round(+$('#sCompactAfter').value || DEFAULTS.compactAfter)));
    const keep = Math.min(after - 1, Math.max(0, Math.round(+$('#sCompactKeep').value)));
    Object.assign(S, { compactAuto: $('#sCompactAuto').checked, compactAfter: after, compactKeep: Number.isFinite(keep) ? keep : DEFAULTS.compactKeep, compactPct: Math.min(98, Math.max(40, Math.round(+$('#sCompactPct').value || DEFAULTS.compactPct))) }); }
  Object.assign(S, { jadeFollow: $('#sJadeFollow').checked, scanlines: $('#sScanlines').checked, cyberGrid: $('#sCyberGrid').checked, memoryOn: $('#sMemoryOn').checked, journalOn: $('#sJournalOn').checked, storyOn: $('#sStoryOn').checked, sisOn: $('#sSisOn').checked, sisWakeMin: Math.max(1, Math.min(1440, parseInt($('#sSisWakeMin').value) || 20)), sisRound: $('#sSisRound').checked, chronicleOn: $('#sChronicleOn').checked, libraryOn: $('#sLibraryOn').checked, libraryDir: $('#sLibraryDir').value.trim() || 'Atelier', journalRecall: $('#sJournalRecall').checked, journalQuietMin: Math.max(0, Math.min(1440, parseInt($('#sJournalQuietMin').value) || 0)), watchOn: $('#sWatchOn').checked, watchUrl: $('#sWatchUrl').value.trim() || 'http://localhost:15693', memoryRag: $('#sMemoryRag').checked, memoryRagK: Math.max(1, Math.min(30, parseInt($('#sMemoryRagK').value) || 8)), embedOn: $('#sEmbedOn').checked, embedModel: $('#sEmbedModel').value.trim() || 'nomic-embed-text', embedHost: $('#sEmbedHost').value.trim(), embedKey: $('#sEmbedKey').value.trim(), embedNotes: $('#sEmbedNotes').checked, ...embedTuningForm() });
  Object.assign(S, { sensesOn: $('#sSensesOn').checked, voiceLang: $('#sVoiceLang').value.trim(), sttOffline: $('#sSttOffline').checked }, worldReadSettings());
  Object.assign(S, enhReadSettings());
  Object.assign(S, { jadeShow: $('#sJadeShow').checked, voiceName: $('#sVoice').value, voicePitch: +$('#sPitch').value, voiceRate: +$('#sRate').value,
    ollayaOn: $('#sOllayaOn').checked, ...decAddr($('#sDecideProv').value === 'ollama' ? 'ollaya' : 'ollama', decDraft[$('#sDecideProv').value === 'ollama' ? 'ollaya' : 'ollama']), ...decTry(), ollayaModel: $('#sOllayaModel').value || S.ollayaModel, ollayaKey: $('#sOllayaKey').value.trim(),
    host: $('#sHost').value.trim() || DEFAULTS.host, model: $('#sModel').value || S.model, temperature: +$('#sTemp').value || 0, numCtx: +$('#sCtx').value || 16384, maxTurns: +$('#sTurns').value || 40, think: $('#sThink').checked, engine: $('#sEngine').value, search: $('#sSearch').value, ollamaKey: $('#sKey').value.trim(), searx: $('#sSearx').value.trim() });
  readProvFields(); readHbSettings(); readMcpSettings();
  Object.assign(S, { auxProv: $('#sAuxProv').value, auxModel: $('#sAuxProv').value ? $('#sAuxModel').value : '', bgMode: $('#sBgMode').value, bgNotify: $('#sBgNotify').checked, ...apiReadFields(), ...tplReadFields() });
  if (S.bgMode !== 'off' && window.NetrunnerAndroid?.requestNotifications) { try { window.NetrunnerAndroid.requestNotifications(); } catch {} }
  saveSettings(); enhApply(); apiApply(); bgSync(); setVoice($('#sJadeVoice').checked); applyJadeVisibility(); applyLook(); updateShellChip(); closeSettings(); ollayaCheck(); await connect();
};
let resetArmed = false;
$('#btnResetFs').onclick = () => { if (!resetArmed) { resetArmed = true; $('#btnResetFs').textContent = 'Click again to wipe all files'; $('#resetNote').textContent = 'This deletes every file in the browser filesystem.'; return; } vfs.replace([['/', { dir: true, mtime: Date.now() }]]); seedFs(); resetArmed = false; $('#btnResetFs').textContent = 'Reset filesystem'; $('#resetNote').textContent = 'Filesystem reset to the sample project.'; };

