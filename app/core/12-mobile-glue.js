/* =====================================================================
   MOBILE GLUE: keyboard-aware viewport, touch shell, back buttons
   ===================================================================== */
(() => {
  const vv = window.visualViewport; const root = document.documentElement;
  // Keyboard detection must work both when the browser overlays the keyboard (visualViewport shrinks)
  // and when the whole window resizes (Android apps, interactive-widget=resizes-content): compare with
  // the tallest height seen for the current orientation.
  let tallest = 0, orient = '';
  const sync = () => {
    const h = vv ? vv.height : innerHeight; root.style.setProperty('--vvh', (h / (+root.style.zoom || 1)) + 'px');
    const o = innerWidth > (screen.height || innerHeight) * 0.9 ? 'land' : 'port';
    if (o !== orient) { orient = o; tallest = 0; }
    tallest = Math.max(tallest, h, document.activeElement?.matches?.('input,textarea,[contenteditable]') ? 0 : innerHeight);
    const kb = tallest - h > 140; document.body.classList.toggle('kb', kb);
    if (vv) window.scrollTo(0, 0);
  };
  (vv || window).addEventListener('resize', sync); window.addEventListener('resize', sync); vv?.addEventListener('scroll', sync);
  addEventListener('orientationchange', () => { tallest = 0; setTimeout(sync, 300); }); sync();
})();
// Android back button (called by the app shell): close the top-most thing, return false to exit.
window.__androidBack = () => {
  if (typeof HFS !== 'undefined' && HFS.on) { hfStop(); return true; }
  { const lb = document.querySelector('.lightbox'); if (lb) { lb.remove(); return true; } }
  { const mb = document.querySelector('.xdc-menu-bg'); if (mb) { mb.remove(); return true; } }
  if (XDC.session) { closeApp(); return true; }
  if (!$('#settings').hidden) { closeSettings(); return true; }
  if (document.body.classList.contains('drawer-open')) { closeDrawer(); return true; }
  if (!$('#schedForm')?.hidden) { $('#btnSchedCancel').click(); return true; }
  const scr = document.body.dataset.screen || 'chat';
  if (!$('#slashSuggest').hidden) { $('#slashSuggest').hidden = true; return true; }
  if (scr === 'file') { if (!$('#linksPanel').hidden) { $('#linksPanel').hidden = true; return true; } noteBack(); return true; }
  if (scr === 'graph') { $('#btnGraphBack').click(); return true; }
  if (scr === 'files' && $('#noteSearch').value) { $('#noteSearch').value = ''; runVaultSearch(); return true; }
  if (scr !== 'chat') { setTab('chat'); return true; }
  if (running) { toast('The agent is still working. Press Back again to leave, or Abort first.'); window.__androidBack.armed = (window.__androidBack.armed || 0) + 1; return window.__androidBack.armed < 2; }
  return false;
};
$('#btnCompact').onclick = () => { S.jadeCompact = !S.jadeCompact; saveSettings(); applyJadeVisibility(); };
$('#btnTermClear').onclick = () => { term.clear(); };
// touch shell: an input bar drives the shared shell (xterm only displays output here)
const termCmd = $('#termCmd'); let termHistIdx = -1;
async function runTermCmd(cmd) {
  if (termState.busy) { toast('A command is still running. Tap ^C to stop it.'); return; }
  term.write(cmd.replace(/\n/g, '\r\n') + '\r\n'); termHistIdx = -1;
  await termExec(cmd);
}
$('#termForm').addEventListener('submit', e => { e.preventDefault(); const v = termCmd.value; termCmd.value = ''; runTermCmd(v); });
function completeTermWord() {
  const v = termCmd.value, at = termCmd.selectionStart ?? v.length; const before = v.slice(0, at);
  const word = /(\S*)$/.exec(before)[1]; const dirPart = word.includes('/') ? word.slice(0, word.lastIndexOf('/') + 1) : ''; const base = word.slice(dirPart.length);
  let names = []; try { names = vfs.list(vfs.norm(dirPart || '.', userShell.cwd)).filter(n => n.startsWith(base)); } catch {}
  if (!dirPart && before.trim() === word) names = [...new Set([...names, ...Object.keys(BUILTINS), ...Object.keys(APPLETS), ...bb.applets].filter(n => n.startsWith(base)))];
  if (!names.length) return;
  let pre = names[0]; for (const n of names) while (!n.startsWith(pre)) pre = pre.slice(0, -1);
  let add = pre.slice(base.length);
  if (names.length === 1) add += vfs.isDir(vfs.norm(dirPart + names[0], userShell.cwd)) ? '/' : ' ';
  else if (!add) { term.write('\r\n' + names.join('  ') + '\r\n' + PROMPT()); return; }
  termCmd.value = before + add + v.slice(at); const p = at + add.length; termCmd.setSelectionRange(p, p);
}
$('#quickKeys').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const h = termState.hist;
  if (b.dataset.k === 'hist-up') { if (!h.length) return; termHistIdx = termHistIdx < 0 ? h.length - 1 : Math.max(0, termHistIdx - 1); termCmd.value = h[termHistIdx]; }
  else if (b.dataset.k === 'hist-down') { if (termHistIdx < 0) return; termHistIdx++; if (termHistIdx >= h.length) { termHistIdx = -1; termCmd.value = ''; } else termCmd.value = h[termHistIdx]; }
  else if (b.dataset.k === 'tab') completeTermWord();
  else if (b.dataset.k === 'ctrlc') { if (termState.busy) userShell.aborted = true; else { termCmd.value = ''; term.write('^C\r\n' + PROMPT()); } }
  else if (b.dataset.c) { runTermCmd(b.dataset.c); return; }
  else if (b.dataset.t) { const at = termCmd.selectionStart ?? termCmd.value.length; termCmd.setRangeText(b.dataset.t, at, termCmd.selectionEnd ?? at, 'end'); }
  termCmd.focus({ preventScroll: true });
});
$('#quickKeys').addEventListener('mousedown', e => e.preventDefault());   // keep the keyboard open

const PANDORA_SOUL_SEED = /*@@gen soul@@*/;
/*@@include modules/steer.js@@*/
/*@@include modules/extras.js@@*/
/*@@include modules/heartbeat.js@@*/
/*@@include modules/attach.js@@*/
/*@@include modules/mcp.js@@*/
/*@@include modules/python.js@@*/
/*@@include modules/sqlite_glue.js@@*/
/*@@include modules/sqlite_main.js@@*/
/*@@include modules/ctxguard.js@@*/
/*@@include modules/traj.js@@*/
/*@@include modules/net.js@@*/
/*@@include modules/img.js@@*/
/*@@include modules/xdc.js@@*/
/*@@include modules/xdcwake.js@@*/
/*@@include modules/sisters.js@@*/
/*@@include modules/library.js@@*/
/*@@include modules/vector.js@@*/
/*@@include modules/discord.js@@*/
/*@@include modules/api.js@@*/
/*@@include modules/settings_tabs.js@@*/
/*@@include modules/bridge.js@@*/
/*@@include modules/cron.js@@*/
/*@@include modules/flows.js@@*/
/*@@include modules/templates.js@@*/
/*@@include modules/replybar.js@@*/
/*@@include modules/world.js@@*/
/*@@include modules/vfs_disk_ui.js@@*/
/*@@include modules/browser_agent.js@@*/
/*@@include modules/browser_tool.js@@*/
/*@@include modules/phone_tool.js@@*/
/*@@include modules/screen_tool.js@@*/
/*@@include modules/sentry_tool.js@@*/
/*@@include modules/ssh_tool.js@@*/
/*@@include modules/think_tool.js@@*/
/*@@include modules/skill_router.js@@*/
/*@@include modules/delegate_tool.js@@*/
/*@@include modules/work.js@@*/
/*@@include modules/chat_history.js@@*/
/*@@include modules/curiosity.js@@*/
/*@@include modules/autobackup.js@@*/
/*@@include modules/vault_undo.js@@*/
undoInstall(vfs);
/*@@include modules/sidecar.js@@*/
/*@@include modules/hearth_link.js@@*/
/*@@include modules/seaside_bridge.js@@*/
/*@@include modules/seaside_room.js@@*/
/*@@include modules/tool_router.js@@*/
/*@@include modules/playbook.js@@*/
/*@@include modules/playbook_ui.js@@*/
/*@@include modules/usb.js@@*/
/*@@include modules/migrate.js@@*/
/*@@include modules/layout.js@@*/
const applyLook = () => { document.body.classList.toggle('cybergrid', !!S.cyberGrid); };
/*@@include modules/dragscroll.js@@*/
/*@@include modules/tidy.js@@*/
/*@@include modules/findbar.js@@*/
/*@@include modules/notes_import.js@@*/
/*@@include modules/pairing.js@@*/
/*@@include modules/enhanced.js@@*/
/*@@include modules/people.js@@*/

/* ---- reading another chat while a turn runs ---- */
// var, not const: the chat list and openSession look at it, and either may run before this line does at startup
var PEEK = { id: null, title: '', queue: [] };
function peekBar() {
  const n = PEEK.queue.length, busy = cur ? esc(cur.title || 'a chat') : 'a chat';
  return `<div class="peek-bar"><span style="flex:1;min-width:12em">A turn is running in “${busy}”. This chat opens when it's done${n ? `, and ${n === 1 ? 'your message' : n + ' messages'} go${n === 1 ? 'es' : ''} in then` : '; anything you send here waits until then'}.</span><button type="button" class="btn btn-ghost" data-peek-back>Back to “${busy}”</button></div>`;
}
async function peekSession(id) {
  if (!id || id === cur?.id) return endPeek();
  const s = await idb.get('session:' + id); if (!s) { toast('That chat has nothing saved yet.', 'err'); return; }
  if (!running) { endPeek(); return openSession(id); }
  if (PEEK.id !== id) { peekUnsend(); PEEK.queue = []; }
  PEEK.id = id; PEEK.title = s.title || 'chat';
  // renderChat draws `cur` into #chat. It runs without pausing, so for that moment it can draw this chat instead:
  // the running turn's nodes are set aside and put back untouched, and the turn never sees the swap.
  const live = document.createDocumentFragment(); while (chatEl.firstChild) live.appendChild(chatEl.firstChild);
  const top = chatEl.scrollTop, keep = cur, el = $('#chatPeek');
  try { cur = s; renderChat(); } finally { cur = keep; }
  el.innerHTML = peekBar(); while (chatEl.firstChild) el.appendChild(chatEl.firstChild);
  for (const t of PEEK.queue) { const u = userBlock(t, -1); u.classList.add('peek-wait'); el.appendChild(u); }
  chatEl.appendChild(live); chatEl.scrollTop = top;
  chatEl.hidden = true; el.hidden = false; el.scrollTop = el.scrollHeight;
  renderSessions(); setView('chat');
}
// "Back", or the chat it was reading went away: anything not sent yet goes back in the box, so nothing is lost
function peekUnsend() {
  if (!PEEK.queue.length) return; const t = PEEK.queue.splice(0).join('\n\n');
  input.value = input.value.trim() ? t + '\n\n' + input.value : t; autosize?.();
}
function endPeek(keepQueue) {
  if (!PEEK.id) return; if (!keepQueue) peekUnsend();
  PEEK.id = null; const el = $('#chatPeek'); el.hidden = true; el.innerHTML = ''; chatEl.hidden = false; scrollDown(true); renderSessions();
}
function peekQueue(text) {
  PEEK.queue.push(text); const el = $('#chatPeek');
  const u = userBlock(text, -1); u.classList.add('peek-wait'); el.appendChild(u); el.querySelector('.peek-bar').outerHTML = peekBar(); el.scrollTop = el.scrollHeight;
}
// once nothing runs (and a bridge has put its chat back), the chat being read opens and gets what was sent to it
function peekSettle() {
  if (!PEEK.id) return;
  setTimeout(async () => {
    if (running || !PEEK.id) return;
    const id = PEEK.id, q = PEEK.queue.splice(0); endPeek(true);
    await openSession(id);
    if (q.length && !running) send(q.join('\n\n')); else if (q.length) { queue.push(...q); updateQueueNote(); }
  }, 60);
}
$('#chatPeek').addEventListener('click', e => { if (e.target.closest('[data-peek-back]')) endPeek(); });
Object.assign(window, { PEEK, peekSession, endPeek });
Object.assign(window, { webSearch });   // for tests/search_hint_test.mjs
Object.assign(window, { toolGroups, toolParallelOK, PARALLEL_READ, roundNote });   // for tests/parallel_tools_test.mjs
Object.assign(window, { editQueued, dropQueued, updateQueueNote });   // for tests/queue_edit_test.mjs
Object.assign(window, { branchSearch });   // for tests/branch_search_test.mjs
// highlight one code block: a language highlight.js lacks is fetched once if it's one we know (PowerShell, batch),
// and anything else it doesn't know is left as plain text, without the console warning
const HLJS_EXTRA = {"powershell": "powershell", "ps1": "powershell", "ps": "powershell", "pwsh": "powershell", "cmd": "dos", "bat": "dos", "batch": "dos", "dos": "dos"}, hljsPacks = {};
function hljsLoad(pack) {
  return hljsPacks[pack] ||= new Promise(res => { const s = document.createElement('script'); s.src = `https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/languages/${pack}.min.js`; s.onload = () => res(true); s.onerror = () => res(false); document.head.appendChild(s); });
}
function hljsBlock(code) {
  const lang = (/\blanguage-([\w+#-]+)/.exec(code.className) || [])[1]?.toLowerCase();
  const go = () => { try { hljs.highlightElement(code); } catch {} };
  if (!lang || hljs.getLanguage(lang)) return go();
  const pack = HLJS_EXTRA[lang];
  if (!pack) { code.classList.remove('language-' + lang); code.classList.add('nohighlight'); return; }   // unknown: plain text, no warning
  hljsLoad(pack).then(ok => { if (ok && hljs.getLanguage(lang) && code.isConnected) go(); });
}
Object.assign(window, { backupPieces, backupStream, backupBlob, readBackupFile, readBackupLines, exportBackup, buildBackup });   // for tests/big_backup_test.mjs
Object.assign(window, { pairToolNames, toOpenAIMessages });   // for tests/tool_names_test.mjs
